import { useEffect, useState } from 'react'
import { idbDeleteWhere, idbGet, idbSet } from './idb'
import { indexRows, rowsFromFile, type IndexedRow } from './search'
import { shard } from './shard'
import type { CatalogItem, CatalogMeta, SearchRow } from './types'

/*
 * The official catalogue lives in /catalogo as static files (see pipeline/). This module:
 * - checks meta.json on each app start (a few hundred bytes) to learn the current version;
 * - downloads the search index once per version (~1 MB compressed) and keeps it in IndexedDB;
 * - for a barcode or a product page, fetches only the small shard it needs (cached by the service worker).
 * Offline, the last downloaded version keeps working.
 */

const BASE = 'catalogo/'

let metaPromise: Promise<CatalogMeta | null> | null = null

export function getMeta(): Promise<CatalogMeta | null> {
  if (!metaPromise) {
    metaPromise = (async () => {
      try {
        const res = await fetch(`${BASE}meta.json`, { cache: 'no-cache' })
        if (!res.ok) throw new Error(String(res.status))
        const meta = (await res.json()) as CatalogMeta
        await idbSet('meta', meta)
        return meta
      } catch {
        return (await idbGet<CatalogMeta>('meta')) ?? null
      }
    })()
  }
  return metaPromise
}

function url(meta: CatalogMeta, kind: 'detalhe' | 'ean', code: string) {
  return BASE + meta.arquivos[kind].replace('{shard}', shard(code))
}

const shardCache = new Map<string, Promise<Record<string, unknown>>>()
async function loadShard(path: string): Promise<Record<string, unknown>> {
  let p = shardCache.get(path)
  if (!p) {
    p = fetch(path)
      .then((r) => {
        if (!r.ok) throw new Error(`catálogo: ${r.status}`)
        return r.json()
      })
      .catch(async (e) => {
        // Offline without an active service worker: use the copy saved by downloadOffline().
        const hit = typeof caches !== 'undefined' ? await caches.match(path, { ignoreVary: true }) : undefined
        if (hit) return hit.json()
        throw e
      })
    shardCache.set(path, p)
    p.catch(() => shardCache.delete(path))
  }
  return p
}

/** Presentation ids for a barcode ([] when unknown). Throws when the catalogue can't be reached. */
export async function lookupBarcode(code: string): Promise<string[]> {
  const meta = await getMeta()
  if (!meta) throw new Error('catálogo indisponível')
  const clean = code.replace(/\D/g, '')
  const data = (await loadShard(url(meta, 'ean', clean))) as Record<string, string[]>
  const ids = data[clean] ?? []
  // Some packages print the 13-digit EAN with a leading 0 as a 14-digit GTIN, or vice versa.
  if (!ids.length && clean.length === 14 && clean.startsWith('0')) return lookupBarcode(clean.slice(1))
  return ids
}

export async function getItem(id: string): Promise<CatalogItem | null> {
  const meta = await getMeta()
  if (!meta) throw new Error('catálogo indisponível')
  const data = (await loadShard(url(meta, 'detalhe', id))) as Record<string, CatalogItem>
  return data[id] ?? null
}

export async function getItems(ids: string[]): Promise<CatalogItem[]> {
  const items = await Promise.all(ids.map(getItem))
  return items.filter((x): x is CatalogItem => !!x)
}

/* ─── Offline catalogue (web) ──────────────────────── */

export const OFFLINE_MARK = 'dosecerta:catalogo-offline'
const cacheName = (versao: string) => `dosecerta-catalogo-${versao}`

export interface OfflineStatus {
  versao: string
  ean: boolean
  detalhe: boolean
}

export function offlineStatus(meta: CatalogMeta | null): OfflineStatus | null {
  if (!meta) return null
  try {
    const m = JSON.parse(localStorage.getItem(OFFLINE_MARK) ?? 'null') as OfflineStatus | null
    return m?.versao === meta.versao ? m : { versao: meta.versao, ean: false, detalhe: false }
  } catch {
    return { versao: meta.versao, ean: false, detalhe: false }
  }
}

/**
 * Saves every shard of one kind for the current catalogue version in Cache Storage, skipping files
 * already saved (no repeated downloads). Old versions' caches are removed. Resolves false if
 * interrupted (e.g. connection lost) — already saved files are kept and skipped next time.
 */
export async function downloadOffline(kind: 'ean' | 'detalhe', onProgress?: (done: number, total: number) => void): Promise<boolean> {
  if (typeof caches === 'undefined') return false
  const meta = await getMeta()
  if (!meta) return false
  const cache = await caches.open(cacheName(meta.versao))
  const total = 100
  let done = 0
  try {
    for (let i = 0; i < total; i++) {
      const path = BASE + meta.arquivos[kind].replace('{shard}', String(i).padStart(2, '0'))
      if (!(await cache.match(path))) {
        const res = await fetch(path)
        if (!res.ok) throw new Error(String(res.status))
        await cache.put(path, res)
      }
      onProgress?.(++done, total)
    }
  } catch {
    return false
  }
  const cur = offlineStatus(meta) ?? { versao: meta.versao, ean: false, detalhe: false }
  try {
    localStorage.setItem(OFFLINE_MARK, JSON.stringify({ ...cur, [kind]: true }))
  } catch {
    /* ignore */
  }
  for (const k of await caches.keys()) if (k.startsWith('dosecerta-catalogo-') && k !== cacheName(meta.versao)) await caches.delete(k)
  return true
}

let eanPrefetch = false
/** Web: once per catalogue version, quietly save the barcode index (~0,3 MB) so the scanner recognises codes offline. */
export function prefetchBarcodesForOffline() {
  if (eanPrefetch || typeof navigator === 'undefined' || !navigator.onLine) return
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return
  if ((globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()) return // bundled in the app
  eanPrefetch = true
  getMeta().then((meta) => {
    if (meta && !offlineStatus(meta)?.ean) void downloadOffline('ean')
  })
}

/** Search-index rows carrying this barcode (works offline once the index is downloaded). */
export async function rowsForBarcode(code: string): Promise<SearchRow[]> {
  const meta = await getMeta()
  if (!meta) return []
  const rows = await idbGet<SearchRow[]>(`busca:${meta.versao}`)
  const clean = code.replace(/\D/g, '')
  const alt = clean.length === 14 && clean.startsWith('0') ? clean.slice(1) : clean
  return (rows ?? []).filter((r) => r.eans.includes(clean) || r.eans.includes(alt))
}

/* ─── Search index ─────────────────────────────────── */

export type IndexState =
  | { status: 'idle' | 'loading'; loaded?: number; total?: number }
  | { status: 'ready'; index: IndexedRow[]; rows: SearchRow[]; meta: CatalogMeta }
  | { status: 'error'; message: string }

let indexState: IndexState = { status: 'idle' }
const indexListeners = new Set<(s: IndexState) => void>()
function setIndexState(s: IndexState) {
  indexState = s
  indexListeners.forEach((l) => l(s))
}

let indexPromise: Promise<void> | null = null
export function loadIndex(): Promise<void> {
  if (indexPromise) return indexPromise
  indexPromise = (async () => {
    setIndexState({ status: 'loading' })
    const meta = await getMeta()
    if (!meta) {
      setIndexState({ status: 'error', message: 'Catálogo indisponível sem internet. Conecte-se uma vez para baixá-lo.' })
      indexPromise = null
      return
    }
    const key = `busca:${meta.versao}`
    let rows = await idbGet<SearchRow[]>(key)
    if (!rows) {
      try {
        const file = await downloadWithProgress(BASE + meta.arquivos.busca, meta.tamanho_busca_bytes)
        rows = rowsFromFile(file)
        if (await idbSet(key, rows)) await idbDeleteWhere((k) => k.startsWith('busca:') && k !== key)
      } catch {
        setIndexState({ status: 'error', message: 'Não foi possível baixar o catálogo. Verifique a conexão e tente de novo.' })
        indexPromise = null
        return
      }
    }
    setIndexState({ status: 'ready', index: indexRows(rows), rows, meta })
    prefetchBarcodesForOffline()
  })()
  return indexPromise
}

async function downloadWithProgress(path: string, total: number): Promise<{ cols: string[]; rows: unknown[][] }> {
  const res = await fetch(path)
  if (!res.ok || !res.body) throw new Error(String(res.status))
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let loaded = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    chunks.push(value)
    loaded += value.length
    setIndexState({ status: 'loading', loaded, total })
  }
  const all = new Uint8Array(loaded)
  let off = 0
  for (const c of chunks) {
    all.set(c, off)
    off += c.length
  }
  return JSON.parse(new TextDecoder().decode(all))
}

export function useCatalogIndex(autoload = true): IndexState {
  const [s, set] = useState<IndexState>(indexState)
  useEffect(() => {
    indexListeners.add(set)
    if (autoload) loadIndex()
    set(indexState)
    return () => {
      indexListeners.delete(set)
    }
  }, [autoload])
  return s
}

export function useCatalogMeta(): CatalogMeta | null | undefined {
  const [m, set] = useState<CatalogMeta | null | undefined>(undefined)
  useEffect(() => {
    getMeta().then(set)
  }, [])
  return m
}

/** Run an async catalogue read in a component. */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): { data?: T; error?: string; loading: boolean } {
  const [s, set] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true })
  useEffect(() => {
    let alive = true
    set({ loading: true })
    fn().then(
      (data) => alive && set({ data, loading: false }),
      (e) => alive && set({ error: String(e?.message ?? e), loading: false }),
    )
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)
  return s
}

/* ─── Helpers for screens ──────────────────────────── */

export function priceAt(item: CatalogItem, meta: CatalogMeta, kind: 'pf' | 'pmc', rate: string): number | null {
  const arr = item[kind]
  if (!arr) return null
  const i = meta.aliquotas.indexOf(rate)
  return i >= 0 ? (arr[i] ?? null) : null
}

/** State ICMS rates (no ALC, no "sem impostos"), for the rate picker. */
export function stateRates(meta: CatalogMeta): string[] {
  return meta.aliquotas.filter((r) => r !== 'sem impostos' && !r.includes('ALC'))
}

export function pmcRange(item: CatalogItem, meta: CatalogMeta): [number, number] | null {
  const vals = stateRates(meta)
    .filter((r) => r !== '0' || item.icms0)
    .map((r) => priceAt(item, meta, 'pmc', r))
    .filter((v): v is number => v != null)
  return vals.length ? [Math.min(...vals), Math.max(...vals)] : null
}

/** "HEPARINOX" → "Heparinox"; keeps short all-caps words like "B" or "XR". */
export function titleCase(s: string): string {
  return s
    .toLowerCase()
    .replace(/(^|[\s(/-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase())
    .replace(/\b(Mg|Ml|Mcg|Ui|G)\b/g, (m) => (m === 'Ui' ? 'UI' : m.toLowerCase()))
}

export function sourceDate(meta: CatalogMeta, nome: string): string | null {
  const f = meta.fontes.find((x) => x.nome === nome)
  const d = f?.publicado ?? f?.last_modified ?? f?.baixado_em
  if (!d) return null
  const dt = new Date(d)
  return isNaN(dt.getTime()) ? d : dt.toLocaleDateString('pt-BR', { timeZone: 'UTC' })
}
