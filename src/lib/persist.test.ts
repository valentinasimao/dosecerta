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
    const kept = [...second.mem.keys()].find((k) => k.startsWith('dosecerta:v1:antes-recuperar:'))
    expect(kept && second.mem.get(kept)).toBe(stale)
  })
})
