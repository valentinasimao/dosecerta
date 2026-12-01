/*
 * Native reminder planning (pure, no Capacitor imports — fully unit-tested).
 *
 * V0.5 design — "rolling window of individual notifications":
 *  - Every scheduled dose time becomes ONE individually scheduled notification (never a repeating
 *    one). Doses of several medicines at the same minute share one notification.
 *  - When a dose is confirmed (taken or skipped) the plan is rebuilt and that notification is
 *    removed — or, if other medicines in the same slot are still open, its text is updated. This
 *    avoids a reminder for a dose that was already taken (risk of a duplicate dose).
 *  - iOS keeps at most 64 pending notifications per app. The plan fills the nearest slots up to the
 *    limit (minus one), within `horizonDays`.
 *  - The last pending notification is a CONTINUITY notice placed before the window ends, telling the
 *    person to open the app so the next reminders can be scheduled. Reminders are therefore never
 *    dropped silently: the app shows "programados até …", and the phone itself warns before the
 *    scheduled reminders run out.
 *  - The window is replenished every time the app opens or returns to the foreground, and whenever
 *    data changes. If the app is not opened, reminders stop after the window (the continuity notice
 *    is the last one) — the app says so; nothing is guaranteed to arrive.
 *  - Wording is neutral ("confira seu registro"); it never tells the person to take a dose, never
 *    states amounts, and never changes doses or times.
 */
import { dateKey, takesOn } from '../calc'
import type { DoseLog, Medication, Profile } from '../types'

export interface PlannedNotification {
  id: number
  title: string
  body: string
  at: Date
  /** 'dose' = one time slot (one or more medicines); 'continuidade' = window-ending notice. */
  kind: 'dose' | 'continuidade'
  /** Medicines in the slot (for tapping through). */
  medIds: string[]
  time?: string
}

export interface Plan {
  notifications: PlannedNotification[]
  /** Time of the last scheduled dose slot (null if none). Shown as "programados até". */
  coveredUntil: Date | null
  /** Dose slots inside the horizon that didn't fit (scheduled on a later refresh). */
  deferred: number
}

export interface PlanOptions {
  /** Max pending notifications, including the continuity notice. */
  limit: number
  horizonDays: number
  hideNames: boolean
  profiles: Profile[]
}

/** iOS: 64 pending per app (margin kept). Android: no fixed cap; stay well under the alarm limit. */
export const LIMITS = { ios: 60, android: 300 } as const
export const HORIZON_DAYS = { ios: 14, android: 30 } as const

/** Stable positive 31-bit id (FNV-1a), so rescheduling replaces rather than duplicates. */
export function notificationId(key: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 1) || 1
}

const CONTINUITY_ID = notificationId('continuidade')

/** Neutral text for one time slot. Exported for tests. */
export function slotText(meds: Medication[], time: string, o: PlanOptions): { title: string; body: string } {
  if (o.hideNames) {
    return meds.length === 1
      ? { title: 'DoseCerta', body: `Você tem um lembrete de tratamento (${time}). Confira seu registro no DoseCerta.` }
      : { title: 'DoseCerta', body: `Você tem ${meds.length} lembretes de tratamento (${time}). Confira seu registro no DoseCerta.` }
  }
  const many = o.profiles.length > 1
  const names = meds.map((m) => (many ? `${m.name} (${o.profiles.find((p) => p.id === m.profileId)?.name ?? ''})` : m.name)).join(', ')
  return { title: `Lembrete das ${time}`, body: `${names}. Confira no DoseCerta se já foi registrado.` }
}

export function planNotifications(meds: Medication[], logs: DoseLog[], now: Date, o: PlanOptions): Plan {
  const logged = new Set(logs.map((l) => `${l.medId}|${l.date}|${l.time}`))
  const slots = new Map<string, { at: Date; time: string; date: string; meds: Medication[] }>()
  const today = dateKey(now)

  for (const med of meds) {
    if (med.archivedAt || med.times.length === 0) continue
    if (med.endDate && med.endDate < today) continue
    for (let i = 0; i <= o.horizonDays; i++) {
      // Local calendar day i days ahead; wall-clock times (follows DST and the device time zone).
      const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i)
      if (!takesOn(med, day)) continue
      const key = dateKey(day)
      for (const time of med.times) {
        if (logged.has(`${med.id}|${key}|${time}`)) continue
        const [hour, minute] = time.split(':').map(Number)
        const at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute)
        if (at <= now) continue
        const k = `${key}|${time}`
        const s = slots.get(k) ?? { at, time, date: key, meds: [] }
        s.meds.push(med)
        slots.set(k, s)
      }
    }
  }

  const ordered = [...slots.values()].sort((a, b) => a.at.getTime() - b.at.getTime())
  const room = Math.max(0, o.limit - 1) // one place kept for the continuity notice
  const chosen = ordered.slice(0, room)
  const notifications: PlannedNotification[] = chosen.map((s) => ({
    id: notificationId(`slot|${s.date}|${s.time}`),
    ...slotText([...s.meds].sort((a, b) => a.name.localeCompare(b.name)), s.time, o),
    at: s.at,
    kind: 'dose',
    medIds: s.meds.map((m) => m.id),
    time: s.time,
  }))

  const coveredUntil = chosen.length ? chosen[chosen.length - 1].at : null
  // Are there doses after the window? (slots that didn't fit, or treatments continuing past the horizon)
  const lastDay = dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + o.horizonDays))
  const continues =
    ordered.length > chosen.length ||
    meds.some((m) => !m.archivedAt && m.times.length > 0 && (!m.endDate || m.endDate > lastDay))
  // Continuity notice: before the last scheduled slot (up to a day earlier), only if reminders continue after it.
  if (coveredUntil && continues) {
    const lead = Math.min(24 * 3_600_000, (coveredUntil.getTime() - now.getTime()) / 2)
    const at = new Date(Math.max(now.getTime() + 60_000, coveredUntil.getTime() - lead))
    notifications.push({
      id: CONTINUITY_ID,
      kind: 'continuidade',
      title: 'DoseCerta',
      body: 'Os lembretes programados neste aparelho estão terminando. Abra o DoseCerta para programar os próximos.',
      at,
      medIds: [],
    })
  }
  notifications.sort((a, b) => a.at.getTime() - b.at.getTime())
  return { notifications, coveredUntil, deferred: ordered.length - chosen.length }
}
