/* Price history of real offers. All data here is SYNTHETIC test input (fictional stores/prices). */
import { beforeEach, describe, expect, it } from 'vitest'
import { shard } from '@/lib/catalog/shard'
import { _resetHistoryCache, loadHistory, packageSpread, priceDrops, summarize, type PriceSeries } from './history'
import type { Offer } from './types'

const series = (p: [string, number][], visto = '2026-12-01', nome = 'Farmácia A'): PriceSeries => ({ nome, p, visto })

describe('price history summary', () => {
  it('lowest, highest and current over 90 days, counting the price in force at the window start', () => {
    const s = series([['2026-05-01', 1500], ['2026-10-01', 1200], ['2026-11-15', 1350]])
    const r = summarize('a', s, '2026-12-01')!
    expect(r.current).toBe(1350)
    expect(r.lowest).toEqual({ cents: 1200, day: '2026-10-01' })
    expect(r.highest).toEqual({ cents: 1500, day: '2026-09-02' }) // R$ 15 was still the price when the window opened
    expect(r.since).toBe('2026-09-02')
  })

  it('no points → no summary (nothing invented)', () => {
    expect(summarize('a', series([]), '2026-12-01')).toBeNull()
  })
})

describe('price-drop detection (prepared for alerts)', () => {
  it('reports drops of at least minPct since a day, only for offers still listed today', () => {
    const drops = priceDrops({
      a: series([['2026-11-01', 2000], ['2026-11-30', 1700]]),            // −15%
      b: series([['2026-11-01', 2000], ['2026-11-30', 1950]]),            // −2.5% (below threshold)
      c: series([['2026-11-01', 2000], ['2026-11-30', 1500]], '2026-11-30'), // not listed today
      d: series([['2026-11-01', 1500], ['2026-11-30', 1800]]),            // increase
      e: series([['2026-10-01', 2000], ['2026-10-10', 1000]]),            // too old
    }, '2026-11-25', '2026-12-01')
    expect(drops).toEqual([{ pharmacyId: 'a', nome: 'Farmácia A', from: 2000, to: 1700, day: '2026-11-30', pct: 15 }])
  })
})

describe('potential saving between pharmacies', () => {
  const offer = (pharmacyId: string, packagePrice: number): Offer => ({ id: pharmacyId + packagePrice, kind: 'feed', providerId: 'x', pharmacyId, pharmacyName: pharmacyId, product: { name: 'P' }, packagePrice, availability: 'in_stock', source: 'teste' })

  it('difference between the highest and lowest current package price, one price per pharmacy', () => {
    const r = packageSpread([offer('A', 899), offer('B', 1649), offer('A', 950), offer('C', 1049)])!
    expect(r.diff).toBe(750)
    expect(r.pct).toBe(45.5)
    expect(r.pharmacies).toBe(3)
    expect(r.min.pharmacyId).toBe('A')
  })

  it('needs at least two pharmacies', () => {
    expect(packageSpread([offer('A', 899), offer('A', 999)])).toBeNull()
  })
})

describe('loading published history', () => {
  beforeEach(() => _resetHistoryCache())
  const fake = (files: Record<string, unknown>): typeof fetch =>
    (async (url: string) => (url in files ? new Response(JSON.stringify(files[url])) : new Response('', { status: 404 }))) as unknown as typeof fetch

  it('returns the series for one presentation from its shard', async () => {
    const s = shard('123')
    const f = fake({ 'ofertas/historico/meta.json': { atualizado_em: 'x', arquivos: '{shard}.json', fragmentos: [s] }, [`ofertas/historico/${s}.json`]: { '123': { 'awin:1': series([['2026-12-01', 999]]) } } })
    expect((await loadHistory('123', f))!['awin:1'].p).toEqual([['2026-12-01', 999]])
  })

  it('no history published yet → null', async () => {
    expect(await loadHistory('123', fake({}))).toBeNull()
  })
})
