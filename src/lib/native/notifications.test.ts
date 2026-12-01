import { beforeEach, describe, expect, it, vi } from 'vitest'

/** Simulated phone notification centre. */
const centre = { pending: [] as { id: number }[], cancelBroken: false, perm: 'granted', scheduled: [] as unknown[] }
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' } }))
vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn() } }))
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: async () => ({ display: centre.perm }),
    checkExactNotificationSetting: async () => ({ exact_alarm: 'granted' }),
    getPending: async () => ({ notifications: [...centre.pending] }),
    cancel: async ({ notifications }: { notifications: { id: number }[] }) => {
      if (centre.cancelBroken) return // silently does nothing (worst case)
      const ids = new Set(notifications.map((n) => n.id))
      centre.pending = centre.pending.filter((n) => !ids.has(n.id))
    },
    schedule: async ({ notifications }: { notifications: { id: number }[] }) => {
      centre.scheduled.push(...notifications)
      centre.pending.push(...notifications.map((n) => ({ id: n.id })))
    },
    addListener: vi.fn(),
    createChannel: vi.fn(),
  },
}))

async function app() {
  const mem = new Map<string, string>()
  mem.set('dosecerta:v1', JSON.stringify({
    version: 1, profiles: [{ id: 'p1', name: 'Eu', color: '#000' }], activeProfileId: 'p1',
    meds: [{ id: 'm1', profileId: 'p1', name: 'Losartana', unit: 'comprimido', dosePerTake: 1, times: ['08:00', '20:00'], daysOfWeek: [], stock: 30, refillDays: 7, prices: [], createdAt: '2026-11-01T00:00:00Z' }],
    logs: [], settings: { notify: false },
  }))
  vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) })
  vi.resetModules()
  const store = await import('../store')
  await store.initPersistence()
  const n = await import('./notifications')
  return { store, n }
}

describe('native reminder sync', () => {
  beforeEach(() => {
    centre.pending = []
    centre.cancelBroken = false
    centre.perm = 'granted'
    centre.scheduled = []
    vi.unstubAllGlobals()
  })

  it('schedules the plan and reports how far ahead it covers', async () => {
    const { n } = await app()
    await n.syncNativeReminders()
    const st = n.getNativeStatus()
    expect(st.scheduled).toBeGreaterThan(0)
    expect(st.coveredUntil).toBeTruthy()
    expect(st.staleRisk).toBe(false)
  })

  it('confirming a dose and syncing again leaves no notification for it', async () => {
    const { n, store } = await app()
    await n.syncNativeReminders()
    const before = centre.pending.length
    const next = n.currentPlan().notifications.find((x) => x.kind === 'dose')!
    const date = `${next.at.getFullYear()}-${String(next.at.getMonth() + 1).padStart(2, '0')}-${String(next.at.getDate()).padStart(2, '0')}`
    store.logDose('m1', date, next.time!, 'taken')
    await n.syncNativeReminders()
    expect(centre.pending.map((p) => p.id)).not.toContain(next.id)
    expect(centre.pending.length).toBeLessThanOrEqual(before)
  })

  it('if old notifications cannot be removed, nothing more is added and the person is warned', async () => {
    const { n } = await app()
    centre.pending = [{ id: 111 }, { id: 222 }]
    centre.cancelBroken = true
    await n.syncNativeReminders()
    expect(centre.scheduled).toHaveLength(0)
    const st = n.getNativeStatus()
    expect(st.staleRisk).toBe(true)
    expect(n.reminderNotice(st, true)?.text).toMatch(/confira seu registro antes de tomar/)
  })

  it('permission denied: nothing scheduled, old ones removed, clear warning', async () => {
    const { n } = await app()
    centre.pending = [{ id: 5 }]
    centre.perm = 'denied'
    await n.syncNativeReminders()
    expect(centre.pending).toHaveLength(0)
    expect(n.reminderNotice(n.getNativeStatus(), true)?.level).toBe('erro')
  })
})

describe('home-screen reminder notice', () => {
  it('shows the end of the window, and warns when it is less than 3 days away', async () => {
    const { reminderNotice } = await import('./notifications')
    const now = new Date(2026, 11, 1, 12)
    const base = { permission: 'granted' as const, exactAlarms: 'granted' as const, scheduled: 10, deferred: 0 }
    expect(reminderNotice({ ...base, coveredUntil: new Date(2026, 11, 14).toISOString() }, true, now)).toMatchObject({ level: 'info' })
    expect(reminderNotice({ ...base, coveredUntil: new Date(2026, 11, 3).toISOString() }, true, now)).toMatchObject({ level: 'aviso' })
    expect(reminderNotice({ ...base, coveredUntil: new Date(2026, 11, 3).toISOString() }, true, now)?.text).toMatch(/só até/)
    expect(reminderNotice({ ...base, coveredUntil: new Date(2026, 11, 14).toISOString() }, false, now)).toBeNull()
  })
})
