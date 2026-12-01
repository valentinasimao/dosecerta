import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Medication, State } from './types'

/** Regression tests for the V0.3 audit findings on stock integrity. */
async function storeWith(initial?: State) {
  const mem = new Map<string, string>()
  if (initial) mem.set('dosecerta:v1', JSON.stringify(initial))
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
    setItem: (k: string, v: string) => void mem.set(k, String(v)),
    removeItem: (k: string) => void mem.delete(k),
  })
  vi.resetModules()
  const store = await import('./store')
  await store.initPersistence() // no IndexedDB in tests → localStorage only, as in old browsers
  return store
}

const med = (over: Partial<Medication> = {}): Medication => ({
  id: 'm1',
  profileId: 'p1',
  name: 'Atenolol',
  unit: 'comprimido',
  dosePerTake: 1,
  times: ['08:00'],
  daysOfWeek: [],
  stock: 10,
  refillDays: 7,
  prices: [],
  createdAt: '2026-11-01T10:00:00Z',
  ...over,
})

const state = (m: Medication[], extra: Partial<State> = {}): State => ({
  version: 1,
  profiles: [{ id: 'p1', name: 'Eu', color: '#00C896' }],
  activeProfileId: 'p1',
  meds: m,
  logs: [],
  settings: { notify: false },
  ...extra,
})

const m1 = (s: { getState: () => State }) => s.getState().meds.find((m) => m.id === 'm1')!

describe('dose undo restores exactly what was deducted', () => {
  beforeEach(() => vi.unstubAllGlobals())

  it('audit case: take 1, change dose to 2, undo → back to 10 (not 11)', async () => {
    const store = await storeWith(state([med()]))
    store.logDose('m1', '2026-12-01', '08:00', 'taken')
    expect(m1(store).stock).toBe(9)
    store.saveMed({ ...m1(store), dosePerTake: 2 })
    store.undoDose('m1', '2026-12-01', '08:00')
    expect(m1(store).stock).toBe(10)
  })

  it('no phantom stock: dose recorded with zero stock, then undone, stays 0', async () => {
    const store = await storeWith(state([med({ stock: 0 })]))
    store.logDose('m1', '2026-12-01', '08:00', 'taken')
    expect(m1(store).stock).toBe(0)
    expect(store.getState().logs[0]).toMatchObject({ dose: 1, deducted: 0 })
    store.undoDose('m1', '2026-12-01', '08:00')
    expect(m1(store).stock).toBe(0)
  })

  it('partial stock: 0,5 left, dose 1 → deducts 0,5 and undo restores 0,5', async () => {
    const store = await storeWith(state([med({ stock: 0.5 })]))
    store.logDose('m1', '2026-12-01', '08:00', 'taken')
    expect(m1(store).stock).toBe(0)
    store.undoDose('m1', '2026-12-01', '08:00')
    expect(m1(store).stock).toBe(0.5)
  })

  it('fractional doses do not accumulate floating-point errors', async () => {
    const store = await storeWith(state([med({ unit: 'ml', dosePerTake: 0.1, stock: 0.3, times: ['08:00', '12:00', '20:00'] })]))
    store.logDose('m1', '2026-12-01', '08:00', 'taken')
    store.logDose('m1', '2026-12-01', '12:00', 'taken')
    store.logDose('m1', '2026-12-01', '20:00', 'taken')
    expect(m1(store).stock).toBe(0)
    store.undoDose('m1', '2026-12-01', '12:00')
    expect(m1(store).stock).toBe(0.1)
  })

  it('skipped doses never touch stock, including on undo', async () => {
    const store = await storeWith(state([med()]))
    store.logDose('m1', '2026-12-01', '08:00', 'skipped')
    store.saveMed({ ...m1(store), dosePerTake: 3 })
    store.undoDose('m1', '2026-12-01', '08:00')
    expect(m1(store).stock).toBe(10)
  })

  // Audit MEDIUM-02: this test previously expected 10 (current dose put back) — that was the defect.
  it('logs from before V0.4 (no deducted field): undo removes the mark but leaves stock unchanged and asks to check it', async () => {
    const store = await storeWith(
      state([med({ stock: 9 })], { logs: [{ id: 'l1', medId: 'm1', date: '2026-12-01', time: '08:00', status: 'taken', at: '2026-12-01T08:01:00Z' }] }),
    )
    expect(store.undoDose('m1', '2026-12-01', '08:00')).toBe('estoque-nao-alterado')
    expect(m1(store).stock).toBe(9)
    expect(store.getState().logs).toHaveLength(0)
    const ev = store.getState().stockEvents![0]
    expect(ev).toMatchObject({ reason: 'dose-desfeita', delta: 0, legado: true, stockBefore: 9, stockAfter: 9 })
  })

  it('V0.4+ logs still report a normal undo', async () => {
    const store = await storeWith(
      state([med({ stock: 9 })], { logs: [{ id: 'l1', medId: 'm1', date: '2026-12-01', time: '08:00', status: 'taken', at: '2026-12-01T08:01:00Z', dose: 1, deducted: 1 }] }),
    )
    expect(store.undoDose('m1', '2026-12-01', '08:00')).toBe('ok')
    expect(m1(store).stock).toBe(10)
  })
})

describe('unified stock ledger', () => {
  beforeEach(() => vi.unstubAllGlobals())

  /** Replaying the ledger from 0 must give the current stock. */
  function replay(s: State, medId: string): number {
    const evs = (s.stockEvents ?? []).filter((e) => e.medId === medId)
    return Math.round(evs.reduce((n, e) => n + e.delta, 0) * 1000) / 1000
  }

  it('every change is in the ledger and the ledger reconstructs current stock', async () => {
    const store = await storeWith(state([]))
    store.saveMed(med({ stock: 10 })) // inicial +10
    store.logDose('m1', '2026-12-01', '08:00', 'taken') // −1
    store.addPrice('m1', { store: 'Farmácia', price: 50, units: 30, bought: true }) // +30
    store.setStock('m1', 35) // −4 ajuste
    store.discardStock('m1', 5, 'vencido') // −5
    store.discardStock('m1', 1, 'perda') // −1
    store.saveMed({ ...m1(store), stock: 40 }) // +11 edicao
    store.undoDose('m1', '2026-12-01', '08:00') // +1
    const s = store.getState()
    expect(m1(store).stock).toBe(41)
    expect(replay(s, 'm1')).toBe(41)
    expect(s.stockEvents!.map((e) => e.reason).reverse()).toEqual(['inicial', 'dose', 'compra', 'ajuste', 'vencido', 'perda', 'edicao', 'dose-desfeita'])
    for (const e of s.stockEvents!) expect(e.stockAfter).toBe(Math.round((e.stockBefore! + e.delta) * 1000) / 1000)
  })

  it('dose events link to their log entry', async () => {
    const store = await storeWith(state([med()]))
    store.logDose('m1', '2026-12-01', '08:00', 'taken')
    const s = store.getState()
    expect(s.stockEvents![0]).toMatchObject({ reason: 'dose', delta: -1, doseLogId: s.logs[0].id })
  })

  it('discarding never goes below zero', async () => {
    const store = await storeWith(state([med({ stock: 2 })]))
    store.discardStock('m1', 5, 'perda')
    expect(m1(store).stock).toBe(0)
    expect(store.getState().stockEvents![0].delta).toBe(-2)
  })

  it('invalid numbers are rejected', async () => {
    const store = await storeWith(state([med()]))
    store.setStock('m1', Number.NaN)
    store.setStock('m1', Number.POSITIVE_INFINITY)
    store.setStock('m1', -3)
    store.addPrice('m1', { store: 'x', price: Number.NaN, units: 3, bought: true })
    store.addPrice('m1', { store: 'x', price: 10, units: Number.POSITIVE_INFINITY, bought: true })
    store.discardStock('m1', Number.NaN, 'perda')
    expect(m1(store).stock).toBe(10)
    expect(store.getState().stockEvents ?? []).toHaveLength(0)
  })
})

describe('archiving keeps history', () => {
  beforeEach(() => vi.unstubAllGlobals())

  it('archived treatments leave today and alerts but keep logs, purchases and ledger', async () => {
    const store = await storeWith(state([med(), med({ id: 'm2', name: 'Outro' })]))
    store.addPrice('m1', { store: 'Farmácia', price: 30, units: 10, bought: true })
    store.logDose('m1', '2026-12-01', '08:00', 'taken')
    store.archiveMed('m1')
    const s = store.getState()
    expect(store.visibleMeds(s).map((m) => m.id)).toEqual(['m2'])
    expect(store.activeMeds(s).map((m) => m.id)).toEqual(['m2'])
    expect(m1(store).prices).toHaveLength(1)
    expect(s.logs).toHaveLength(1)
    expect(s.stockEvents!.length).toBe(2)
    store.archiveMed('m1', false)
    expect(store.visibleMeds(store.getState())).toHaveLength(2)
  })
})

describe('catalogue link and identity', () => {
  beforeEach(() => vi.unstubAllGlobals())

  const linked = med({ activeIngredient: 'enoxaparina', strength: '40 mg', unit: 'seringa', catalogo: { id: '123', produto: 'Heparinox', apresentacao: '40 MG' } })

  it('changing strength, ingredient or unit drops the catalogue link', async () => {
    for (const change of [{ strength: '60 mg' }, { activeIngredient: 'heparina' }, { unit: 'ml' as const }]) {
      const store = await storeWith(state([linked]))
      store.saveMed({ ...m1(store), ...change })
      expect(m1(store).catalogo).toBeUndefined()
    }
  })

  it('editing other fields (times, stock, notes) keeps it', async () => {
    const store = await storeWith(state([linked]))
    store.saveMed({ ...m1(store), times: ['09:00'], stock: 3, notes: 'x', strength: ' 40  MG ' })
    expect(m1(store).catalogo?.id).toBe('123')
  })
})

describe('backup validation', () => {
  beforeEach(() => vi.unstubAllGlobals())

  it('rejects non-finite or impossible numbers and malformed dates/times', async () => {
    const store = await storeWith(state([med()]))
    const bad = (m: Partial<Medication>) => JSON.stringify(state([med(m)]))
    expect(await store.importData(bad({ stock: 1e309 }))).toBe(false) // Infinity after JSON → null… or huge
    expect(await store.importData(JSON.stringify({ ...state([med()]), meds: [{ ...med(), stock: null }] }))).toBe(false)
    expect(await store.importData(bad({ dosePerTake: 0 }))).toBe(false)
    expect(await store.importData(bad({ stock: -1 }))).toBe(false)
    expect(await store.importData(bad({ times: ['8h'] }))).toBe(false)
    expect(await store.importData(bad({ endDate: '31/12/2026' }))).toBe(false)
    expect(await store.importData(JSON.stringify(state([med(), med()])))).toBe(false) // duplicate ids
    expect(m1(store).stock).toBe(10)
    expect(await store.importData(JSON.stringify(state([med({ stock: 4 })])))).toBe(true)
    expect(m1(store).stock).toBe(4)
  })
})
