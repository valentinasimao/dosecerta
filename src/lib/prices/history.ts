import { shard } from '@/lib/catalog/shard'
import { priceDataBase } from '@/config/dados'
import type { Cents } from './money'
import type { Offer } from './types'

/*
 * Price history of REAL offers, published by pipeline/ofertas/historico.py:
 *
 *   ofertas/historico/meta.json   { atualizado_em, arquivos: "{shard}.json", dias_mantidos, fragmentos }
 *   ofertas/historico/NN.json     { "<GGREM>": { "<pharmacyId>": { nome, p: [[YYYY-MM-DD, cents], …], visto } } }
 *
 * A point exists only where an authorised source listed that price; nothing is interpolated.
 * Absent files = no history yet (the app shows nothing rather than an empty chart).
 */

export interface PriceSeries {
  nome: string
  /** [day, centavos] — only days where the price changed (plus the first observation). */
  p: [string, Cents][]
  /** Last day the source still listed the offer. */
  visto: string
}

interface HistoryMeta {
  atualizado_em: string
  arquivos: string
  fragmentos?: string[]
}

let meta: Promise<HistoryMeta | null> | null = null

export async function loadHistory(catalogId: string, fetcher: typeof fetch = fetch): Promise<Record<string, PriceSeries> | null> {
  const BASE = `${priceDataBase()}ofertas/historico/`
  meta ??= fetcher(BASE + 'meta.json', { cache: 'no-cache' })
    .then((r) => (r.ok ? (r.json() as Promise<HistoryMeta>) : null))
    .catch(() => null)
  const m = await meta
  if (!m) {
    meta = null
    return null
  }
  const s = shard(catalogId)
  if (m.fragmentos && !m.fragmentos.includes(s)) return null
  const r = await fetcher(BASE + m.arquivos.replace('{shard}', s)).catch(() => null)
  if (!r || !r.ok) return null
  const data = (await r.json()) as Record<string, Record<string, PriceSeries>>
  return data[catalogId] ?? null
}

export interface SeriesSummary {
  pharmacyId: string
  nome: string
  current: Cents
  /** Lowest price listed in the window, and when (first day at that price). */
  lowest: { cents: Cents; day: string }
  highest: { cents: Cents; day: string }
  /** First day of data inside the window. */
  since: string
  /** Number of distinct price levels in the window. */
  changes: number
  visto: string
}

/**
 * Lowest/highest/current over the last `days` (default 90). The price in force at the start of the
 * window (the last point before it) counts — it was the listed price on those days.
 */
export function summarize(pharmacyId: string, s: PriceSeries, today: string, days = 90): SeriesSummary | null {
  if (!s.p.length) return null
  const start = shiftDay(today, -days)
  const before = s.p.filter(([d]) => d < start)
  const inWin = s.p.filter(([d]) => d >= start)
  const pts: [string, Cents][] = [...(before.length ? [[start, before[before.length - 1][1]] as [string, Cents]] : []), ...inWin]
  if (!pts.length) return null
  let lo = pts[0]
  let hi = pts[0]
  for (const x of pts) {
    if (x[1] < lo[1]) lo = x
    if (x[1] > hi[1]) hi = x
  }
  return {
    pharmacyId, nome: s.nome, current: pts[pts.length - 1][1],
    lowest: { cents: lo[1], day: lo[0] }, highest: { cents: hi[1], day: hi[0] },
    since: pts[0][0], changes: pts.length, visto: s.visto,
  }
}

export interface PriceDrop {
  pharmacyId: string
  nome: string
  from: Cents
  to: Cents
  day: string
  pct: number
}

/**
 * Prepared for price-drop alerts (not switched on): price decreases of at least `minPct` that
 * happened on or after `sinceDay`, for offers the source still listed on `today`.
 */
export function priceDrops(series: Record<string, PriceSeries>, sinceDay: string, today: string, minPct = 5): PriceDrop[] {
  const out: PriceDrop[] = []
  for (const [id, s] of Object.entries(series)) {
    if (s.visto !== today || s.p.length < 2) continue
    const [prev, last] = [s.p[s.p.length - 2], s.p[s.p.length - 1]]
    if (last[0] < sinceDay || last[1] >= prev[1]) continue
    const pct = ((prev[1] - last[1]) / prev[1]) * 100
    if (pct >= minPct) out.push({ pharmacyId: id, nome: s.nome, from: prev[1], to: last[1], day: last[0], pct: Math.round(pct * 10) / 10 })
  }
  return out.sort((a, b) => b.pct - a.pct)
}

/**
 * Potential saving between the highest and the lowest CURRENT package price of the same
 * presentation, across different pharmacies. Delivery is not included (it varies by order/CEP).
 * null when fewer than two pharmacies have a current price.
 */
export function packageSpread(offers: Offer[]): { min: Offer; max: Offer; diff: Cents; pct: number; pharmacies: number } | null {
  const best = new Map<string, Offer>()
  for (const o of offers) {
    if (!(o.packagePrice > 0)) continue
    const cur = best.get(o.pharmacyId)
    if (!cur || o.packagePrice < cur.packagePrice) best.set(o.pharmacyId, o)
  }
  if (best.size < 2) return null
  const list = [...best.values()].sort((a, b) => a.packagePrice - b.packagePrice)
  const min = list[0]
  const max = list[list.length - 1]
  const diff = max.packagePrice - min.packagePrice
  return { min, max, diff, pct: Math.round((diff / max.packagePrice) * 1000) / 10, pharmacies: best.size }
}

function shiftDay(day: string, n: number): string {
  const d = new Date(day + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** For tests. */
export function _resetHistoryCache() {
  meta = null
}
