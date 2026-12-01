import { beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'

/* Each test: fresh in-memory IndexedDB + fake localStorage + fresh store module. */
async function boot(ls: Record<string, string> = {}, idb?: IDBFactory) {
  const mem = new Map(Object.entries(ls))
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: (k: string, v: string) => void mem.set(k, String(v)),
    removeItem: (k: string) => void mem.delete(k),
  })
  const factory = idb ?? new IDBFactory()
  vi.stubGlobal('indexedDB', factory)
  vi.resetModules()
  const store = await import('./store')
  const persist = await import('./persist')
  return { store, persist, mem, factory }
}

const v02 = JSON.stringify({
  version: 1,
  profiles: [{ id: 'p1', name: 'Eu', color: '#00C896' }],
  activeProfileId: 'p1',
  meds: [{ id: 'm1', profileId: 'p1', name: 'Losartana', unit: 'comprimido', dosePerTake: 1, times: ['08:00'], daysOfWeek: [], stock: 20, refillDays: 7, prices: [], createdAt: '' }],
  logs: [],
  settings: { notify: false },
})

describe('IndexedDB persistence', () => {
  beforeEach(() => vi.unstubAllGlobals())

  it('migrates existing localStorage data into IndexedDB without deleting it', async () => {
    const { store, persist, mem } = await boot({ 'dosecerta:v1': v02 })
    expect(await store.initPersistence()).toBe('migrated')
    const snap = await persist.readSnapshot()
    expect(JSON.parse(snap!.json).meds[0].name).toBe('Losartana')
    expect(mem.get('dosecerta:v1')).toBe(v02)
  })

  it('every change is written to both stores', async () => {
    const { store, persist, mem } = await boot({ 'dosecerta:v1': v02 })
    await store.initPersistence()
    store.setStock('m1', 5)
    await new Promise((r) => setTimeout(r, 20))
    expect(JSON.parse((await persist.readSnapshot())!.json).meds[0].stock).toBe(5)
    expect(JSON.parse(mem.get('dosecerta:v1')!).meds[0].stock).toBe(5)
    expect(store.getState().stockEvents?.[0]).toMatchObject({ medId: 'm1', delta: -15, reason: 'ajuste', stockAfter: 5 })
  })

  it('recovers from IndexedDB when localStorage was cleared', async () => {
    const first = await boot({ 'dosecerta:v1': v02 })
    await first.store.initPersistence()
    const second = await boot({}, first.factory) // same IndexedDB, empty localStorage
    expect(second.store.getState().meds).toHaveLength(0)
    expect(await second.store.initPersistence()).toBe('recovered')
    expect(second.store.getState().meds[0].name).toBe('Losartana')
  })

  it('recovers from IndexedDB when localStorage is corrupt, keeping the damaged copy', async () => {
    const first = await boot({ 'dosecerta:v1': v02 })
    await first.store.initPersistence()
    const second = await boot({ 'dosecerta:v1': '{oops' }, first.factory)
    expect(second.store.getStorageIssue()?.kind).toBe('corrupt')
    const backupKey = second.store.getStorageIssue()!.backupKey!
    expect(await second.store.initPersistence()).toBe('recovered')
    expect(second.store.getState().meds[0].name).toBe('Losartana')
    expect(second.store.getStorageIssue()).toBeNull()
    expect(second.mem.get(backupKey)).toBe('{oops')
  })

  it('keeps working with localStorage only when IndexedDB is missing', async () => {
    const { store } = await boot({ 'dosecerta:v1': v02 })
    vi.stubGlobal('indexedDB', undefined)
    expect(await store.initPersistence()).toBe('unavailable')
    store.setStock('m1', 3)
    expect(store.getState().meds[0].stock).toBe(3)
  })

  it('prefers localStorage data written by an older version (no timestamp) over an older IndexedDB copy', async () => {
    const first = await boot({}) // first visit: empty state saved only to IndexedDB
    await first.store.initPersistence()
    const second = await boot({ 'dosecerta:v1': v02 }, first.factory)
    expect(await second.store.initPersistence()).toBe('migrated')
    expect(second.store.getState().meds[0].name).toBe('Losartana')
    expect(JSON.parse((await second.persist.readSnapshot())!.json).meds).toHaveLength(1)
  })

  it('when IndexedDB is newer, the differing localStorage copy is kept under a recovery key', async () => {
    const first = await boot({ 'dosecerta:v1': v02 })
    await first.store.initPersistence()
    first.store.setStock('m1', 2)
    await new Promise((r) => setTimeout(r, 20))
    const stale = JSON.stringify({ ...JSON.parse(v02), note: 'stale' })
    const second = await boot({ 'dosecerta:v1': stale, 'dosecerta:v1:salvo-em': '2000-01-01T00:00:00.000Z' }, first.factory)
    expect(await second.store.initPersistence()).toBe('recovered')
    expect(second.store.getState().meds[0].stock).toBe(2)
    expect(second.store.getStorageIssue()?.kind).toBe('conflict')
    const copies = await second.persist.listCopies()
    expect(copies.map((c) => [c.reason, c.json])).toEqual([['localstorage-conflito', stale]])
  })

  it('changes made before reconciliation finishes are queued, not lost or applied to the wrong copy', async () => {
    const first = await boot({ 'dosecerta:v1': v02 })
    await first.store.initPersistence()
    first.store.setStock('m1', 7)
    await new Promise((r) => setTimeout(r, 20))
    // Second start: localStorage cleared; the app must not act on the empty state before recovering.
    const second = await boot({}, first.factory)
    expect(second.store.isReady()).toBe(false)
    second.store.addProfile('Mãe') // queued
    expect(second.store.getState().profiles).toHaveLength(1)
    await second.store.initPersistence()
    const st = second.store.getState()
    expect(st.meds[0].stock).toBe(7) // recovered data…
    expect(st.profiles.map((p) => p.name)).toEqual(['Eu', 'Mãe']) // …with the queued change applied on top
  })

  it('an unreadable IndexedDB snapshot is kept as a recovery copy before being replaced', async () => {
    const factory = new IDBFactory()
    const pre = await boot({}, factory)
    await pre.persist.writeSnapshot({ savedAt: '2026-01-01T00:00:00.000Z', json: '{broken', rev: 3 })
    const b = await boot({ 'dosecerta:v1': v02 }, factory)
    expect(await b.store.initPersistence()).toBe('migrated')
    expect((await b.persist.listCopies()).map((c) => [c.reason, c.json])).toEqual([['indexeddb-ilegivel', '{broken']])
    expect(JSON.parse((await b.persist.readSnapshot())!.json).meds[0].name).toBe('Losartana')
  })

  it('localStorage newer by revision: it wins and the older IndexedDB copy is kept', async () => {
    const factory = new IDBFactory()
    const pre = await boot({}, factory)
    const older = JSON.stringify({ ...JSON.parse(v02), meds: [{ ...JSON.parse(v02).meds[0], stock: 99 }] })
    await pre.persist.writeSnapshot({ savedAt: '2099-01-01T00:00:00.000Z', json: older, rev: 4 }) // later clock, lower revision
    const b = await boot({ 'dosecerta:v1': v02, 'dosecerta:v1:rev': '9', 'dosecerta:v1:salvo-em': '2026-01-01T00:00:00.000Z' }, factory)
    expect(await b.store.initPersistence()).toBe('migrated')
    expect(b.store.getState().meds[0].stock).toBe(20)
    expect((await b.persist.listCopies()).map((c) => [c.reason, JSON.parse(c.json).meds[0].stock])).toEqual([['indexeddb-conflito', 99]])
    expect(b.store.getStorageIssue()?.kind).toBe('conflict')
  })

  it('if the other copy cannot be preserved, nothing is overwritten', async () => {
    const factory = new IDBFactory()
    const pre = await boot({}, factory)
    const other = JSON.stringify({ ...JSON.parse(v02), meds: [{ ...JSON.parse(v02).meds[0], stock: 99 }] })
    await pre.persist.writeSnapshot({ savedAt: '2026-01-01T00:00:00.000Z', json: other, rev: 1 })
    const b = await boot({ 'dosecerta:v1': v02, 'dosecerta:v1:rev': '5' }, factory)
    // Simulate storage full: reading the snapshot works, every later IndexedDB open fails.
    const origOpen = factory.open.bind(factory)
    let calls = 0
    factory.open = ((...a: Parameters<IDBFactory['open']>) => {
      calls++
      if (calls > 1) throw new Error('quota')
      return origOpen(...a)
    }) as IDBFactory['open']
    expect(await b.store.initPersistence()).toBe('in-sync')
    factory.open = origOpen
    expect(JSON.parse((await b.persist.readSnapshot())!.json).meds[0].stock).toBe(99) // untouched
  })

  it('failed saves to both stores are reported, not silent', async () => {
    const { store, mem } = await boot({ 'dosecerta:v1': v02 })
    vi.stubGlobal('indexedDB', undefined)
    await store.initPersistence()
    vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: () => { throw new Error('QuotaExceeded') }, removeItem: () => {} })
    store.setStock('m1', 1)
    expect(store.getStorageIssue()?.kind).toBe('save-failed')
    expect(store.getState().meds[0].stock).toBe(1) // still usable in memory; banner asks to export a backup
  })

  it('two tabs: a change in this tab is applied on top of what the other tab saved', async () => {
    const { store, mem } = await boot({ 'dosecerta:v1': v02 })
    vi.stubGlobal('indexedDB', undefined)
    await store.initPersistence()
    store.setStock('m1', 15) // rev 1
    // Other tab adds a medication and saves rev 2 (no storage event delivered yet)
    const other = JSON.parse(mem.get('dosecerta:v1')!)
    other.meds.push({ ...other.meds[0], id: 'm2', name: 'Outro' })
    mem.set('dosecerta:v1', JSON.stringify(other))
    mem.set('dosecerta:v1:rev', String(Number(mem.get('dosecerta:v1:rev')) + 1))
    store.setStock('m1', 12)
    const s = store.getState()
    expect(s.meds.map((m) => m.id)).toEqual(['m1', 'm2'])
    expect(s.meds[0].stock).toBe(12)
  })
})
