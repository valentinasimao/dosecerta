import type { Offer, PriceProvider, PriceQuery, ProviderStatus } from './types'

/*
 * Runs every provider in parallel. Each one has its own timeout and cache, and a provider
 * that fails or times out only affects its own row — the others still return.
 */

export interface ProviderOutcome {
  provider: Pick<PriceProvider, 'id' | 'name' | 'kind' | 'supportsCep'>
  status: ProviderStatus
}

export interface EngineResult {
  outcomes: ProviderOutcome[]
  /** Offers still within their provider's max age, duplicates removed. */
  current: Offer[]
  /** Offers older than their provider's max age — shown only as history, never as current prices. */
  expired: Offer[]
  /** Offers whose source gives no verification date — never shown as current prices. */
  undated: Offer[]
}

const TIMEOUT_MS = 8000
const cache = new Map<string, { at: number; status: ProviderStatus }>()

export function clearPriceCache() {
  cache.clear()
}

function cacheKey(p: PriceProvider, q: PriceQuery) {
  return `${p.id}|${q.catalogId}|${q.cep ?? ''}`
}

async function runProvider(p: PriceProvider, q: PriceQuery, now: number, timeoutMs: number): Promise<ProviderStatus> {
  const key = cacheKey(p, q)
  const hit = cache.get(key)
  if (hit && now - hit.at < p.cacheMinutes * 60_000 && hit.status.state === 'ok') {
    return { ...hit.status, fromCache: true }
  }
  const ctrl = new AbortController()
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const status = await Promise.race<ProviderStatus>([
      p.fetchOffers(q, ctrl.signal),
      new Promise<ProviderStatus>((resolve) => {
        timer = setTimeout(() => {
          ctrl.abort()
          resolve({ state: 'timeout' })
        }, timeoutMs)
      }),
    ])
    if (status.state === 'ok') cache.set(key, { at: now, status })
    return status
  } catch (e) {
    // A stale cached answer is better than nothing, but it is still subject to max-age below.
    if (hit?.status.state === 'ok') return { ...hit.status, fromCache: true }
    return { state: 'error', message: e instanceof Error ? e.message : String(e) }
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/** Same pharmacy, same product and same price → one offer (keep the most recently verified). */
export function dedupe(offers: Offer[]): Offer[] {
  const best = new Map<string, Offer>()
  for (const o of offers) {
    const k = [o.pharmacyId, o.product.ean ?? o.product.sourceProductId ?? o.product.name, o.product.packageQuantity, o.packagePrice, o.kind].join('|')
    const prev = best.get(k)
    if (!prev || (prev.verifiedAt ?? '') < (o.verifiedAt ?? '')) best.set(k, o)
  }
  return [...best.values()]
}

const isCents = (n: unknown) => n === undefined || (Number.isInteger(n) && (n as number) >= 0)

/** Rejects offers that can't be shown: no positive whole-centavo price, malformed money fields, or a future/invalid date. */
export function isValidOffer(o: Offer, now = Date.now()): boolean {
  if (!(Number.isInteger(o.packagePrice) && o.packagePrice > 0)) return false
  if (!isCents(o.fullPrice) || !isCents(o.deliveryFee) || !isCents(o.freeDeliveryFrom)) return false
  if (o.verifiedAt !== undefined) {
    const t = Date.parse(o.verifiedAt)
    if (Number.isNaN(t) || t > now + 5 * 60_000) return false
  }
  return true
}

export async function fetchAllOffers(providers: PriceProvider[], q: PriceQuery, opts: { now?: number; timeoutMs?: number } = {}): Promise<EngineResult> {
  const now = opts.now ?? Date.now()
  const outcomes = await Promise.all(
    providers.map(async (p) => ({
      provider: { id: p.id, name: p.name, kind: p.kind, supportsCep: p.supportsCep },
      status: await runProvider(p, q, now, opts.timeoutMs ?? TIMEOUT_MS),
    })),
  )
  const current: Offer[] = []
  const expired: Offer[] = []
  const undated: Offer[] = []
  for (const { provider, status } of outcomes) {
    if (status.state !== 'ok') continue
    const p = providers.find((x) => x.id === provider.id)!
    for (const o of status.offers) {
      if (!isValidOffer(o, now)) continue
      // Freshness comes only from the source's own date, never from when we imported it.
      if (!o.verifiedAt) {
        undated.push(o)
        continue
      }
      const age = (now - Date.parse(o.verifiedAt)) / 60_000
      ;(age > p.maxAgeMinutes ? expired : current).push(o)
    }
  }
  return { outcomes, current: dedupe(current), expired: dedupe(expired), undated: dedupe(undated) }
}
