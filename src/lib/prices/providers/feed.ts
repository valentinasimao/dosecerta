import { shard } from '@/lib/catalog/shard'
import { priceDataBase } from '@/config/dados'
import type { Offer, PriceProvider, PriceQuery } from '../types'

/*
 * Offers from an authorised product feed (affiliate network or pharmacy partner), prepared
 * server-side by pipeline/ofertas and published as static files:
 *
 *   ofertas/<provider>/meta.json        { atualizado_em, fonte, ofertas: "<versao>/{shard}.json" }
 *   ofertas/<provider>/<versao>/NN.json { "<GGREM>": Offer[] }   (already matched to the catalogue)
 *
 * No meta.json → the integration isn't set up yet, and the app says so.
 */
interface FeedMeta {
  atualizado_em: string
  fonte: string
  ofertas: string
}

export function feedProvider(opts: { id: string; name: string; notConfigured: string; maxAgeMinutes?: number }): PriceProvider {
  const base = `${priceDataBase()}ofertas/${opts.id}/`
  let meta: Promise<FeedMeta | null> | null = null
  const loadMeta = () =>
    (meta ??= fetch(base + 'meta.json', { cache: 'no-cache' })
      .then((r) => (r.ok ? (r.json() as Promise<FeedMeta>) : null))
      .catch(() => null))

  return {
    id: opts.id,
    name: opts.name,
    kind: 'feed',
    maxAgeMinutes: opts.maxAgeMinutes ?? 48 * 60,
    cacheMinutes: 30,
    supportsCep: false,
    async fetchOffers(q: PriceQuery, signal: AbortSignal) {
      const m = await loadMeta()
      if (!m) {
        meta = null // try again next time
        return { state: 'not_configured' as const, message: opts.notConfigured }
      }
      const res = await fetch(base + m.ofertas.replace('{shard}', shard(q.catalogId)), { signal })
      if (res.status === 404) return { state: 'ok' as const, offers: [], fetchedAt: m.atualizado_em }
      if (!res.ok) return { state: 'error' as const, message: `HTTP ${res.status}` }
      const data = (await res.json()) as Record<string, Offer[]>
      return { state: 'ok' as const, offers: data[q.catalogId] ?? [], fetchedAt: m.atualizado_em }
    },
  }
}
