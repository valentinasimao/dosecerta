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
 * The app also asks the browser to make storage persistent (navigator.storage.persist), which
 * protects it from automatic eviction where supported (e.g. installed iPhone apps).
 */

const DB = 'dosecerta-pessoal'
const STORE = 'estado'
const KEY = 'v1'

export interface Snapshot {
  savedAt: string
  json: string
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('IndexedDB indisponível'))
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

export async function readSnapshot(): Promise<Snapshot | null> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY)
    req.onsuccess = () => resolve((req.result as Snapshot) ?? null)
    req.onerror = () => reject(req.error)
  })
}

let chain: Promise<unknown> = Promise.resolve()

/** Writes are queued so they land in order. Resolves false if IndexedDB failed. */
export function writeSnapshot(s: Snapshot): Promise<boolean> {
  const p = chain.then(async () => {
    const db = await open()
    await new Promise<void>((resolve, reject) => {
      const t = db.transaction(STORE, 'readwrite')
      t.objectStore(STORE).put(s, KEY)
      t.oncomplete = () => resolve()
      t.onerror = () => reject(t.error)
      t.onabort = () => reject(t.error)
    })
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
    await open()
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
