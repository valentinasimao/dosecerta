/*
 * Native local notifications (Capacitor). Only active inside the Android/iOS app; the web/PWA
 * keeps its in-app reminder loop (src/lib/reminders.ts).
 *
 * Keeps the phone's pending notifications equal to planNotifications() (rolling window of single
 * notifications — confirming a dose removes its reminder at the next sync).
 *
 * Audit HIGH-01 (V0.5.1): the sync is INCREMENTAL and VERIFIED. Each notification carries a signature
 * (extra.sig) of what it says and when. Only pending notifications that are no longer wanted or have
 * changed are cancelled; only missing or changed ones are scheduled. Afterwards the pending list is
 * read back from the phone and the status (count, coverage, gaps) is computed from what is ACTUALLY
 * pending — never from the plan. A partial scheduling failure is reported with the first uncovered
 * time; stale coverage from an earlier sync is never kept.
 *
 * It runs:
 *   - at start-up, whenever treatment data changes (debounced), and every time the app returns
 *     to the foreground (covers time-zone changes, clock changes and the one-shot horizon);
 *   - after a device restart the plugin restores pending notifications itself (BOOT_COMPLETED).
 * Untested on a physical device — see docs/TESTE_APARELHO.md.
 */
import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications'
import { activeMeds, getState, subscribe } from '../store'
import { HORIZON_DAYS, LIMITS, notificationId, planNotifications, type Plan, type PlannedNotification } from './schedule'

export type NativePermission = 'granted' | 'denied' | 'prompt' | 'unsupported'

export interface NativeReminderStatus {
  permission: NativePermission
  /** Android 12+: exact alarms allowed (otherwise reminders can be delayed by several minutes). */
  exactAlarms: 'granted' | 'denied' | 'not-applicable'
  /** Dose notifications currently scheduled on the phone (continuity notice not counted). */
  scheduled: number
  /** Last dose slot covered by scheduled notifications (ISO). After it, the app must be opened again. */
  coveredUntil?: string
  /** Dose slots within the horizon left for the next refresh (platform limit). */
  deferred: number
  lastSync?: string
  error?: string
  /** Old notifications could not be removed: one may ring for a dose already confirmed. */
  staleRisk?: boolean
  /** Audit HIGH-01: planned dose reminders that are NOT actually pending on the phone after the sync. */
  missing?: number
  /** Audit HIGH-01: time of the first planned dose reminder that is not pending (ISO) — coverage stops before it. */
  firstGap?: string
}

let status: NativeReminderStatus = { permission: 'unsupported', exactAlarms: 'not-applicable', scheduled: 0, deferred: 0 }
const listeners = new Set<() => void>()
const setStatus = (p: Partial<NativeReminderStatus>) => {
  status = { ...status, ...p }
  listeners.forEach((l) => l())
}
export const getNativeStatus = () => status
export function onNativeStatus(l: () => void) {
  listeners.add(l)
  return () => listeners.delete(l)
}

export const isNative = () => Capacitor.isNativePlatform()

const CHANNEL = 'doses'

/** Converts the plan into the plugin's format. Exported for tests. Always a single delivery (never repeating). */
export function toSchema(n: PlannedNotification): LocalNotificationSchema {
  return {
    id: n.id,
    title: n.title,
    body: n.body,
    channelId: CHANNEL,
    schedule: { at: n.at, allowWhileIdle: true },
    extra: { kind: n.kind, medIds: n.medIds, time: n.time, sig: signature(n) },
  }
}

/** Audit HIGH-01: identifies the exact content and time of a notification (changes if either changes). */
export function signature(n: Pick<PlannedNotification, 'kind' | 'title' | 'body' | 'at'>): string {
  return `s${notificationId(`${n.kind}|${n.title}|${n.body}|${n.at.toISOString()}`).toString(36)}`
}

type Pending = { id: number; title?: string; body?: string; extra?: unknown }
const sigOf = (p: Pending): string | undefined => {
  const e = p.extra as { sig?: unknown } | null | undefined
  return e && typeof e === 'object' && typeof e.sig === 'string' ? e.sig : undefined
}
/**
 * Is this pending notification exactly the wanted one? By signature; if the platform returned no
 * extra (both official plugins do — iOS cap_extra, Android extra), by title + body as a fallback.
 */
function matches(want: LocalNotificationSchema | undefined, p: Pending): boolean {
  if (!want) return false
  const s = sigOf(p)
  if (s !== undefined) return s === (want.extra as { sig: string }).sig
  return p.title === want.title && p.body === want.body
}

export interface Verification {
  /** Planned dose reminders actually pending with the right content and time. */
  scheduled: number
  /** Planned dose reminders not pending. */
  missing: number
  /** First planned dose time not pending (ISO). */
  firstGap?: string
  /** Last dose time covered WITHOUT any gap from now (ISO). Undefined if the first dose is missing. */
  coveredUntil?: string
  /** Pending ids that are not in the plan (or have old content): could ring for the wrong thing. */
  unexpected: number
}

/** Audit HIGH-01: compares the plan with what is actually pending on the phone. Pure; tested. */
export function verifyAgainstPending(plan: PlannedNotification[], pending: Pending[]): Verification {
  const actual = new Map(pending.map((p) => [p.id, p]))
  const wanted = new Map(plan.map((n) => [n.id, toSchema(n)]))
  const doses = plan.filter((n) => n.kind === 'dose').sort((a, b) => a.at.getTime() - b.at.getTime())
  let scheduled = 0
  let firstGap: Date | undefined
  let coveredUntil: Date | undefined
  for (const n of doses) {
    const got = actual.get(n.id)
    const ok = !!got && matches(wanted.get(n.id), got)
    if (ok) {
      scheduled++
      if (!firstGap) coveredUntil = n.at
    } else if (!firstGap) firstGap = n.at
  }
  const unexpected = pending.filter((p) => !matches(wanted.get(p.id), p)).length
  return { scheduled, missing: doses.length - scheduled, firstGap: firstGap?.toISOString(), coveredUntil: coveredUntil?.toISOString(), unexpected }
}

export function currentPlan(now = new Date()): Plan {
  const s = getState()
  const ios = Capacitor.getPlatform() === 'ios'
  return planNotifications(activeMeds(s), s.logs, now, {
    limit: ios ? LIMITS.ios : LIMITS.android,
    horizonDays: ios ? HORIZON_DAYS.ios : HORIZON_DAYS.android,
    hideNames: s.settings.notifyPrivate !== false,
    profiles: s.profiles,
  })
}

async function readPermission(): Promise<NativePermission> {
  const p = await LocalNotifications.checkPermissions()
  return p.display === 'granted' ? 'granted' : p.display === 'denied' ? 'denied' : 'prompt'
}

async function readExact(): Promise<NativeReminderStatus['exactAlarms']> {
  if (Capacitor.getPlatform() !== 'android') return 'not-applicable'
  try {
    const r = await LocalNotifications.checkExactNotificationSetting()
    return r.exact_alarm === 'granted' ? 'granted' : 'denied'
  } catch {
    return 'not-applicable'
  }
}

let syncing: Promise<void> | null = null
let again = false

/**
 * Makes the phone's pending notifications match the current plan, incrementally, then VERIFIES the
 * result by reading the pending list back (audit HIGH-01). Safe to call often.
 */
export function syncNativeReminders(): Promise<void> {
  if (!isNative()) return Promise.resolve()
  if (syncing) {
    again = true
    return syncing
  }
  syncing = (async () => {
    const lastSync = () => new Date().toISOString()
    let plan: PlannedNotification[] = []
    let permission: NativePermission = status.permission
    let exactAlarms = status.exactAlarms
    let failure: string | undefined
    try {
      permission = await readPermission()
      exactAlarms = await readExact()
      const p = permission === 'granted' ? currentPlan() : null
      plan = p?.notifications ?? []
      const desired = new Map(plan.map((n) => [n.id, toSchema(n)]))
      // 1. Cancel only what is no longer wanted or has changed (retry once), then check it is gone.
      for (let attempt = 0; attempt < 2; attempt++) {
        const pending: Pending[] = (await LocalNotifications.getPending()).notifications
        const stale = pending.filter((x) => !matches(desired.get(x.id), x))
        if (!stale.length) break
        await LocalNotifications.cancel({ notifications: stale.map((x) => ({ id: x.id })) }).catch(() => {})
      }
      const pending: Pending[] = (await LocalNotifications.getPending()).notifications
      const stillStale = pending.filter((x) => !matches(desired.get(x.id), x))
      if (stillStale.length) {
        // Don't add more on top of reminders that may ring for the wrong dose; the next sync retries.
        const v = verifyAgainstPending(plan, pending)
        setStatus({ permission, exactAlarms, ...coverage(v, p), staleRisk: true, error: `${stillStale.length} lembrete(s) antigo(s) não puderam ser removidos`, lastSync: lastSync() })
        return
      }
      if (!p) {
        setStatus({ permission, exactAlarms, scheduled: 0, deferred: 0, missing: 0, coveredUntil: undefined, firstGap: undefined, lastSync: lastSync(), error: undefined, staleRisk: false })
        return
      }
      // 2. Schedule only what is missing or changed.
      const have = new Set(pending.map((x) => x.id))
      const toAdd = plan.filter((n) => !have.has(n.id)).map(toSchema)
      if (toAdd.length) {
        try {
          await LocalNotifications.schedule({ notifications: toAdd })
        } catch (e) {
          // The plugin may have scheduled some before failing: the read-back below says what is real.
          failure = e instanceof Error ? e.message : String(e)
        }
      }
      // 3. Verify against what the phone actually holds.
      const after: Pending[] = (await LocalNotifications.getPending()).notifications
      const v = verifyAgainstPending(plan, after)
      setStatus({
        permission,
        exactAlarms,
        ...coverage(v, p),
        lastSync: lastSync(),
        error: v.missing ? `${v.missing} lembrete(s) não foram programados${failure ? ` (${failure})` : ''}` : undefined,
        staleRisk: v.unexpected > 0,
      })
    } catch (e) {
      // Unknown state: never keep coverage from an earlier sync.
      setStatus({ permission, exactAlarms, error: e instanceof Error ? e.message : String(e), staleRisk: true, scheduled: 0, coveredUntil: undefined, missing: undefined, firstGap: undefined, lastSync: lastSync() })
    } finally {
      syncing = null
      if (again) {
        again = false
        void syncNativeReminders()
      }
    }
  })()
  return syncing
}

function coverage(v: Verification, p: Plan | null): Partial<NativeReminderStatus> {
  return { scheduled: v.scheduled, missing: v.missing, firstGap: v.firstGap, coveredUntil: v.coveredUntil, deferred: p?.deferred ?? 0 }
}

export async function requestNativePermission(): Promise<NativePermission> {
  if (!isNative()) return 'unsupported'
  const r = await LocalNotifications.requestPermissions()
  await syncNativeReminders()
  return r.display === 'granted' ? 'granted' : r.display === 'denied' ? 'denied' : 'prompt'
}

/** Android 12+: opens the system screen where exact alarms can be allowed. */
export async function openExactAlarmSettings() {
  if (Capacitor.getPlatform() === 'android') await LocalNotifications.changeExactNotificationSetting()
}

let started = false

/** Call once after storage is ready. No-op in the browser. */
export async function startNativeReminders(onOpenDose?: (medId: string) => void) {
  if (!isNative() || started) return
  started = true
  if (Capacitor.getPlatform() === 'android') {
    await LocalNotifications.createChannel({
      id: CHANNEL,
      name: 'Lembretes de doses',
      description: 'Horários dos remédios cadastrados',
      importance: 5,
      visibility: 0, // private: content hidden on the lock screen unless the person changes it
      vibration: true,
    })
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  subscribe(() => {
    clearTimeout(timer)
    timer = setTimeout(() => void syncNativeReminders(), 1500)
  })
  App.addListener('resume', () => void syncNativeReminders())
  LocalNotifications.addListener('localNotificationActionPerformed', (a) => {
    const medIds = (a.notification.extra as { medIds?: string[] } | undefined)?.medIds
    if (medIds?.length === 1) onOpenDose?.(medIds[0])
  })
  await syncNativeReminders()
}

export interface ReminderNotice {
  level: 'erro' | 'aviso' | 'info'
  text: string
}

/**
 * What the home screen must say about native reminders (pure; tested). Never implies reminders
 * continue indefinitely: shows the end of the scheduled window when it is near.
 */
export function reminderNotice(st: NativeReminderStatus, hasMeds: boolean, now = new Date()): ReminderNotice | null {
  if (!hasMeds || st.permission === 'unsupported') return null
  if (st.permission === 'denied') return { level: 'erro', text: 'As notificações do DoseCerta estão desativadas neste aparelho — nenhum lembrete vai aparecer.' }
  if (st.permission === 'prompt') return { level: 'aviso', text: 'Os lembretes ainda não foram permitidos neste aparelho.' }
  if (st.staleRisk) return { level: 'erro', text: 'Não foi possível atualizar os lembretes do aparelho. Um lembrete de dose já registrada pode aparecer — confira seu registro antes de tomar.' }
  if (st.missing && st.firstGap) {
    const gap = new Date(st.firstGap).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
    return { level: 'erro', text: `Alguns lembretes não puderam ser programados neste aparelho. A partir de ${gap} pode não aparecer aviso. Abra o DoseCerta mais tarde para tentar de novo.` }
  }
  if (st.error) return { level: 'aviso', text: `Os lembretes não puderam ser programados (${st.error}).` }
  if (!st.coveredUntil) return null
  const until = new Date(st.coveredUntil)
  const days = (until.getTime() - now.getTime()) / 86_400_000
  const when = until.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
  if (days < 3) return { level: 'aviso', text: `Lembretes programados só até ${when}. Abra o DoseCerta para programar os próximos.` }
  return { level: 'info', text: `Lembretes programados até ${when}.` }
}
