/*
 * Tiny IndexedDB key-value store for the catalogue (the search index is several MB,
 * too big for localStorage). Every call fails soft: no IndexedDB → the app just
 * downloads again.
 */
const DB = 'dosecerta'
const STORE = 'kv'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') return reject(new Error('no indexedDB'))
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const t = db.transaction(STORE, mode)
    const req = fn(t.objectStore(STORE))
    t.oncomplete = () => resolve(req.result)
    t.onerror = () => reject(t.error)
    t.onabort = () => reject(t.error)
  })
}

export async function idbGet<T>(key: string): Promise<T | undefined> {
  try {
    return await tx<T>('readonly', (s) => s.get(key) as IDBRequest<T>)
  } catch {
    return undefined
  }
}

export async function idbSet(key: string, value: unknown): Promise<boolean> {
  try {
    await tx('readwrite', (s) => s.put(value, key))
    return true
  } catch {
    return false
  }
}

export async function idbDeleteWhere(pred: (key: string) => boolean): Promise<void> {
  try {
    const keys = (await tx('readonly', (s) => s.getAllKeys())) as IDBValidKey[]
    await Promise.all(keys.map(String).filter(pred).map((k) => tx('readwrite', (s) => s.delete(k))))
  } catch {
    /* ignore */
  }
}
