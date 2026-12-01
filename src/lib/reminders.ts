import { useEffect } from 'react'
import { dateKey, forecast, scheduleFor } from './calc'
import { activeMeds, getState, profileOf } from './store'

/*
 * In-app reminders: while DoseCerta is open (or installed and kept in memory),
 * it checks every 30 s and shows a notification when a dose is due and once a
 * day for low stock. For reminders while the app is fully closed, use the
 * calendar export (lib/ics.ts) — real push needs a server (Phase 4).
 */

export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window
}

export async function requestPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (!notificationsSupported()) return 'unsupported'
  try {
    return await Notification.requestPermission()
  } catch {
    return 'denied'
  }
}

export async function notify(title: string, body: string, tag: string) {
  if (!notificationsSupported() || Notification.permission !== 'granted') return
  const opts: NotificationOptions = { body, tag, icon: 'icons/icon-192.png', badge: 'icons/icon-192.png' }
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    if (reg) return void (await reg.showNotification(title, opts))
  } catch {
    /* fall through */
  }
  try {
    new Notification(title, opts)
  } catch {
    /* some mobile browsers only allow SW notifications */
  }
}

const SENT_KEY = 'dosecerta:notified'
function sent(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(SENT_KEY) ?? '[]'))
  } catch {
    return new Set()
  }
}
function markSent(set: Set<string>) {
  try {
    const today = dateKey(new Date())
    localStorage.setItem(SENT_KEY, JSON.stringify([...set].filter((k) => k.includes(today))))
  } catch {
    /* ignore */
  }
}

function check() {
  const s = getState()
  if (!s.settings.notify) return
  const now = new Date()
  const today = dateKey(now)
  const done = sent()
  const many = s.profiles.length > 1
  // Notifications can appear on a locked screen: no medicine names unless the person opts in.
  const hide = s.settings.notifyPrivate !== false

  for (const slot of scheduleFor(activeMeds(s), s.logs, now, now)) {
    const key = `dose:${slot.med.id}:${slot.time}:${today}`
    const due = now.getTime() >= slot.when.getTime() && now.getTime() - slot.when.getTime() < 15 * 60_000
    if (due && slot.status === 'now' && !done.has(key)) {
      const who = many ? `${profileOf(s, slot.med.profileId)?.name}: ` : ''
      // Neutral wording: points to the record instead of telling the person to take a dose.
      if (hide) notify('DoseCerta', `Você tem um lembrete de tratamento (${slot.time}). Confira seu registro no DoseCerta.`, key)
      else notify(`Lembrete das ${slot.time}`, `${who}${slot.med.name}. Confira no DoseCerta se já foi registrado.`, key)
      done.add(key)
    }
  }
  if (now.getHours() >= 9) {
    for (const med of activeMeds(s)) {
      const f = forecast(med, s.logs, now)
      const key = `stock:${med.id}:${today}`
      if (f.status !== 'ok' && !done.has(key)) {
        const label = hide ? 'Um remédio' : med.name
        notify(
          f.status === 'out' ? `🔴 ${label} acabou` : `🛒 ${label} está acabando`,
          f.status === 'out' ? 'Registre a compra quando repor o estoque.' : `Dura mais ${f.daysLeft} dia(s). Hora de comprar.`,
          key,
        )
        done.add(key)
      }
    }
  }
  markSent(done)
}

export function useReminderLoop() {
  useEffect(() => {
    // In the Android/iPhone app the phone itself holds the reminders (src/lib/native/notifications.ts).
    if ((globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()) return
    check()
    const id = setInterval(check, 30_000)
    const onVisible = () => document.visibilityState === 'visible' && check()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      clearInterval(id)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])
}
