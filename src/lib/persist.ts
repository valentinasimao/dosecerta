/*
 * Durable storage for personal data.
 *
 * V0.1–0.2 kept everything in localStorage. From V0.3 the primary copy is IndexedDB, in its own
 * database ("dosecerta-pessoal", separate from the public catalogue cache), with localStorage kept
 * as a synchronous mirror so the app can draw its first screen instantly and so older versions
 * still find the data. On start:
 *   - IndexedDB empty, localStorage has data  → copy it over (migration; nothing is deleted)
 *   - IndexedDB newer than localStorage        → use IndexedDB (e.g. localStorage was cleared or full)
 *   - localStorage unreadable, IndexedDB fine  → recover from IndexedDB
 *   - both readable but different              → the newer one wins (revision number, then time);
 *                                                the other is kept as a recovery copy (V0.4)
 *   - IndexedDB snapshot unreadable            → kept as a recovery copy before anything is written
 * The app also asks the browser to make storage persistent (navigator.storage.persist), which
 * protects it from automatic eviction where supported (e.g. installed iPhone apps).
 */

const DB = 'dosecerta-pessoal'
const STORE = 'estado'
const COPIES = 'copias'
const KEY = 'v1'

export interface Snapshot {
  savedAt: string
  json: string
  /** Increases by one on every save (V0.4). Absent in V0.3 snapshots. */
  rev?: number
}

/** A copy of personal data kept for recovery (never deleted automatically). */
export interface RecoveryCopy {
  id: string
  /** Why it was kept. */
  reason: 'indexeddb-ilegivel' | 'indexeddb-conflito' | 'localstorage-conflito' | 'antes-restaurar' | 'antes-apagar'
  savedAt: string
  json: string
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB indisponível'))
    const req = indexedDB.open(DB, 2)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE)
      if (!db.objectStoreNames.contains(COPIES)) db.createObjectStore(COPIES, { keyPath: 'id' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
    req.onblocked = () => reject(new Error('IndexedDB bloqueado por outra aba'))
  })
}

function tx<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  return open().then(
    (db) =>
      new Promise<T | undefined>((resolve, reject) => {
        const t = db.transaction(store, mode)
        const req = fn(t.objectStore(store))
        t.oncomplete = () => {
          db.close()
          resolve(req ? req.result : undefined)
        }
        t.onerror = () => {
          db.close()
          reject(t.error)
        }
        t.onabort = () => {
          db.close()
          reject(t.error ?? new Error('abortado'))
        }
      }),
  )
}

/** Keeps a recovery copy. Resolves false if it couldn't be stored. */
export async function saveCopy(reason: RecoveryCopy['reason'], json: string): Promise<boolean> {
  const copy: RecoveryCopy = { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, reason, savedAt: new Date().toISOString(), json }
  try {
    await tx(COPIES, 'readwrite', (s) => s.put(copy))
    return true
  } catch {
    return false
  }
}

export async function listCopies(): Promise<RecoveryCopy[]> {
  try {
    const all = (await tx<RecoveryCopy[]>(COPIES, 'readonly', (s) => s.getAll() as IDBRequest<RecoveryCopy[]>)) ?? []
    return all.sort((a, b) => b.savedAt.localeCompare(a.savedAt))
  } catch {
    return []
  }
}

export async function deleteCopy(id: string): Promise<void> {
  await tx(COPIES, 'readwrite', (s) => s.delete(id))
}

/** Removes the whole personal-data database (used by "apagar todos os dados"). */
export function deleteDatabase(): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.deleteDatabase(DB)
      req.onsuccess = () => resolve(true)
      req.onerror = () => resolve(false)
      req.onblocked = () => resolve(false)
    } catch {
      resolve(false)
    }
  })
}

export async function readSnapshot(): Promise<Snapshot | null> {
  return ((await tx<Snapshot>(STORE, 'readonly', (s) => s.get(KEY) as IDBRequest<Snapshot>)) as Snapshot | undefined) ?? null
}

let chain: Promise<unknown> = Promise.resolve()

/** Writes are queued so they land in order. Resolves false if IndexedDB failed. */
export function writeSnapshot(s: Snapshot): Promise<boolean> {
  const p = chain.then(async () => {
    await tx(STORE, 'readwrite', (st) => st.put(s, KEY))
    return true
  })
  chain = p.catch(() => false)
  return p.catch(() => false)
}

export async function requestPersistence(): Promise<boolean | null> {
  try {
    if (!navigator.storage?.persist) return null
    if (await navigator.storage.persisted()) return true
    return await navigator.storage.persist()
  } catch {
    return null
  }
}

export interface StorageInfo {
  backend: 'indexeddb' | 'localstorage'
  persisted: boolean | null
  usageBytes?: number
}

export async function storageInfo(): Promise<StorageInfo> {
  let backend: StorageInfo['backend'] = 'localstorage'
  try {
    ;(await open()).close()
    backend = 'indexeddb'
  } catch {
    /* fallback */
  }
  let persisted: boolean | null = null
  let usageBytes: number | undefined
  try {
    persisted = (await navigator.storage?.persisted?.()) ?? null
    usageBytes = (await navigator.storage?.estimate?.())?.usage
  } catch {
    /* ignore */
  }
  return { backend, persisted, usageBytes }
}
