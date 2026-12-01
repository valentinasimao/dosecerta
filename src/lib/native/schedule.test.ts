import { describe, expect, it } from 'vitest'
import type { Medication } from '../types'
import { LIMITS, notificationId, planNotifications } from './schedule'
import { toSchema } from './notifications'

const med = (over: Partial<Medication> = {}): Medication => ({
  id: 'm1', profileId: 'p1', name: 'Losartana 50 mg', unit: 'comprimido', dosePerTake: 1, times: ['08:00', '20:00'],
  daysOfWeek: [], stock: 30, refillDays: 7, prices: [], createdAt: '2026-11-01T10:00:00Z', ...over,
})
const now = new Date(2026, 11, 1, 12, 0) // Tue 1 Dec 2026, 12:00 local
const opts = { limit: LIMITS.ios, horizonDays: 14, hideNames: true, profiles: [{ id: 'p1', name: 'Eu', color: '#000' }] }

describe('native reminder plan', () => {
  it('continuous daily treatment → one repeating notification per time', () => {
    const p = planNotifications([med()], [], now, opts)
    expect(p.notifications.map((n) => n.schedule)).toEqual([
      { kind: 'repeat', hour: 8, minute: 0 },
      { kind: 'repeat', hour: 20, minute: 0 },
    ])
    expect(p.dropped).toBe(0)
  })

  it('specific weekdays → repeating per weekday (Capacitor: 1 = Sunday)', () => {
    const p = planNotifications([med({ times: ['09:30'], daysOfWeek: [1, 3] })], [], now, opts)
    expect(p.notifications.map((n) => n.schedule)).toEqual([
      { kind: 'repeat', hour: 9, minute: 30, weekday: 2 },
      { kind: 'repeat', hour: 9, minute: 30, weekday: 4 },
    ])
  })

  it('temporary treatment → one-shots only until the end date, skipping past times and doses already marked', () => {
    const p = planNotifications(
      [med({ endDate: '2026-12-03' })],
      [{ id: 'l', medId: 'm1', date: '2026-12-01', time: '20:00', status: 'taken', at: '' }],
      now,
      opts,
    )
    const at = p.notifications.map((n) => (n.schedule.kind === 'at' ? n.schedule.at : null))
    expect(at).toEqual([new Date(2026, 11, 2, 8, 0), new Date(2026, 11, 2, 20, 0), new Date(2026, 11, 3, 8, 0), new Date(2026, 11, 3, 20, 0)])
  })

  it('future start → nothing before the start date', () => {
    const p = planNotifications([med({ startDate: '2026-12-10', times: ['08:00'] })], [], now, opts)
    const first = p.notifications[0].schedule
    expect(first.kind === 'at' && first.at).toEqual(new Date(2026, 11, 10, 8, 0))
    expect(p.notifications).toHaveLength(6) // 10th…15th (14-day horizon)
  })

  it('finished or archived treatments are not scheduled', () => {
    expect(planNotifications([med({ endDate: '2026-11-30' }), med({ id: 'm2', archivedAt: '2026-11-01' })], [], now, opts).notifications).toEqual([])
  })

  it('times are local wall-clock times', () => {
    const p = planNotifications([med({ endDate: '2026-12-02', times: ['07:15'] })], [], now, opts)
    const s = p.notifications[0].schedule
    expect(s.kind === 'at' && [s.at.getHours(), s.at.getMinutes()]).toEqual([7, 15])
  })

  it('stays under the iOS limit: repeating first, nearest one-shots next, and reports what was dropped', () => {
    const many = Array.from({ length: 12 }, (_, i) => med({ id: `c${i}`, times: ['06:00', '12:00', '18:00', '23:00'] })) // 48 repeating
    const temp = med({ id: 't', endDate: '2026-12-31', times: ['10:00', '22:00'] }) // ~60 one-shots
    const p = planNotifications([...many, temp], [], now, opts)
    expect(p.notifications).toHaveLength(60)
    expect(p.notifications.filter((n) => n.schedule.kind === 'repeat')).toHaveLength(48)
    const shots = p.notifications.filter((n) => n.schedule.kind === 'at').map((n) => (n.schedule as { at: Date }).at)
    expect(shots[0]).toEqual(new Date(2026, 11, 1, 22, 0))
    expect(p.dropped).toBeGreaterThan(0)
  })

  it('private by default: no medicine name in the notification', () => {
    const [n] = planNotifications([med()], [], now, opts).notifications
    expect(n.title + n.body).not.toContain('Losartana')
    const [named] = planNotifications([med()], [], now, { ...opts, hideNames: false }).notifications
    expect(named.title).toContain('Losartana')
  })

  it('never states a dose amount (mirrors the schedule only)', () => {
    const [n] = planNotifications([med({ dosePerTake: 2 })], [], now, { ...opts, hideNames: false }).notifications
    expect(n.body).not.toMatch(/\b2\b|comprimido/)
  })

  it('ids are stable across runs and distinct', () => {
    const a = planNotifications([med()], [], now, opts).notifications.map((n) => n.id)
    const b = planNotifications([med()], [], new Date(2026, 11, 5), opts).notifications.map((n) => n.id)
    expect(a).toEqual(b)
    expect(new Set(a).size).toBe(a.length)
    expect(notificationId('x')).toBeGreaterThan(0)
  })

  it('converts to the plugin format', () => {
    const [rep] = planNotifications([med({ times: ['08:00'], daysOfWeek: [0] })], [], now, opts).notifications
    expect(toSchema(rep).schedule).toEqual({ on: { hour: 8, minute: 0, weekday: 1 }, repeats: true, allowWhileIdle: true })
    const [shot] = planNotifications([med({ endDate: '2026-12-02', times: ['08:00'] })], [], now, opts).notifications
    expect(toSchema(shot).schedule).toEqual({ at: new Date(2026, 11, 2, 8, 0), allowWhileIdle: true })
    expect(toSchema(shot).channelId).toBe('doses')
  })
})
