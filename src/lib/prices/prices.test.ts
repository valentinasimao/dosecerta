import { beforeEach, describe, expect, it } from 'vitest'
import { fmtCents, perUnit, toCents } from './money'
import { planPurchase, sortOffers } from './optimizer'
import { matchOffer } from './matching'
import { clearPriceCache, dedupe, fetchAllOffers } from './engine'
import type { Offer, PriceProvider, PriceQuery } from './types'
import type { CatalogItem } from '@/lib/catalog/types'

// ILLUSTRATIVE test data only (the example from the product brief) — never shipped or displayed.
const NOW = Date.parse('2026-12-01T12:00:00Z')
function offer(p: Partial<Offer> & { pharmacyName: string; packagePrice: number; qty: number }): Offer {
  return {
    id: p.pharmacyName,
    kind: 'feed',
    providerId: 'test',
    pharmacyId: p.pharmacyName,
    product: { name: 'Heparinox 40 mg', ean: '7896676435610', packageQuantity: p.qty },
    availability: 'in_stock',
    verifiedAt: new Date(NOW - 60_000).toISOString(),
    source: 'teste',
    ...p,
  }
}
const A = offer({ pharmacyName: 'Farmácia A', packagePrice: 21800, qty: 6, deliveryFee: 1500 })
const B = offer({ pharmacyName: 'Farmácia B', packagePrice: 34000, qty: 10, deliveryFee: 0 })
const C = offer({ pharmacyName: 'Farmácia C', packagePrice: 23000, qty: 6, deliveryFee: 0 })

describe('money in centavos', () => {
  it('parses Brazilian formats without float drift', () => {
    expect(toCents('218,00')).toBe(21800)
    expect(toCents('R$ 1.234,56')).toBe(123456)
    expect(toCents('1.234')).toBe(123400)
    expect(toCents(36.33)).toBe(3633)
    expect(toCents('0,1')).toBe(10)
    expect(toCents('abc')).toBeNull()
    expect(toCents('-5')).toBeNull()
    expect(toCents('')).toBeNull()
  })
  it('price per unit', () => {
    expect(perUnit(21800, 6)).toBe(3633)
    expect(perUnit(34000, 10)).toBe(3400)
    expect(perUnit(23000, 6)).toBe(3833)
    expect(perUnit(100, 0)).toBeNull()
    expect(fmtCents(21800).replace(/\s/g, ' ')).toBe('R$ 218,00')
  })
})

describe('treatment quantity: 12 syringes needed', () => {
  it('buys whole packages and reports the excess', () => {
    const a = planPurchase(A, 12)!
    expect([a.packages, a.itemsTotal, a.excessUnits, a.total]).toEqual([2, 43600, 0, 45100])
    const b = planPurchase(B, 12)!
    expect([b.packages, b.itemsTotal, b.excessUnits, b.total]).toEqual([2, 68000, 8, 68000])
    const c = planPurchase(C, 12)!
    expect([c.packages, c.itemsTotal, c.excessUnits, c.total]).toEqual([2, 46000, 0, 46000])
  })
  it('cheapest per unit (B) is not the cheapest way to get 12', () => {
    expect(sortOffers([A, B, C], 'unit')[0].pharmacyName).toBe('Farmácia B')
    expect(sortOffers([A, B, C], 'treatment', 12).map((o) => o.pharmacyName)).toEqual(['Farmácia A', 'Farmácia C', 'Farmácia B'])
  })
  it('for 10 syringes B wins', () => {
    expect(sortOffers([A, B, C], 'treatment', 10)[0].pharmacyName).toBe('Farmácia B')
  })
  it('free delivery above a threshold', () => {
    const p = planPurchase({ ...A, freeDeliveryFrom: 40000 }, 12)!
    expect(p.delivery).toBe(0)
    expect(planPurchase({ ...A, freeDeliveryFrom: 40000 }, 6)!.delivery).toBe(1500)
  })
  it('unknown delivery cost → total unknown and sorted last, never as free', () => {
    const noFee = { ...A, deliveryFee: undefined, pharmacyName: 'Sem frete informado' }
    expect(planPurchase(noFee, 12)!.total).toBeNull()
    expect(sortOffers([noFee, B], 'total').map((o) => o.pharmacyName)).toEqual(['Farmácia B', 'Sem frete informado'])
  })
  it('refuses plans without a package quantity or a need', () => {
    expect(planPurchase({ ...A, product: { name: 'x' } }, 12)).toBeNull()
    expect(planPurchase(A, 0)).toBeNull()
  })
  it('sorts by package price, delivery fee and delivery time', () => {
    expect(sortOffers([A, B, C], 'package')[0].pharmacyName).toBe('Farmácia A')
    expect(sortOffers([A, B, C], 'delivery_fee')[0].pharmacyName).toBe('Farmácia B')
    const fast = { ...C, deliveryDays: { min: 0, max: 1 } }
    expect(sortOffers([A, B, fast], 'delivery_time')[0].pharmacyName).toBe('Farmácia C')
  })
})

describe('product matching', () => {
  const heparinox: CatalogItem = {
    id: '506725100105507',
    produto: 'HEPARINOX',
    substancias: ['ENOXAPARINA SÓDICA'],
    laboratorio: 'CRISTÁLIA PRODUTOS QUÍMICOS FARMACÊUTICOS LTDA.',
    apresentacao: { raw: '40 MG SOL INJ CT 6 SER …', dosagem: '40 MG', concentracao: '40 MG/0,4 ML', forma: 'solução injetável', via: 'injetável', unidade: 'seringa', quantidade: 6 },
    eans: ['7896676435610'],
  }
  it('exact barcode wins, with or without a leading 0', () => {
    expect(matchOffer(heparinox, { name: 'qualquer nome', ean: '7896676435610' }).level).toBe('exact')
    expect(matchOffer(heparinox, { name: 'x', ean: '07896676435610' }).level).toBe('exact')
  })
  it('a different strength is a different product', () => {
    const r = matchOffer(heparinox, { name: 'Heparinox 60 mg', activeIngredient: 'enoxaparina sódica', strength: '60 mg/0,6 ml' })
    expect(r.level).toBe('different')
    expect(r.reasons.join()).toContain('concentração')
  })
  it('another brand of the same ingredient is never merged', () => {
    const r = matchOffer(heparinox, { name: 'Clexane 40 mg', activeIngredient: 'enoxaparina sódica', strength: '40 mg/0,4 ml', form: 'solução injetável', manufacturer: 'Sanofi' })
    expect(r.level).toBe('different')
  })
  it('a different barcode with no other data is not trusted', () => {
    expect(matchOffer(heparinox, { name: 'Heparinox', ean: '7896676430875' }).level).toBe('uncertain')
  })
  it('all attributes equal, no barcode → probable; other pack size kept separate', () => {
    const r = matchOffer(heparinox, { name: 'Heparinox', activeIngredient: 'Enoxaparina Sodica', strength: '40mg/0,4ml', form: 'Solução injetável', manufacturer: 'Cristália', packageQuantity: 2 })
    expect(r.level).toBe('probable')
    expect(r.differentPackage).toBe(true)
  })
  it('missing attributes → uncertain', () => {
    expect(matchOffer(heparinox, { name: 'enoxaparina 40' }).level).toBe('uncertain')
  })
})

describe('price engine', () => {
  const q: PriceQuery = { catalogId: '506725100105507', eans: ['7896676435610'], name: 'Heparinox', activeIngredients: ['ENOXAPARINA SÓDICA'] }
  const provider = (id: string, fn: PriceProvider['fetchOffers'], maxAgeMinutes = 60): PriceProvider => ({
    id, name: id, kind: 'feed', maxAgeMinutes, cacheMinutes: 10, supportsCep: false, fetchOffers: fn,
  })
  beforeEach(() => clearPriceCache())

  it('a failing or hanging provider does not stop the others', async () => {
    const ok = provider('ok', async () => ({ state: 'ok', offers: [A], fetchedAt: '' }))
    const boom = provider('boom', async () => { throw new Error('HTTP 500') })
    const hang = provider('hang', () => new Promise(() => {}))
    const off = provider('off', async () => ({ state: 'not_configured', message: 'sem credenciais' }))
    const r = await fetchAllOffers([ok, boom, hang, off], q, { now: NOW, timeoutMs: 50 })
    expect(r.current.map((o) => o.pharmacyName)).toEqual(['Farmácia A'])
    expect(r.outcomes.map((o) => o.status.state)).toEqual(['ok', 'error', 'timeout', 'not_configured'])
  })
  it('old prices are expired, not current', async () => {
    const old = { ...C, verifiedAt: new Date(NOW - 3 * 3600_000).toISOString() }
    const r = await fetchAllOffers([provider('p', async () => ({ state: 'ok', offers: [A, old], fetchedAt: '' }), 60)], q, { now: NOW })
    expect(r.current.map((o) => o.pharmacyName)).toEqual(['Farmácia A'])
    expect(r.expired.map((o) => o.pharmacyName)).toEqual(['Farmácia C'])
  })
  it('an offer without a source date is never current, however recently it was imported', async () => {
    const undated = { ...C, id: 'u', verifiedAt: undefined, importedAt: new Date(NOW - 60_000).toISOString() }
    const r = await fetchAllOffers([provider('p', async () => ({ state: 'ok', offers: [A, undated], fetchedAt: '' }), 60)], q, { now: NOW })
    expect(r.current.map((o) => o.id)).toEqual([A.id])
    expect(r.undated.map((o) => o.id)).toEqual(['u'])
  })
  it('missing, zero, fractional-cent and future-dated prices are dropped', async () => {
    const bad = [
      { ...A, id: '1', packagePrice: 0 },
      { ...A, id: '2', packagePrice: 218.5 },
      { ...A, id: '3', packagePrice: NaN },
      { ...A, id: '4', verifiedAt: new Date(NOW + 86_400_000).toISOString() },
      { ...A, id: '5', verifiedAt: 'ontem' },
    ]
    const r = await fetchAllOffers([provider('p', async () => ({ state: 'ok', offers: bad as Offer[], fetchedAt: '' }))], q, { now: NOW })
    expect(r.current).toEqual([])
  })
  it('duplicate offers collapse to the latest', () => {
    const older = { ...A, id: 'old', verifiedAt: new Date(NOW - 600_000).toISOString() }
    expect(dedupe([older, A]).map((o) => o.id)).toEqual(['Farmácia A'])
    expect(dedupe([A, { ...A, id: 'other price', packagePrice: 21900 }])).toHaveLength(2)
  })
  it('caches successful answers per provider', async () => {
    let calls = 0
    const p = provider('p', async () => { calls++; return { state: 'ok', offers: [A], fetchedAt: '' } })
    await fetchAllOffers([p], q, { now: NOW })
    const second = await fetchAllOffers([p], q, { now: NOW + 60_000 })
    expect(calls).toBe(1)
    expect(second.outcomes[0].status).toMatchObject({ state: 'ok', fromCache: true })
    await fetchAllOffers([p], q, { now: NOW + 11 * 60_000 })
    expect(calls).toBe(2)
  })
})
