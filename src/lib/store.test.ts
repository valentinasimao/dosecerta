import { beforeEach, describe, expect, it, vi } from 'vitest'

/** Fresh store module over a fake localStorage holding `initial`. */
async function storeWith(initial: Record<string, string> = {}) {
  const mem = new Map(Object.entries(initial))
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: (k: string, v: string) => void mem.set(k, String(v)),
    removeItem: (k: string) => void mem.delete(k),
  })
  vi.resetModules()
  const store = await import('./store')
  await store.initPersistence()
  return { store, mem }
}

const v01 = {
  version: 1,
  profiles: [{ id: 'p1', name: 'Eu', color: '#00C896' }],
  activeProfileId: 'p1',
  meds: [{ id: 'm1', profileId: 'p1', name: 'Atenolol', unit: 'comprimido', dosePerTake: 1, times: ['08:00'], daysOfWeek: [], stock: 10, refillDays: 7, barcode: '7891058004460', prices: [], createdAt: '' }],
  logs: [],
  settings: { notify: false },
}

describe('local data safety', () => {
  beforeEach(() => vi.unstubAllGlobals())

  it('loads V0.1 data unchanged', async () => {
    const { store } = await storeWith({ 'dosecerta:v1': JSON.stringify(v01) })
    expect(store.getState().meds[0].name).toBe('Atenolol')
    expect(store.getStorageIssue()).toBeNull()
  })

  it('keeps an untouched copy of unreadable data and reports it', async () => {
    const { store, mem } = await storeWith({ 'dosecerta:v1': '{"version":1, broken' })
    const issue = store.getStorageIssue()
    expect(issue?.kind).toBe('corrupt')
    expect(mem.get(issue!.backupKey!)).toBe('{"version":1, broken')
    expect(store.readRecoveryCopy(issue!.backupKey!)).toBe('{"version":1, broken')
  })

  it('rejects invalid backups and changes nothing', async () => {
    const { store } = await storeWith({ 'dosecerta:v1': JSON.stringify(v01) })
    expect(await store.importData('not json')).toBe(false)
    expect(await store.importData(JSON.stringify({ version: 1, profiles: [], meds: [], logs: [] }))).toBe(false)
    const badMed = { ...v01, meds: [{ ...v01.meds[0], profileId: 'nobody' }] }
    expect(await store.importData(JSON.stringify(badMed))).toBe(false)
    expect(store.getState().meds[0].id).toBe('m1')
  })

  it('imports a V0.1 backup and keeps the replaced data recoverable', async () => {
    const { store, mem } = await storeWith()
    store.saveMed({ ...(v01.meds[0] as object), id: 'other', profileId: store.getState().profiles[0].id, name: 'Antes' } as Parameters<typeof store.saveMed>[0])
    expect(await store.importData(JSON.stringify(v01))).toBe(true)
    expect(store.getState().meds.map((m) => m.name)).toEqual(['Atenolol'])
    const saved = [...mem.keys()].find((k) => k.startsWith('dosecerta:v1:antes-importar:'))
    expect(saved && mem.get(saved)).toContain('Antes')
  })
})

describe('barcodes', () => {
  it('keeps the V0.1 single barcode and adds more without duplicates', async () => {
    const { store } = await storeWith({ 'dosecerta:v1': JSON.stringify(v01) })
    expect(store.medByBarcode('7891058004460')?.id).toBe('m1')
    store.addBarcode('m1', '7896676435610')
    store.addBarcode('m1', '789 6676 435610')
    const m = store.getState().meds[0]
    expect(m.barcodes).toEqual(['7891058004460', '7896676435610'])
    expect(store.medByBarcode('7896676435610')?.id).toBe('m1')
    store.removeBarcode('m1', '7891058004460')
    expect(store.getState().meds[0].barcode).toBe('7896676435610')
  })
})
