/*
 * Native reminder planning (pure, no Capacitor imports — fully unit-tested).
 *
 * Turns the active treatments into the set of local notifications the phone should hold.
 * Rules:
 *  - Continuous treatments that already started: REPEATING notifications (daily, or per weekday).
 *    They keep firing even if the app is never opened again — reliability first. (A repeating
 *    notification can't skip one day, so it also fires when that dose was marked early; the text
 *    says so.)
 *  - Treatments with a future start or an end date: ONE-SHOT notifications for each dose in the
 *    next `horizonDays`, refreshed every time the app opens or data changes.
 *  - iOS keeps at most 64 pending local notifications per app: the plan stays under `limit`
 *    (repeating ones first, then the nearest one-shots) and reports what didn't fit.
 *  - Never changes doses or times: it only mirrors what the person registered.
 */
import { dateKey, parseDay, takesOn } from '../calc'
import type { DoseLog, Medication, Profile } from '../types'

export type PlannedSchedule =
  | { kind: 'repeat'; hour: number; minute: number; weekday?: number } // weekday: 1 = Sunday … 7 = Saturday (Capacitor)
  | { kind: 'at'; at: Date }

export interface PlannedNotification {
  id: number
  title: string
  body: string
  medId: string
  time: string
  schedule: PlannedSchedule
}

export interface Plan {
  notifications: PlannedNotification[]
  /** Doses that couldn't be scheduled because of the platform limit. */
  dropped: number
}

export interface PlanOptions {
  limit: number
  horizonDays: number
  hideNames: boolean
  profiles: Profile[]
}

/** iOS: 64 pending per app (keep margin). Android: no fixed cap; stay well under the alarm limit. */
export const LIMITS = { ios: 60, android: 300 } as const

/** Stable positive 31-bit id (FNV-1a), so rescheduling replaces rather than duplicates. */
export function notificationId(key: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 1) || 1
}

function text(med: Medication, time: string, o: PlanOptions): { title: string; body: string } {
  if (o.hideNames) return { title: 'Hora do remédio', body: `Dose das ${time}. Abra o DoseCerta para ver qual. Se já tomou, ignore.` }
  const who = o.profiles.length > 1 ? `${o.profiles.find((p) => p.id === med.profileId)?.name ?? ''}: ` : ''
  return { title: `Hora do ${med.name}`, body: `${who}dose das ${time}, conforme cadastrado. Se já tomou, ignore.` }
}

export function planNotifications(meds: Medication[], logs: DoseLog[], now: Date, o: PlanOptions): Plan {
  const today = dateKey(now)
  const repeats: PlannedNotification[] = []
  const shots: PlannedNotification[] = []
  const logged = new Set(logs.map((l) => `${l.medId}|${l.date}|${l.time}`))

  for (const med of meds) {
    if (med.archivedAt || med.times.length === 0) continue
    if (med.endDate && med.endDate < today) continue
    const startsLater = !!med.startDate && med.startDate > today
    if (!startsLater && !med.endDate) {
      for (const time of med.times) {
        const [hour, minute] = time.split(':').map(Number)
        const days = med.daysOfWeek.length ? [...med.daysOfWeek].sort() : [null]
        for (const d of days) {
          repeats.push({
            id: notificationId(`r|${med.id}|${time}|${d ?? '*'}`),
            ...text(med, time, o),
            medId: med.id,
            time,
            schedule: d === null ? { kind: 'repeat', hour, minute } : { kind: 'repeat', hour, minute, weekday: d + 1 },
          })
        }
      }
      continue
    }
    const last = med.endDate ? parseDay(med.endDate) : null
    for (let i = 0; i <= o.horizonDays; i++) {
      const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)
      if (last && day > last) break
      if (!takesOn(med, day)) continue
      const key = dateKey(day)
      for (const time of med.times) {
        const [hour, minute] = time.split(':').map(Number)
        const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute) // local wall-clock time
        if (at <= now || logged.has(`${med.id}|${key}|${time}`)) continue
        shots.push({ id: notificationId(`a|${med.id}|${key}|${time}`), ...text(med, time, o), medId: med.id, time, schedule: { kind: 'at', at } })
      }
    }
  }

  shots.sort((a, b) => (a.schedule as { at: Date }).at.getTime() - (b.schedule as { at: Date }).at.getTime())
  const all = [...repeats, ...shots]
  return { notifications: all.slice(0, o.limit), dropped: Math.max(0, all.length - o.limit) }
}
