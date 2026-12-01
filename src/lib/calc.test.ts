import { describe, expect, it } from 'vitest'
import { forecast, scheduleFor, dailyUnits, unitPrice, doseHistory, historySummary } from './calc'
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

import { unitsNeeded, isFinished } from './calc'
import { buildIcs } from './ics'

describe('temporary treatments', () => {
  const temp = med({ times: ['08:00', '20:00'], stock: 10, startDate: '2026-11-25', endDate: '2026-12-05' })
  it('needs only the doses until the end date', () => {
    // Dec 1 (08 + 20) … Dec 5 = 5 days × 2
    expect(unitsNeeded(temp, [], new Date(2026, 11, 5), now)).toBe(10)
  })
  it('stock covering the rest of the treatment never triggers a refill', () => {
    const f = forecast(temp, [], now)
    expect(f.coversUntilEnd).toBe(true)
    expect(f.status).toBe('ok')
    expect(forecast({ ...temp, stock: 4 }, [], now).status).toBe('low')
  })
  it('future start: nothing in stock is not "out" today — it runs out at the first scheduled dose', () => {
    const f = forecast(med({ startDate: '2026-12-20', stock: 0, refillDays: 3 }), [], now)
    expect(f.status).toBe('ok')
    expect(f.runOutAt).toEqual(new Date(2026, 11, 20, 8, 0))
    expect(f.buyBy).toEqual(new Date(2026, 11, 17))
  })
  it('future start: units needed count only from the start date', () => {
    expect(unitsNeeded(med({ startDate: '2026-12-10', times: ['08:00', '20:00'] }), [], new Date(2026, 11, 14), now)).toBe(10)
  })
  it('fractional doses: 3 mL at 0,1 mL three times a day lasts exactly 10 days', () => {
    const f = forecast(med({ unit: 'ml', dosePerTake: 0.1, stock: 3, times: ['06:00', '14:00', '22:00'], refillDays: 0 }), [], new Date(2026, 11, 1, 0, 0))
    expect(f.runOutAt).toEqual(new Date(2026, 11, 11, 6, 0))
  })
  it('out today when a dose is due and stock cannot cover it', () => {
    expect(forecast(med({ stock: 0.5, times: ['20:00'] }), [], now).status).toBe('out')
  })
  it('no doses before the start or after the end', () => {
    const s = scheduleFor([med({ startDate: '2026-12-02' })], [], now, now)
    expect(s).toHaveLength(0)
    expect(isFinished(med({ endDate: '2026-11-30' }), now)).toBe(true)
  })
  it('calendar events stop on the end date and can hide names', () => {
    const ics = buildIcs([temp], [], [{ id: 'p1', name: 'Eu', color: '' }], now)
    expect(ics).toContain('RRULE:FREQ=DAILY;UNTIL=20261205T235959')
    expect(ics).toContain('SUMMARY:Lembrete: Atenolol 25mg')
    expect(ics).not.toContain('DESCRIPTION:Tomar') // neutral: points to the record
    const priv = buildIcs([temp], [], [{ id: 'p1', name: 'Eu', color: '' }], now, { private: true })
    expect(priv).not.toContain('Atenolol')
    expect(priv).toContain('Lembrete de tratamento (DoseCerta)')
    expect(buildIcs([{ ...temp, endDate: '2026-11-30' }], [], [], now)).not.toContain('BEGIN:VEVENT')
  })
  it('weekly schedules keep their days and start date', () => {
    const w = buildIcs([med({ daysOfWeek: [1, 3], startDate: '2026-12-10' })], [], [], now)
    expect(w).toContain('RRULE:FREQ=WEEKLY;BYDAY=MO,WE')
    expect(w).toContain('DTSTART:20261210T080000')
  })
})

describe('dose history and missed doses', () => {
  const now = new Date(2026, 11, 3, 12, 0)
  const m = med({ times: ['08:00', '20:00'], createdAt: new Date(2026, 11, 1, 10, 0).toISOString() })
  const log = (date: string, time: string, status: 'taken' | 'skipped') => ({ id: date + time, medId: m.id, date, time, status, at: `${date}T${time}:05` })

  it('taken, skipped and not registered doses since the medication was added', () => {
    const h = doseHistory([m], [log('2026-12-01', '20:00', 'taken'), log('2026-12-02', '08:00', 'skipped')], new Date(2026, 10, 25), now)
    expect(h.map((x) => `${x.date} ${x.time} ${x.status}`)).toEqual([
      '2026-12-03 08:00 missed',
      '2026-12-02 20:00 missed',
      '2026-12-02 08:00 skipped',
      '2026-12-01 20:00 taken',
    ]) // 1 Dec 08:00 was before the medication was added → not counted
    expect(historySummary(h)).toEqual({ total: 4, taken: 1, skipped: 1, missed: 2 })
  })

  it('a dose within the grace period is not yet "missed"', () => {
    const h = doseHistory([m], [], new Date(2026, 11, 3), new Date(2026, 11, 3, 8, 45))
    expect(h).toEqual([])
  })

  it('respects start/end dates and weekdays', () => {
    const t = med({ times: ['08:00'], startDate: '2026-12-02', endDate: '2026-12-02', createdAt: '2026-11-01T00:00:00Z' })
    expect(doseHistory([t], [], new Date(2026, 10, 28), now).map((x) => x.date)).toEqual(['2026-12-02'])
  })
})

