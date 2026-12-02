import { describe, expect, it } from 'vitest'
import { lastPurchase, monthlyEstimate } from './gastos'
import type { Medication, PriceRecord } from './types'

function med(p: Partial<Medication> = {}): Medication {
  return {
    id: 'm1', profileId: 'p1', name: 'Losartana 50 mg', unit: 'comprimido', dosePerTake: 1,
    times: ['08:00', '20:00'], daysOfWeek: [], stock: 10, refillDays: 3, prices: [], createdAt: '', ...p,
  }
}
const buy = (p: Partial<PriceRecord>): PriceRecord => ({ id: 'x', date: '2026-11-20', store: 'Farmácia A', price: 30, units: 30, bought: true, ...p })
const now = new Date(2026, 11, 1, 6, 0) // before the first dose of the day

describe('monthly medication spending estimate', () => {
  it('uses the prescribed schedule for 30 days and the last recorded purchase', () => {
    // 2 per day × 30 days = 60 units; last purchase R$ 30,00 for 30 units = R$ 1,00 each
    const e = monthlyEstimate([med({ prices: [buy({ date: '2026-10-01', price: 60 }), buy({ date: '2026-11-20' })] })], [], now)
    expect(e.lines[0].units).toBe(60)
    expect(e.lines[0].basis).toMatchObject({ unitCents: 100, date: '2026-11-20', store: 'Farmácia A' })
    expect(e.totalCents).toBe(6000)
    expect(e.withoutPrice).toBe(0)
  })

  it('never invents a price: a medicine with no recorded purchase has no amount and is excluded from the total', () => {
    const e = monthlyEstimate([med({ id: 'a' }), med({ id: 'b', prices: [buy({})] })], [], now)
    expect(e.withoutPrice).toBe(1)
    expect(e.lines.find((l) => l.med.id === 'a')!.cents).toBeUndefined()
    expect(e.totalCents).toBe(6000)
  })

  it('ignores prices only seen (not bought) and records without quantity or price', () => {
    const p = [buy({ bought: false, price: 1 }), buy({ units: 0, date: '2026-11-30' }), buy({ price: 0, date: '2026-11-29' })]
    expect(lastPurchase(p)).toBeUndefined()
  })

  it('respects the treatment end date and weekdays', () => {
    // ends on Dec 5 → 5 days × 2 = 10 units
    expect(monthlyEstimate([med({ endDate: '2026-12-05', prices: [buy({})] })], [], now).lines[0].units).toBe(10)
    // Mondays only, once: Dec 7, 14, 21, 28 = 4 units
    expect(monthlyEstimate([med({ times: ['08:00'], daysOfWeek: [1], prices: [buy({})] })], [], now).lines[0].units).toBe(4)
  })

  it('leaves out finished treatments and medicines without a schedule', () => {
    const e = monthlyEstimate([med({ endDate: '2026-11-01' }), med({ id: 'x', times: [] })], [], now)
    expect(e.lines).toHaveLength(0)
  })

  it('uses the dose as prescribed (half tablets stay halves)', () => {
    const e = monthlyEstimate([med({ dosePerTake: 0.5, times: ['08:00'], prices: [buy({})] })], [], now)
    expect(e.lines[0].units).toBe(15)
    expect(e.totalCents).toBe(1500)
  })
})
