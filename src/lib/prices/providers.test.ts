import { afterEach, describe, expect, it, vi } from 'vitest'
import { feedProvider } from './providers/feed'
import { reportedProvider } from './providers/reported'
import { shard } from '@/lib/catalog/shard'
import type { PriceQuery } from './types'
import type { State } from '@/lib/types'

const q: PriceQuery = { catalogId: '506720020081807', eans: ['7896676433548'], name: 'HEPARINOX', activeIngredients: [] } as unknown as PriceQuery
const signal = new AbortController().signal

function fakeFetch(files: Record<string, unknown>, status: Record<string, number> = {}) {
  return vi.fn(async (url: string) => {
    const s = status[url] ?? (url in files ? 200 : 404)
    return { ok: s >= 200 && s < 300, status: s, json: async () => files[url] } as Response
  })
}

describe('feed provider (static files built server-side)', () => {
  afterEach(() => vi.unstubAllGlobals())
  const p = () => feedProvider({ id: 'awin', name: 'Awin', notConfigured: 'aguardando credenciais' })

  it('no meta.json → "not configured", never an invented offer; retries next time', async () => {
    const f = fakeFetch({})
    vi.stubGlobal('fetch', f)
    const prov = p()
    expect(await prov.fetchOffers(q, signal)).toEqual({ state: 'not_configured', message: 'aguardando credenciais' })
    await prov.fetchOffers(q, signal)
    expect(f.mock.calls.filter(([u]) => String(u).endsWith('meta.json'))).toHaveLength(2)
  })

  it('returns only the offers for this presentation, with the feed date', async () => {
    const shardPath = `ofertas/awin/v1/${shard(q.catalogId)}.json`
    vi.stubGlobal('fetch', fakeFetch({
      'ofertas/awin/meta.json': { atualizado_em: '2026-12-01T08:00:00Z', fonte: 'Awin', ofertas: 'v1/{shard}.json' },
      [shardPath]: { [q.catalogId]: [{ id: 'o1' }], '999': [{ id: 'other' }] },
    }))
    const r = await p().fetchOffers(q, signal)
    expect(r).toMatchObject({ state: 'ok', fetchedAt: '2026-12-01T08:00:00Z' })
    expect(r.state === 'ok' && r.offers.map((o) => o.id)).toEqual(['o1'])
  })

  it('a missing shard means no offers (not an error); a server error is reported as an error', async () => {
    const meta = { 'ofertas/awin/meta.json': { atualizado_em: 't', fonte: 'Awin', ofertas: 'v1/{shard}.json' } }
    vi.stubGlobal('fetch', fakeFetch(meta))
    expect(await p().fetchOffers(q, signal)).toMatchObject({ state: 'ok', offers: [] })
    vi.stubGlobal('fetch', fakeFetch(meta, { [`ofertas/awin/v1/${shard(q.catalogId)}.json`]: 500 }))
    expect(await p().fetchOffers(q, signal)).toEqual({ state: 'error', message: 'HTTP 500' })
  })
})

describe('reported provider (the person\'s own records)', () => {
  const state = {
    version: 1, profiles: [], activeProfileId: 'p1', logs: [], settings: { notify: false },
    reports: [
      { id: 'r1', catalogId: q.catalogId, ean: '7896676433548', store: 'Farmácia A', priceCents: 21800, units: 10, date: '2026-11-30', paid: true },
      { id: 'r2', catalogId: 'outra', store: 'B', priceCents: 100, units: 1, date: '2026-11-30', paid: false },
    ],
    meds: [{ id: 'm1', name: 'Heparinox', catalogo: { id: q.catalogId }, prices: [
      { id: 'p1', store: 'Drogaria', price: 199.9, units: 10, bought: true, date: '2026-11-20T10:00:00Z' },
      { id: 'p2', store: 'Zero', price: 0, units: 10, bought: false, date: '2026-11-20T10:00:00Z' },
    ] }],
  } as unknown as State

  it('lists only records for this presentation, in centavos, labelled as the person\'s own', async () => {
    const r = await reportedProvider(() => state).fetchOffers(q, signal)
    expect(r.state).toBe('ok')
    const offers = r.state === 'ok' ? r.offers : []
    expect(offers.map((o) => [o.id, o.packagePrice, o.source])).toEqual([
      ['report:r1', 21800, 'Você pagou'],
      ['med:m1:p1', 19990, 'Você pagou (Heparinox)'],
    ]) // other presentation and zero price excluded
    expect(offers.every((o) => o.kind === 'reported')).toBe(true)
  })
})
