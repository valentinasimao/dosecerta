import { beforeEach, describe, expect, it, vi } from 'vitest'
import { IDBFactory } from 'fake-indexeddb'
import { BackupError, decryptBackup, encryptBackup, isEncryptedBackup } from './backup'
import { bytesToB64 } from './b64'

const ITER = 100_000 // lowest accepted; the app uses 600 000

const data = JSON.stringify({
  version: 1,
  profiles: [{ id: 'p1', name: 'Mãe', color: '#00C896' }],
  activeProfileId: 'p1',
  meds: [{ id: 'm1', profileId: 'p1', name: 'Clexane 40 mg', unit: 'seringa', dosePerTake: 1, times: ['08:00'], daysOfWeek: [], stock: 6, refillDays: 7, prices: [], createdAt: '' }],
  logs: [],
  settings: { notify: false },
})

describe('encrypted backups', () => {
  it('round-trips with the right password', async () => {
    const file = await encryptBackup(data, 'senha-forte-123', ITER)
    expect(isEncryptedBackup(file)).toBe(true)
    expect(await decryptBackup(file, 'senha-forte-123')).toBe(data)
  })

  it('the file reveals no health data', async () => {
    const file = await encryptBackup(data, 'senha-forte-123', ITER)
    for (const secret of ['Clexane', 'Mãe', 'seringa', '08:00']) expect(file).not.toContain(secret)
    expect(Object.keys(JSON.parse(file)).sort()).toEqual(['cifra', 'criadoEm', 'dados', 'formato', 'iv', 'kdf', 'versao'])
  })

  it('a wrong password fails cleanly', async () => {
    const file = await encryptBackup(data, 'senha-forte-123', ITER)
    await expect(decryptBackup(file, 'senha-errada-123')).rejects.toMatchObject({ code: 'senha' })
  })

  it('a modified file fails (authenticated encryption)', async () => {
    const f = JSON.parse(await encryptBackup(data, 'senha-forte-123', ITER))
    const bytes = Uint8Array.from(atob(f.dados), (c) => c.charCodeAt(0))
    bytes[5] ^= 1
    f.dados = bytesToB64(bytes)
    await expect(decryptBackup(JSON.stringify(f), 'senha-forte-123')).rejects.toMatchObject({ code: 'senha' })
  })

  it('every encryption uses a fresh salt and IV', async () => {
    const a = JSON.parse(await encryptBackup(data, 'senha-forte-123', ITER))
    const b = JSON.parse(await encryptBackup(data, 'senha-forte-123', ITER))
    expect(a.kdf.sal).not.toBe(b.kdf.sal)
    expect(a.iv).not.toBe(b.iv)
    expect(a.dados).not.toBe(b.dados)
  })

  it('rejects short passwords, weak parameters and non-backups', async () => {
    await expect(encryptBackup(data, '1234567')).rejects.toBeInstanceOf(BackupError)
    const f = JSON.parse(await encryptBackup(data, 'senha-forte-123', ITER))
    await expect(decryptBackup(JSON.stringify({ ...f, kdf: { ...f.kdf, iteracoes: 1000 } }), 'senha-forte-123')).rejects.toMatchObject({ code: 'formato' })
    await expect(decryptBackup('{"x":1}', 'senha-forte-123')).rejects.toMatchObject({ code: 'formato' })
    expect(isEncryptedBackup(data)).toBe(false)
  })
})

describe('restore, verification and deletion', () => {
  beforeEach(() => vi.unstubAllGlobals())

  async function boot(ls: Record<string, string> = {}) {
    const mem = new Map(Object.entries(ls))
    vi.stubGlobal('localStorage', {
      get length() {
        return mem.size
      },
      key: (i: number) => [...mem.keys()][i] ?? null,
      getItem: (k: string) => (mem.has(k) ? mem.get(k)! : null),
      setItem: (k: string, v: string) => void mem.set(k, String(v)),
      removeItem: (k: string) => void mem.delete(k),
    })
    vi.stubGlobal('indexedDB', new IDBFactory())
    vi.resetModules()
    const store = await import('./store')
    const persist = await import('./persist')
    await store.initPersistence()
    return { store, persist, mem }
  }

  it('verifying a backup summarises it without changing anything', async () => {
    const { store } = await boot()
    const r = store.parseBackup(await decryptBackup(await encryptBackup(data, 'senha-forte-123', ITER), 'senha-forte-123'))
    expect(r?.summary).toEqual({ profiles: 1, meds: 1, doses: 0, purchases: 0 })
    expect(store.getState().meds).toHaveLength(0)
  })

  it('restoring keeps the replaced data as a recovery copy', async () => {
    const { store, persist } = await boot({ 'dosecerta:v1': data.replace('Clexane', 'Anterior') })
    expect(await store.importData(data)).toBe(true)
    expect(store.getState().meds[0].name).toBe('Clexane 40 mg')
    const copies = await persist.listCopies()
    expect(copies[0].reason).toBe('antes-restaurar')
    expect(copies[0].json).toContain('Anterior')
  })

  it('backup reminder: after 30 days with medications, not when empty or snoozed', async () => {
    const { store } = await boot({ 'dosecerta:v1': data })
    const now = new Date('2026-12-01T12:00:00Z')
    expect(store.backupDue(store.getState(), now)).toBe(true)
    store.markBackup()
    expect(store.backupDue(store.getState(), new Date())).toBe(false)
    expect(store.backupDue(store.getState(), new Date(Date.now() + 31 * 86_400_000))).toBe(true)
    store.snoozeBackupReminder(7)
    expect(store.backupDue(store.getState(), new Date(Date.now() + 31 * 86_400_000))).toBe(true) // snooze ended long before
    expect(store.backupDue(store.getState(), new Date(Date.now() + 86_400_000))).toBe(false)
  })

  it('"apagar todos os dados" removes personal data, recovery copies and settings', async () => {
    const { store, persist, mem } = await boot({ 'dosecerta:v1': data, 'dosecerta:v1:recuperacao:1': '{x', 'outro-site': 'fica' })
    store.setStock('m1', 3)
    await new Promise((r) => setTimeout(r, 20))
    await persist.saveCopy('indexeddb-conflito', data)
    expect(await store.deleteAllData()).toBe(true)
    expect([...mem.keys()]).toEqual(['outro-site'])
    expect(await persist.readSnapshot()).toBeNull()
    expect(await persist.listCopies()).toEqual([])
    expect(store.getState().meds).toHaveLength(0)
  })
})
