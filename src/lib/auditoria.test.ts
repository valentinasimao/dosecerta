/*
 * Regression tests for the independent audit of V0.5 (HIGH-01…03, MEDIUM-01…02).
 * Each test reproduces the reported defect; all must fail on v0.5.1-dev and pass after the fix.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import type { KeyStore } from './native/vault'

const settle = () => new Promise((r) => setTimeout(r, 40))

function phone() {
  const ls = new Map<string, string>()
  const idb = new IDBFactory()
  const keychain = new Map<string, string>()
  const ks: KeyStore = { get: async (k) => keychain.get(k) ?? null, set: async (k, v) => void keychain.set(k, v), remove: async (k) => void keychain.delete(k) }
  let lsBroken = (_k: string) => false
  return { ls, idb, keychain, ks, breakLs: (f: (k: string) => boolean) => (lsBroken = f), lsBroken: (k: string) => lsBroken(k) }
}
type Phone = ReturnType<typeof phone>

async function start(p: Phone, { vault = true, idb }: { vault?: boolean; idb?: unknown } = {}) {
  vi.stubGlobal('localStorage', {
    get length() { return p.ls.size },
    key: (i: number) => [...p.ls.keys()][i] ?? null,
    getItem: (k: string) => (p.ls.has(k) ? p.ls.get(k)! : null),
    setItem: (k: string, v: string) => { if (p.lsBroken(k)) throw new Error('QuotaExceededError'); p.ls.set(k, String(v)) },
    removeItem: (k: string) => void p.ls.delete(k),
  })
  vi.stubGlobal('indexedDB', idb ?? p.idb)
  vi.resetModules()
  const persist = await import('./persist')
  const vaultMod = await import('./native/vault')
  const store = await import('./store')
  const bootState = vault ? await vaultMod.bootVault(p.ks) : 'desligado'
  await store.initPersistence()
  return { persist, vault: vaultMod, store, bootState }
}

const med = { id: 'm1', profileId: 'p1', name: 'Clexane 40 mg', unit: 'seringa', dosePerTake: 1, times: ['08:00'], daysOfWeek: [], stock: 6, refillDays: 7, prices: [], createdAt: '2026-11-01T10:00:00Z' }
const data = (over: Record<string, unknown> = {}) => JSON.stringify({ version: 1, profiles: [{ id: 'p1', name: 'Mãe', color: '#0f0' }], activeProfileId: 'p1', meds: [med], logs: [], settings: { notify: false }, ...over })

beforeEach(() => vi.unstubAllGlobals())

describe('HIGH-02 encrypted storage write failures are reported, never treated as saved', () => {
  it('HIGH-02a: a failing encrypted write raises "save-failed"', async () => {
    const p = phone()
    p.ls.set('dosecerta:v1', data())
    const a = await start(p, { vault: false })
    await settle()
    expect(await a.vault.migrateToVault(p.ks, { isNative: true })).toEqual({ ok: true })
    // Break sealing (e.g. key unavailable / storage error) and save a change.
    a.persist.setCodec({ seal: () => Promise.reject(new Error('Keychain locked')), open: async (s) => s })
    a.store.setStock('m1', 2)
    await settle()
    expect(a.store.getStorageIssue()?.kind).toBe('save-failed')
  })

  it('HIGH-02b: the next successful encrypted write clears the warning', async () => {
    const p = phone()
    p.ls.set('dosecerta:v1', data())
    const a = await start(p, { vault: false })
    await settle()
    await a.vault.migrateToVault(p.ks, { isNative: true })
    const good = { seal: async (s: string) => s, open: async (s: string) => s }
    a.persist.setCodec({ seal: () => Promise.reject(new Error('x')), open: good.open })
    a.store.setStock('m1', 2)
    await settle()
    a.persist.setCodec(good)
    a.store.setStock('m1', 3)
    await settle()
    expect(a.store.getStorageIssue()).toBeNull()
  })
})

describe('HIGH-02 (continued)', () => {
  it('HIGH-02c: encrypted storage with IndexedDB unusable at start: changes raise "save-failed" (nothing persisted)', async () => {
    const p = phone()
    p.ls.set('dosecerta:v1', data())
    const a = await start(p, { vault: false })
    await settle()
    await a.vault.migrateToVault(p.ks, { isNative: true })
    const broken = { open: () => { throw new Error('IndexedDB indisponível') } }
    const b = await start(p, { idb: broken })
    expect(b.bootState).toBe('ativo')
    b.store.setStock('m1', 2)
    await settle()
    expect(b.store.getStorageIssue()?.kind).toBe('save-failed')
  })

  it('HIGH-02d: without encryption, a failed IndexedDB write with a good localStorage copy is NOT reported (one real copy exists)', async () => {
    const p = phone()
    p.ls.set('dosecerta:v1', data())
    const a = await start(p, { vault: false })
    await settle()
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function () { throw new Error('disk full') }
    try {
      a.store.setStock('m1', 2)
      await settle()
    } finally {
      IDBObjectStore.prototype.put = put
    }
    expect(a.store.getStorageIssue()).toBeNull()
    expect(JSON.parse(p.ls.get('dosecerta:v1')!).meds[0].stock).toBe(2)
  })
})

describe('HIGH-03 migration marker failures never compromise recovery', () => {
  it('HIGH-03a: if the "ativo" marker cannot be written to localStorage, data still opens after restart', async () => {
    const p = phone()
    p.ls.set('dosecerta:v1', data())
    const a = await start(p, { vault: false })
    await settle()
    p.breakLs((k) => k === 'dosecerta:cofre')
    const r = await a.vault.migrateToVault(p.ks, { isNative: true })
    p.breakLs(() => false)
    const b = await start(p)
    // Either migration refused (plaintext kept) or it completed and is detected without the marker.
    expect(b.store.getState().meds[0]?.name).toBe('Clexane 40 mg')
    expect(r.ok ? b.bootState : 'desligado').toBe(r.ok ? 'ativo' : 'desligado')
  })

  it('HIGH-03b: sealed data with no plaintext and no marker is still detected as encrypted (no silent empty start)', async () => {
    const p = phone()
    p.ls.set('dosecerta:v1', data())
    const a = await start(p, { vault: false })
    await settle()
    expect(await a.vault.migrateToVault(p.ks, { isNative: true })).toEqual({ ok: true })
    p.ls.delete('dosecerta:cofre') // marker lost (cleared storage, failed write…)
    const b = await start(p)
    expect(b.bootState).toBe('ativo')
    expect(b.store.getState().meds[0]?.name).toBe('Clexane 40 mg')
  })
})

describe('HIGH-03 (continued)', () => {
  it('HIGH-03c: if NEITHER marker copy can be written, migration is refused and plaintext is kept and still opens', async () => {
    const p = phone()
    p.ls.set('dosecerta:v1', data())
    const a = await start(p, { vault: false })
    await settle()
    p.breakLs((k) => k === 'dosecerta:cofre')
    const put = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, v: unknown, k?: IDBValidKey) {
      if (k === 'cofre-meta') throw new Error('disk full')
      return put.call(this, v, k)
    } as typeof put
    let r
    try {
      r = await a.vault.migrateToVault(p.ks, { isNative: true })
    } finally {
      IDBObjectStore.prototype.put = put
      p.breakLs(() => false)
    }
    expect(r.ok).toBe(false)
    expect(a.persist.codecActive()).toBe(false)
    expect(await a.persist.readRaw('v1')).not.toBeNull()
    expect(await a.persist.readRaw('v1-cofre')).toBeNull()
    expect(p.ls.get('dosecerta:v1')).toContain('Clexane')
    const b = await start(p)
    expect(b.bootState).toBe('desligado')
    expect(b.store.getState().meds[0].name).toBe('Clexane 40 mg')
  })

  it('HIGH-03d: no marker, sealed copy newer than leftover plaintext → the sealed (newer) data is used', async () => {
    const p = phone()
    p.ls.set('dosecerta:v1', data())
    const a = await start(p, { vault: false })
    await settle()
    const leftover = (await a.persist.readRaw('v1'))! // plaintext as it was at migration time
    await a.vault.migrateToVault(p.ks, { isNative: true })
    a.store.setStock('m1', 1) // a newer change, sealed only
    await settle()
    // Simulate: marker lost and stale plaintext still present (cleanup never ran).
    p.ls.delete('dosecerta:cofre')
    await a.persist.deleteRaw('cofre-meta')
    await a.persist.writeRaw('v1', leftover)
    expect((await a.persist.readRaw('v1-cofre'))!.rev!).toBeGreaterThan(leftover.rev ?? 0)
    const b = await start(p)
    expect(b.bootState).toBe('ativo')
    expect(b.store.getState().meds[0].stock).toBe(1)
    expect(await b.persist.readRaw('v1')).toBeNull() // stale plaintext cleaned up after detection
  })

  it('HIGH-03e: no marker, migration interrupted (same revision) → plaintext is used and the sealed copy is KEPT as a recovery copy', async () => {
    const p = phone()
    p.ls.set('dosecerta:v1', data())
    const a = await start(p, { vault: false })
    await settle()
    const plain = (await a.persist.readRaw('v1'))!
    await a.persist.writeRaw('v1-cofre', { ...plain, json: '{"v":1,"iv":"AAAA","ct":"AAAA"}' })
    const b = await start(p)
    expect(b.bootState).toBe('desligado')
    expect(b.store.getState().meds[0].name).toBe('Clexane 40 mg')
    expect(await b.persist.readRaw('v1-cofre')).toBeNull()
    const copies = await b.persist.rawCopies()
    expect(copies.some((c) => c.reason === 'cofre-sem-marcador' && c.selado)).toBe(true)
  })
})

describe('MEDIUM-01 large byte arrays (base64)', () => {
  it('MEDIUM-01a: a password backup of ~3 MB of data works', async () => {
    const { encryptBackup, decryptBackup } = await import('./backup')
    const big = JSON.stringify({ x: 'a'.repeat(3_000_000) })
    const file = await encryptBackup(big, 'senha-forte-123', 100_000)
    expect(await decryptBackup(file, 'senha-forte-123')).toBe(big)
  })

  it('MEDIUM-01b: the encrypted storage codec handles ~3 MB', async () => {
    const { makeCodec, importKey } = await import('./native/vault')
    const codec = makeCodec(await importKey(crypto.getRandomValues(new Uint8Array(32))))
    const big = 'b'.repeat(3_000_000)
    expect(await codec.open(await codec.seal(big))).toBe(big)
  })
})

describe('MEDIUM-01 (continued)', () => {
  it('MEDIUM-01c: chunked base64 round-trips 5 MB covering every byte value and matches the reference encoder', async () => {
    const { bytesToB64, b64ToBytes } = await import('./b64')
    const u = new Uint8Array(5 * 1024 * 1024 + 7)
    for (let i = 0; i < u.length; i++) u[i] = (i * 31 + (i >> 8)) & 0xff
    const s = bytesToB64(u)
    expect(s).toBe(Buffer.from(u).toString('base64'))
    expect(b64ToBytes(s)).toEqual(u)
    expect(bytesToB64(new Uint8Array(0))).toBe('')
  })
})

describe('MEDIUM-02 legacy dose records (no recorded deduction)', () => {
  it('MEDIUM-02a: undoing a legacy dose recorded when stock was 0 does not create phantom stock', async () => {
    const p = phone()
    p.ls.set('dosecerta:v1', data({ meds: [{ ...med, stock: 0 }], logs: [{ id: 'l1', medId: 'm1', date: '2026-11-30', time: '08:00', status: 'taken', at: '2026-11-30T08:01:00Z' }] }))
    const a = await start(p, { vault: false })
    a.store.undoDose('m1', '2026-11-30', '08:00')
    expect(a.store.getState().meds[0].stock).toBe(0)
  })

  it('MEDIUM-02b: undoing a legacy dose after the prescription changed does not restore the new dose amount', async () => {
    const p = phone()
    p.ls.set('dosecerta:v1', data({ meds: [{ ...med, dosePerTake: 2, stock: 9 }], logs: [{ id: 'l1', medId: 'm1', date: '2026-11-30', time: '08:00', status: 'taken', at: '2026-11-30T08:01:00Z' }] }))
    const a = await start(p, { vault: false })
    a.store.undoDose('m1', '2026-11-30', '08:00')
    expect(a.store.getState().meds[0].stock).not.toBe(11)
  })
})
