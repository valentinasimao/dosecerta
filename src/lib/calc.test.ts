import { describe, expect, it } from 'vitest'
import { forecast, scheduleFor, dailyUnits, unitPrice } from './calc'
import type { DoseLog, Medication } from './types'

function med(p: Partial<Medication> = {}): Medication {
  return {
    id: 'm1', profileId: 'p1', name: 'Atenolol 25mg', unit: 'comprimido', dosePerTake: 1,
    times: ['08:00'], daysOfWeek: [], stock: 10, refillDays: 3, prices: [], createdAt: '', ...p,
  }
}
// Tue 1 Dec 2026, 10:00
const now = new Date(2026, 11, 1, 10, 0)

describe('forecast', () => {
  it('counts today’s unlogged dose, so 10 pills at 1/day last through day 9', () => {
    const f = forecast(med(), [], now)
    // doses on Dec 1..10 use all 10 pills; the Dec 11 dose can't be covered
    expect(f.runOutAt).toEqual(new Date(2026, 11, 11, 8, 0))
    expect(f.daysLeft).toBe(10)
    expect(f.status).toBe('ok')
    expect(f.buyBy).toEqual(new Date(2026, 11, 8))
  })

  it('taking today’s dose does not change the run-out date', () => {
    const logs: DoseLog[] = [{ id: 'l', medId: 'm1', date: '2026-12-01', time: '08:00', status: 'taken', at: '' }]
    expect(forecast(med({ stock: 9 }), logs, now).runOutAt).toEqual(new Date(2026, 11, 11, 8, 0))
  })

  it('handles twice a day and doses of 2', () => {
    const f = forecast(med({ times: ['20:00', '08:00'], dosePerTake: 2, stock: 8 }), [], now)
    // 08 today, 20 today, 08 tomorrow, 20 tomorrow → 8 used; next is Dec 3 08:00
    expect(f.runOutAt).toEqual(new Date(2026, 11, 3, 8, 0))
    expect(f.daysLeft).toBe(2)
    expect(f.status).toBe('low')
  })

  it('respects weekdays (Mon/Wed/Fri)', () => {
    const f = forecast(med({ daysOfWeek: [1, 3, 5], stock: 3 }), [], now)
    // Wed 2, Fri 4, Mon 7 → out on Wed 9
    expect(f.runOutAt).toEqual(new Date(2026, 11, 9, 8, 0))
  })

  it('is out when stock cannot cover one dose', () => {
    expect(forecast(med({ stock: 0.5 }), [], now).status).toBe('out')
  })

  it('has no run-out date without a schedule', () => {
    expect(forecast(med({ times: [] }), [], now).daysLeft).toBe(Infinity)
  })
})

describe('scheduleFor', () => {
  it('labels late, now, upcoming and taken doses', () => {
    const m = med({ times: ['07:00', '10:15', '18:00', '09:00'] })
    const logs: DoseLog[] = [{ id: 'l', medId: 'm1', date: '2026-12-01', time: '09:00', status: 'taken', at: '' }]
    const s = scheduleFor([m], logs, now, now)
    expect(s.map((x) => [x.time, x.status])).toEqual([
      ['07:00', 'late'], ['09:00', 'taken'], ['10:15', 'now'], ['18:00', 'upcoming'],
    ])
  })
})

describe('helpers', () => {
  it('averages weekday schedules', () => {
    expect(dailyUnits(med({ daysOfWeek: [1, 3, 5], times: ['08:00', '20:00'] }))).toBeCloseTo(6 / 7)
  })
  it('works out the Heparinox example: 6 syringes for R$218', () => {
    expect(unitPrice({ price: 218, units: 6 })).toBeCloseTo(36.33, 2)
  })
})
