import { describe, expect, it } from 'vitest'
import type { DoseLog, Medication } from '../types'
import { HORIZON_DAYS, LIMITS, notificationId, planNotifications, slotText, type PlanOptions } from './schedule'
import { toSchema } from './notifications'

const med = (over: Partial<Medication> = {}): Medication => ({
  id: 'm1', profileId: 'p1', name: 'Losartana 50 mg', unit: 'comprimido', dosePerTake: 1, times: ['08:00', '20:00'],
  daysOfWeek: [], stock: 30, refillDays: 7, prices: [], createdAt: '2026-11-01T10:00:00Z', ...over,
})
const now = new Date(2026, 11, 1, 12, 0) // Tue 1 Dec 2026, 12:00 local
const profiles = [{ id: 'p1', name: 'Eu', color: '#000' }]
const ios: PlanOptions = { limit: LIMITS.ios, horizonDays: HORIZON_DAYS.ios, hideNames: true, profiles }
const doses = (p: ReturnType<typeof planNotifications>) => p.notifications.filter((n) => n.kind === 'dose')
const log = (medId: string, date: string, time: string, status: DoseLog['status'] = 'taken'): DoseLog => ({ id: `${medId}${date}${time}`, medId, date, time, status, at: '' })

describe('rolling window of individual notifications', () => {
  it('every dose is an individual one-shot notification at local wall-clock time (never repeating)', () => {
    const p = planNotifications([med({ endDate: '2026-12-02' })], [], now, ios)
    expect(doses(p).map((n) => n.at)).toEqual([new Date(2026, 11, 1, 20, 0), new Date(2026, 11, 2, 8, 0), new Date(2026, 11, 2, 20, 0)])
    for (const n of p.notifications) expect(toSchema(n).schedule).toEqual({ at: n.at, allowWhileIdle: true })
  })

  it('a dose confirmed early is not notified (taken or skipped) — the rebuilt plan drops it', () => {
    const before = planNotifications([med()], [], now, ios)
    const after = planNotifications([med()], [log('m1', '2026-12-01', '20:00')], now, ios)
    expect(doses(before)[0].at).toEqual(new Date(2026, 11, 1, 20, 0))
    expect(doses(after)[0].at).toEqual(new Date(2026, 11, 2, 8, 0))
    const skipped = planNotifications([med()], [log('m1', '2026-12-01', '20:00', 'skipped')], now, ios)
    expect(doses(skipped)[0].at).toEqual(new Date(2026, 11, 2, 8, 0))
  })

  it('same minute, several medicines and profiles → one notification; confirming one keeps the others', () => {
    const fam = [{ id: 'p1', name: 'Eu', color: '#000' }, { id: 'p2', name: 'Mãe', color: '#111' }]
    const meds = [med({ times: ['20:00'] }), med({ id: 'm2', name: 'Metformina', profileId: 'p2', times: ['20:00'] })]
    const p = planNotifications(meds, [], now, { ...ios, profiles: fam })
    expect(doses(p)[0].medIds.sort()).toEqual(['m1', 'm2'])
    expect(doses(p)[0].body).toContain('2 lembretes')
    const one = planNotifications(meds, [log('m1', '2026-12-01', '20:00')], now, { ...ios, profiles: fam })
    expect(doses(one)[0].medIds).toEqual(['m2'])
    expect(doses(one)[0].id).toBe(doses(p)[0].id) // same slot id: the pending one is replaced, not duplicated
    const named = planNotifications(meds, [], now, { ...ios, hideNames: false, profiles: fam })
    expect(doses(named)[0].body).toContain('Metformina (Mãe)')
  })

  it('respects weekdays, future start, end date; archived/finished get nothing', () => {
    const p = planNotifications([med({ times: ['09:30'], daysOfWeek: [3] })], [], now, ios) // Wednesdays
    expect(doses(p).every((n) => n.at.getDay() === 3)).toBe(true)
    const later = planNotifications([med({ startDate: '2026-12-10', times: ['08:00'] })], [], now, ios)
    expect(doses(later)[0].at).toEqual(new Date(2026, 11, 10, 8, 0))
    expect(planNotifications([med({ endDate: '2026-11-30' }), med({ id: 'x', archivedAt: '2026-11-01' })], [], now, ios).notifications).toEqual([])
  })

  it('a temporary treatment ending inside the window gets no continuity notice', () => {
    const p = planNotifications([med({ endDate: '2026-12-03' })], [], now, ios)
    expect(p.notifications.some((n) => n.kind === 'continuidade')).toBe(false)
    expect(p.deferred).toBe(0)
  })

  it('iOS limit: never more than 60 pending; nearest first; continuity notice before the window ends', () => {
    const many = Array.from({ length: 6 }, (_, i) => med({ id: `c${i}`, name: `Remédio ${i}`, times: [`0${i}:15`, `1${i}:45`] })) // 12 distinct slots/day
    const p = planNotifications(many, [], now, ios)
    expect(p.notifications).toHaveLength(60)
    expect(doses(p)).toHaveLength(59)
    expect(p.deferred).toBeGreaterThan(0)
    const times = doses(p).map((n) => n.at.getTime())
    expect([...times].sort((a, b) => a - b)).toEqual(times)
    const cont = p.notifications.find((n) => n.kind === 'continuidade')!
    expect(cont.at.getTime()).toBeLessThan(p.coveredUntil!.getTime())
    expect(cont.at.getTime()).toBeGreaterThanOrEqual(p.coveredUntil!.getTime() - 24 * 3_600_000)
    expect(cont.body).toContain('Abra o DoseCerta')
  })

  it('continuous treatment: the window ends at the horizon and the continuity notice announces it', () => {
    const p = planNotifications([med({ times: ['08:00'] })], [], now, ios)
    expect(doses(p)).toHaveLength(14) // 2nd … 15th Dec
    expect(p.coveredUntil).toEqual(new Date(2026, 11, 15, 8, 0))
    expect(p.notifications.filter((n) => n.kind === 'continuidade')).toHaveLength(1)
  })

  it('neutral wording: no names or amounts by default, no instruction to take', () => {
    const [n] = doses(planNotifications([med({ dosePerTake: 2 })], [], now, ios))
    expect(n.body).toBe('Você tem um lembrete de tratamento (20:00). Confira seu registro no DoseCerta.')
    for (const opt of [ios, { ...ios, hideNames: false }]) {
      const t = slotText([med({ dosePerTake: 2 })], '08:00', opt)
      expect(t.title + t.body).not.toMatch(/\btome\b|\btomar\b|hora de tomar|comprimido|\b2\b/i)
    }
  })

  it('ids are stable per slot and distinct; continuity has its own id', () => {
    const a = planNotifications([med()], [], now, ios).notifications.map((n) => n.id)
    expect(new Set(a).size).toBe(a.length)
    expect(notificationId('slot|2026-12-02|08:00')).toBe(notificationId('slot|2026-12-02|08:00'))
  })

  it('time-zone / DST safety: every notification is at the registered local hour and minute', () => {
    // Over a long horizon (covers any DST change in the test machine's zone — run `npm run test:tz`).
    const p = planNotifications([med({ times: ['07:15', '21:40'] })], [], now, { ...ios, limit: 1000, horizonDays: 200 })
    for (const n of doses(p)) expect([n.at.getHours(), n.at.getMinutes()]).toEqual(n.time === '07:15' ? [7, 15] : [21, 40])
  })

  it('Android allows a longer window', () => {
    const p = planNotifications([med()], [], now, { ...ios, limit: LIMITS.android, horizonDays: HORIZON_DAYS.android })
    expect(doses(p).length).toBe(61) // 20:00 today + 30 days × 2
  })
})
