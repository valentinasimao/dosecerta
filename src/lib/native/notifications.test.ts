import { beforeEach, describe, expect, it, vi } from 'vitest'

/** Simulated phone notification centre. */
type N = { id: number; title?: string; body?: string; extra?: unknown }
/** Simulated centre. Like both real plugins, getPending returns id, title, body and extra.
 *  failAfter: schedule() stores only that many notifications, then throws (partial failure, HIGH-01).
 *  dropOnSchedule: ids silently not stored (the OS refused them without an error). */
const centre = { pending: [] as N[], cancelBroken: false, perm: 'granted', scheduled: [] as unknown[], scheduleCalls: 0, cancelled: [] as number[], failAfter: -1, dropOnSchedule: new Set<number>(), throwOnGetPending: false }
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true, getPlatform: () => 'ios' } }))
vi.mock('@capacitor/app', () => ({ App: { addListener: vi.fn() } }))
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: {
    checkPermissions: async () => ({ display: centre.perm }),
    checkExactNotificationSetting: async () => ({ exact_alarm: 'granted' }),
    getPending: async () => {
      if (centre.throwOnGetPending) throw new Error('centro de notificações indisponível')
      return { notifications: centre.pending.map((n) => ({ ...n })) }
    },
    cancel: async ({ notifications }: { notifications: { id: number }[] }) => {
      if (centre.cancelBroken) return // silently does nothing (worst case)
      const ids = new Set(notifications.map((n) => n.id))
      centre.cancelled.push(...ids)
      centre.pending = centre.pending.filter((n) => !ids.has(n.id))
    },
    schedule: async ({ notifications }: { notifications: N[] }) => {
      centre.scheduleCalls++
      for (const [i, n] of notifications.entries()) {
        if (centre.failAfter >= 0 && i >= centre.failAfter) throw new Error('limite do sistema')
        centre.scheduled.push(n)
        if (centre.dropOnSchedule.has(n.id)) continue
        centre.pending = centre.pending.filter((p) => p.id !== n.id)
        centre.pending.push({ id: n.id, title: n.title, body: n.body, extra: n.extra })
      }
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
    centre.scheduleCalls = 0
    centre.cancelled = []
    centre.failAfter = -1
    centre.dropOnSchedule = new Set()
    centre.throwOnGetPending = false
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

describe('HIGH-01 incremental, verified notification sync', () => {
  beforeEach(() => {
    centre.pending = []
    centre.cancelBroken = false
    centre.perm = 'granted'
    centre.scheduled = []
    centre.scheduleCalls = 0
    centre.cancelled = []
    centre.failAfter = -1
    centre.dropOnSchedule = new Set()
    centre.throwOnGetPending = false
    vi.unstubAllGlobals()
  })
  const doses = (n: typeof import('./notifications')) =>
    n.currentPlan().notifications.filter((x) => x.kind === 'dose').sort((a, b) => a.at.getTime() - b.at.getTime())
  const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

  it('HIGH-01a: a second sync with nothing changed cancels nothing and schedules nothing', async () => {
    const { n } = await app()
    await n.syncNativeReminders()
    const calls = centre.scheduleCalls
    centre.cancelled = []
    await n.syncNativeReminders()
    expect(centre.cancelled).toEqual([])
    expect(centre.scheduleCalls).toBe(calls)
    expect(n.getNativeStatus()).toMatchObject({ missing: 0, staleRisk: false })
  })

  it('HIGH-01b: confirming one dose cancels only that reminder and leaves all others untouched', async () => {
    const { n, store } = await app()
    await n.syncNativeReminders()
    const first = doses(n)[0]
    const others = centre.pending.filter((p) => p.id !== first.id).map((p) => p.id)
    centre.cancelled = []
    store.logDose('m1', day(first.at), first.time!, 'taken')
    await n.syncNativeReminders()
    expect(centre.cancelled).toEqual([first.id])
    for (const id of others) expect(centre.pending.map((p) => p.id)).toContain(id)
  })

  it('HIGH-01c: a pending reminder with the same id but old content is replaced', async () => {
    const { n } = await app()
    const first = doses(n)[0]
    centre.pending = [{ id: first.id, title: 'antigo', body: 'antigo', extra: { sig: 'old' } }]
    await n.syncNativeReminders()
    const p = centre.pending.find((x) => x.id === first.id)!
    expect((p.extra as { sig: string }).sig).toBe(n.signature(first))
    expect(n.getNativeStatus()).toMatchObject({ missing: 0, staleRisk: false })
  })

  it('HIGH-01d: partial scheduling failure — status counts only what is really pending and coverage stops at the first gap', async () => {
    const { n } = await app()
    const all = doses(n)
    centre.failAfter = 10
    await n.syncNativeReminders()
    const st = n.getNativeStatus()
    expect(st.scheduled).toBe(10)
    expect(st.missing).toBe(all.length - 10)
    expect(st.coveredUntil).toBe(all[9].at.toISOString())
    expect(st.firstGap).toBe(all[10].at.toISOString())
    expect(st.error).toMatch(/não foram programados/)
    const notice = n.reminderNotice(st, true)!
    expect(notice.level).toBe('erro')
    expect(notice.text).toMatch(/A partir de .* pode não aparecer aviso/)
  })

  it('HIGH-01e: the next successful sync schedules only the missing ones and clears the gap', async () => {
    const { n } = await app()
    centre.failAfter = 10
    await n.syncNativeReminders()
    centre.failAfter = -1
    const before = centre.scheduled.length
    await n.syncNativeReminders()
    expect(centre.scheduled.length - before).toBe(n.currentPlan().notifications.length - 10) // missing doses + the continuity notice
    expect(n.getNativeStatus()).toMatchObject({ missing: 0, firstGap: undefined, error: undefined })
  })

  it('HIGH-01f: a reminder silently refused by the system (no error) is detected by read-back', async () => {
    const { n } = await app()
    const all = doses(n)
    centre.dropOnSchedule = new Set([all[3].id])
    await n.syncNativeReminders()
    const st = n.getNativeStatus()
    expect(st.missing).toBe(1)
    expect(st.coveredUntil).toBe(all[2].at.toISOString())
    expect(st.firstGap).toBe(all[3].at.toISOString())
  })

  it('HIGH-01g: an earlier coverage is never kept after a failed sync', async () => {
    const { n } = await app()
    await n.syncNativeReminders()
    expect(n.getNativeStatus().coveredUntil).toBeTruthy()
    centre.throwOnGetPending = true
    await n.syncNativeReminders()
    const st = n.getNativeStatus()
    expect(st.coveredUntil).toBeUndefined()
    expect(st.scheduled).toBe(0)
    expect(st.staleRisk).toBe(true)
    expect(n.reminderNotice(st, true)?.level).toBe('erro')
  })

  it('HIGH-01h: displayed coverage equals the actually pending notifications (verifyAgainstPending)', async () => {
    const { n } = await app()
    const plan = n.currentPlan().notifications
    const pend = plan.map(n.toSchema).map((s) => ({ id: s.id, title: s.title, body: s.body, extra: s.extra }))
    const full = n.verifyAgainstPending(plan, pend)
    expect(full).toMatchObject({ missing: 0, unexpected: 0 })
    const ds = plan.filter((x) => x.kind === 'dose').sort((a, b) => a.at.getTime() - b.at.getTime())
    const withoutFirst = n.verifyAgainstPending(plan, pend.filter((p) => p.id !== ds[0].id))
    expect(withoutFirst.coveredUntil).toBeUndefined()
    expect(withoutFirst.firstGap).toBe(ds[0].at.toISOString())
    // Fallback when a platform returns no extra: title + body
    const noExtra = n.verifyAgainstPending(plan, pend.map(({ extra: _e, ...r }) => r))
    expect(noExtra.missing).toBe(0)
  })
})
