/*
 * Native local notifications (Capacitor). Only active inside the Android/iOS app; the web/PWA
 * keeps its in-app reminder loop (src/lib/reminders.ts).
 *
 * Keeps the phone's pending notifications equal to planNotifications() (rolling window of single
 * notifications — confirming a dose removes its reminder at the next sync):
 *   - at start-up, whenever treatment data changes (debounced), and every time the app returns
 *     to the foreground (covers time-zone changes, clock changes and the one-shot horizon);
 *   - after a device restart the plugin restores pending notifications itself (BOOT_COMPLETED).
 * Untested on a physical device — see docs/TESTE_APARELHO.md.
 */
import { App } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import { LocalNotifications, type LocalNotificationSchema } from '@capacitor/local-notifications'
import { activeMeds, getState, subscribe } from '../store'
import { HORIZON_DAYS, LIMITS, planNotifications, type Plan, type PlannedNotification } from './schedule'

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
    extra: { kind: n.kind, medIds: n.medIds, time: n.time },
  }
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

/** Replaces all pending DoseCerta notifications with the current plan. Safe to call often. */
export function syncNativeReminders(): Promise<void> {
  if (!isNative()) return Promise.resolve()
  if (syncing) {
    again = true
    return syncing
  }
  syncing = (async () => {
    try {
      const permission = await readPermission()
      const exactAlarms = await readExact()
      const pending = await LocalNotifications.getPending()
      if (pending.notifications.length) await LocalNotifications.cancel({ notifications: pending.notifications.map((n) => ({ id: n.id })) })
      if (permission !== 'granted') {
        setStatus({ permission, exactAlarms, scheduled: 0, deferred: 0, coveredUntil: undefined, lastSync: new Date().toISOString(), error: undefined })
        return
      }
      const plan = currentPlan()
      if (plan.notifications.length) await LocalNotifications.schedule({ notifications: plan.notifications.map(toSchema) })
      setStatus({
        permission,
        exactAlarms,
        scheduled: plan.notifications.filter((n) => n.kind === 'dose').length,
        deferred: plan.deferred,
        coveredUntil: plan.coveredUntil?.toISOString(),
        lastSync: new Date().toISOString(),
        error: undefined,
      })
    } catch (e) {
      setStatus({ error: e instanceof Error ? e.message : String(e) })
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
