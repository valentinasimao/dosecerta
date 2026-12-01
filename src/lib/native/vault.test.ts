import { beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import type { KeyStore } from './vault'

/** A simulated phone: localStorage, IndexedDB and Keychain survive "app restarts" (module reloads). */
function phone() {
  const ls = new Map<string, string>()
  const idb = new IDBFactory()
  const keychain = new Map<string, string>()
  let failSet = false
  const ks: KeyStore = {
    get: async (k) => keychain.get(k) ?? null,
    set: async (k, v) => {
      if (failSet) throw new Error('Keychain indisponível')
      keychain.set(k, v)
    },
    remove: async (k) => void keychain.delete(k),
  }
  return { ls, idb, keychain, ks, failKeySet: (v: boolean) => (failSet = v) }
}
type Phone = ReturnType<typeof phone>

/** Starts the app on the phone: vault boot (if wanted) → storage reconciliation. */
async function start(p: Phone, { vault = true } = {}) {
  vi.stubGlobal('localStorage', {
    get length() {
      return p.ls.size
    },
    key: (i: number) => [...p.ls.keys()][i] ?? null,
    getItem: (k: string) => (p.ls.has(k) ? p.ls.get(k)! : null),
    setItem: (k: string, v: string) => void p.ls.set(k, String(v)),
    removeItem: (k: string) => void p.ls.delete(k),
  })
  vi.stubGlobal('indexedDB', p.idb)
  vi.resetModules()
  const persist = await import('../persist')
  const vaultMod = await import('./vault')
  const store = await import('../store')
  const bootState = vault ? await vaultMod.bootVault(p.ks) : 'desligado'
  await store.initPersistence()
  return { persist, vault: vaultMod, store, bootState }
}

const data = JSON.stringify({
  version: 1,
  profiles: [{ id: 'p1', name: 'Mãe', color: '#00C896' }],
  activeProfileId: 'p1',
  meds: [{ id: 'm1', profileId: 'p1', name: 'Clexane 40 mg', unit: 'seringa', dosePerTake: 1, times: ['08:00'], daysOfWeek: [], stock: 6, refillDays: 7, prices: [], createdAt: '2026-11-01T10:00:00Z' }],
  logs: [],
  settings: { notify: false },
})
const settle = () => new Promise((r) => setTimeout(r, 30))

/** Everything at rest on the phone, as text (to check for plaintext health data). */
async function everythingAtRest(p: Phone, persist: typeof import('../persist')) {
  const raw = [await persist.readRaw('v1'), await persist.readRaw('v1-cofre'), ...(await persist.rawCopies())]
  return JSON.stringify([...p.ls.entries()]) + JSON.stringify(raw)
}

describe('encrypted native storage (vault)', () => {
  beforeEach(() => vi.unstubAllGlobals())

  async function migratedPhone() {
    const p = phone()
    p.ls.set('dosecerta:v1', data)
    const a = await start(p, { vault: false })
    await settle()
    expect(await a.vault.migrateToVault(p.ks, { isNative: true })).toEqual({ ok: true })
    return { p, a }
  }

  it('migrates existing data: nothing in plaintext at rest afterwards, and it reopens after a restart', async () => {
    const { p, a } = await migratedPhone()
    expect(await everythingAtRest(p, a.persist)).not.toContain('Clexane')
    expect(p.ls.get('dosecerta:cofre')).toBe('ativo')
    const b = await start(p)
    expect(b.bootState).toBe('ativo')
    expect(b.store.getState().meds[0].name).toBe('Clexane 40 mg')
  })

  it('later changes are written encrypted too (no plaintext mirror)', async () => {
    const { p } = await migratedPhone()
    const b = await start(p)
    b.store.setStock('m1', 3)
    b.store.addProfile('Pai Silva')
    await settle()
    expect(await everythingAtRest(p, b.persist)).not.toMatch(/Clexane|Pai Silva/)
    const c = await start(p) // app update / restart
    expect(c.store.getState().meds[0].stock).toBe(3)
    expect(c.store.getState().profiles.map((x) => x.name)).toEqual(['Mãe', 'Pai Silva'])
  })

  it('the key is random per phone, 256-bit, never a constant', async () => {
    const a = await migratedPhone()
    const b = await migratedPhone()
    const ka = [...a.p.keychain.values()][0]
    const kb = [...b.p.keychain.values()][0]
    expect(atob(ka).length).toBe(32)
    expect(ka).not.toBe(kb)
  })

  it('if the Keychain fails, migration stops and the plaintext data is untouched', async () => {
    const p = phone()
    p.ls.set('dosecerta:v1', data)
    const a = await start(p, { vault: false })
    await settle()
    p.failKeySet(true)
    const r = await a.vault.migrateToVault(p.ks, { isNative: true })
    expect(r).toMatchObject({ ok: false, step: 'chave' })
    expect(p.ls.get('dosecerta:v1')).toBe(data)
    expect(JSON.parse((await a.persist.readRaw('v1'))!.json).meds[0].name).toBe('Clexane 40 mg')
    expect(p.ls.has('dosecerta:cofre')).toBe(false)
  })

  it('interrupted during migration ("migrando"): next start keeps plaintext and discards the half-written copy', async () => {
    const p = phone()
    p.ls.set('dosecerta:v1', data)
    const a = await start(p, { vault: false })
    await settle()
    await a.persist.writeRaw('v1-cofre', { savedAt: '', json: 'meio-escrito' })
    p.ls.set('dosecerta:cofre', 'migrando')
    const b = await start(p)
    expect(b.bootState).toBe('desligado')
    expect(b.store.getState().meds[0].name).toBe('Clexane 40 mg')
    expect(await b.persist.readRaw('v1-cofre')).toBeNull()
  })

  it('interrupted right after success ("ativo" but plaintext left): next start removes the plaintext', async () => {
    const { p, a } = await migratedPhone()
    p.ls.set('dosecerta:v1', data) // simulate leftover
    await a.persist.writeRaw('v1', { savedAt: '', json: data })
    const b = await start(p)
    expect(b.bootState).toBe('ativo')
    expect(p.ls.has('dosecerta:v1')).toBe(false)
    expect(await b.persist.readRaw('v1')).toBeNull()
    expect(b.store.getState().meds[0].name).toBe('Clexane 40 mg')
  })

  it('key missing (new phone / reset): nothing is overwritten; restoring a backup starts a new key and keeps the old sealed data', async () => {
    const { p } = await migratedPhone()
    p.keychain.clear()
    const b = await start(p)
    expect(b.bootState).toBe('sem-chave')
    expect(b.store.getStorageIssue()?.kind).toBe('cofre')
    const sealedBefore = (await b.persist.readRaw('v1-cofre'))!.json
    b.store.setStock('m1', 99) // must not write
    await settle()
    expect((await b.persist.readRaw('v1-cofre'))!.json).toBe(sealedBefore)
    // Recovery: start over with a new key, then restore the person's DoseCerta backup
    await b.vault.startOverWithNewKey(p.ks)
    expect(await b.store.importData(data.replace('Clexane 40 mg', 'Restaurado'))).toBe(true)
    await settle()
    const kept = await b.persist.rawCopies()
    expect(kept.find((c) => c.reason === 'cofre-sem-chave')?.json).toBe(sealedBefore)
    const c = await start(p)
    expect(c.store.getState().meds[0].name).toBe('Restaurado')
  })

  it('recovery copies are sealed during migration and still readable in the app', async () => {
    const p = phone()
    p.ls.set('dosecerta:v1', data)
    const a = await start(p, { vault: false })
    await settle()
    await a.persist.saveCopy('antes-restaurar', data.replace('Clexane', 'CopiaAntiga'))
    expect(await a.vault.migrateToVault(p.ks, { isNative: true })).toEqual({ ok: true })
    expect(JSON.stringify(await a.persist.rawCopies())).not.toContain('CopiaAntiga')
    const b = await start(p)
    expect((await b.persist.listCopies())[0].json).toContain('CopiaAntiga')
  })

  it('password backups stay portable: they open without the device key', async () => {
    const { p } = await migratedPhone()
    const b = await start(p)
    const { encryptBackup, decryptBackup } = await import('../backup')
    const file = await encryptBackup(b.store.exportData(), 'senha-forte-123', 100_000)
    const other = phone() // another phone, no key
    const o = await start(other)
    expect(await o.store.importData(await decryptBackup(file, 'senha-forte-123'))).toBe(true)
    expect(o.store.getState().meds[0].name).toBe('Clexane 40 mg')
  })

  it('"apagar todos os dados" also removes the device key', async () => {
    const { p } = await migratedPhone()
    const b = await start(p)
    b.store.onDeleteAll(() => b.vault.deleteVaultKey(p.ks))
    expect(await b.store.deleteAllData()).toBe(true)
    expect(p.keychain.size).toBe(0)
    expect(p.ls.size).toBe(0)
  })

  it('refuses to run outside the native app, and is idempotent', async () => {
    const p = phone()
    p.ls.set('dosecerta:v1', data)
    const a = await start(p, { vault: false })
    expect(await a.vault.migrateToVault(p.ks, { isNative: false })).toMatchObject({ ok: false, step: 'plataforma' })
    await settle()
    expect(await a.vault.migrateToVault(p.ks, { isNative: true })).toEqual({ ok: true })
    expect(await a.vault.migrateToVault(p.ks, { isNative: true })).toEqual({ ok: true })
  })

  it('tampered encrypted data is detected, not loaded', async () => {
    const { p, a } = await migratedPhone()
    const snap = (await a.persist.readRaw('v1-cofre'))!
    const f = JSON.parse(snap.json)
    f.ct = f.ct.slice(0, -4) + (f.ct.slice(-4) === 'AAAA' ? 'BBBB' : 'AAAA')
    await a.persist.writeRaw('v1-cofre', { ...snap, json: JSON.stringify(f) })
    const b = await start(p)
    expect(b.store.getStorageIssue()?.kind).toBe('cofre')
    expect(b.store.getState().meds).toHaveLength(0)
  })

  it('first installation (no data yet): encrypted from the first record', async () => {
    const p = phone()
    const a = await start(p, { vault: false })
    expect(await a.vault.migrateToVault(p.ks, { isNative: true })).toEqual({ ok: true })
    a.store.addProfile('Avó Teste')
    await settle()
    expect(await everythingAtRest(p, a.persist)).not.toContain('Avó Teste')
    const b = await start(p)
    expect(b.bootState).toBe('ativo')
    expect(b.store.getState().profiles.map((x) => x.name)).toContain('Avó Teste')
  })

  it('refuses first-install mode if plaintext data exists only in the mirror (nothing changed)', async () => {
    const p = phone()
    const a = await start(p, { vault: false })
    p.ls.set('dosecerta:v1', data) // mirror without an IndexedDB snapshot
    expect(await a.vault.migrateToVault(p.ks, { isNative: true })).toMatchObject({ ok: false, step: 'leitura' })
    expect(p.keychain.size).toBe(0)
    expect(p.ls.get('dosecerta:v1')).toBe(data)
  })
})
