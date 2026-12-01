/*
 * Encrypted native storage ("cofre") — V0.5, OFF by default (src/config/seguranca.ts).
 *
 * What it does (native app only — never in a browser, where the key store would be plain
 * localStorage):
 *   data key  = 256 random bits from crypto.getRandomValues, generated on the device, never hardcoded,
 *               stored in the iOS Keychain / Android Keystore via @aparajita/capacitor-secure-storage
 *               (iCloud Keychain sync OFF).
 *   at rest   = the personal-data snapshot sealed with AES-256-GCM (Web Crypto), random 12-byte IV per
 *               write, stored in IndexedDB under 'v1-cofre'. No plaintext localStorage mirror.
 *               Recovery copies are sealed too.
 *
 * Separate controls: the app lock (biometrics/PIN, lock.ts) gates the screen; it does not hold or
 * release the key. A failed or cancelled biometric prompt therefore can't touch the data.
 *
 * Migration (plaintext → sealed) is staged and verified; a failure at any step leaves the plaintext
 * data authoritative and untouched. See docs/CRIPTOGRAFIA.md.
 */
import {
  codecActive,
  deleteRaw,
  rawCopies,
  readRaw,
  replaceCopies,
  setCodec,
  VAULT_KEY,
  writeRaw,
  type Codec,
  type RecoveryCopy,
} from '../persist'

/** Minimal key store interface (Keychain/Keystore in the app; a fake in tests). */
export interface KeyStore {
  get(name: string): Promise<string | null>
  set(name: string, value: string): Promise<void>
  remove(name: string): Promise<void>
}

export const KEY_NAME = 'dosecerta-chave-dados-v1'
/** Marker in localStorage (not sensitive): 'migrando' while migrating, 'ativo' once sealed storage is authoritative. */
export const MARKER = 'dosecerta:cofre'
const PLAINTEXT_KEYS = ['dosecerta:v1', 'dosecerta:v1:salvo-em']

const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u))
const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0))

export async function importKey(raw: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', raw as BufferSource, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

/**
 * Returns the device data key. With create=true a new random key is generated and stored, and it is
 * read back and compared before use. Never creates a key when an encrypted store already exists
 * (that would make the existing data unreadable) — callers pass create=false then.
 */
export async function getDataKey(ks: KeyStore, create: boolean): Promise<CryptoKey | null> {
  const stored = await ks.get(KEY_NAME)
  if (stored) {
    const raw = unb64(stored)
    if (raw.length !== 32) throw new Error('chave inválida')
    return importKey(raw)
  }
  if (!create) return null
  const raw = crypto.getRandomValues(new Uint8Array(32))
  await ks.set(KEY_NAME, b64(raw))
  const back = await ks.get(KEY_NAME)
  if (back !== b64(raw)) throw new Error('a chave não foi gravada corretamente')
  return importKey(raw)
}

/** AES-256-GCM codec. Sealed format: JSON {v:1, iv, ct} (base64). */
export function makeCodec(key: CryptoKey): Codec {
  return {
    async seal(json) {
      const iv = crypto.getRandomValues(new Uint8Array(12))
      const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(json)))
      return JSON.stringify({ v: 1, iv: b64(iv), ct: b64(ct) })
    },
    async open(sealed) {
      const f = JSON.parse(sealed)
      if (f?.v !== 1) throw new Error('formato desconhecido')
      const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(f.iv) as BufferSource }, key, unb64(f.ct) as BufferSource)
      return new TextDecoder().decode(pt)
    },
  }
}

export type VaultState = 'desligado' | 'ativo' | 'sem-chave'

/**
 * Call before initPersistence(). If sealed storage is active, installs the codec so the store reads
 * and writes encrypted data. Returns 'sem-chave' when sealed data exists but the key is gone (new
 * device, reset): then a codec that always fails is installed — the store shows a recovery message
 * and writes nothing, so the sealed data is never overwritten.
 */
export async function bootVault(ks: KeyStore): Promise<VaultState> {
  const marker = safeGet(MARKER)
  if (marker !== 'ativo') {
    // An interrupted migration ('migrando') leaves plaintext authoritative: discard the half-written sealed copy.
    if (marker === 'migrando') {
      await deleteRaw(VAULT_KEY).catch(() => {})
      safeRemove(MARKER)
    }
    return 'desligado'
  }
  const key = await getDataKey(ks, false).catch(() => null)
  if (!key) {
    setCodec({ seal: () => Promise.reject(new Error('sem chave')), open: () => Promise.reject(new Error('sem chave')) })
    return 'sem-chave'
  }
  setCodec(makeCodec(key))
  await finishCleanup()
  return 'ativo'
}

/** Removes plaintext left behind if the app stopped right after a successful migration. */
async function finishCleanup() {
  for (const k of PLAINTEXT_KEYS) safeRemove(k)
  await deleteRaw('v1').catch(() => {})
}

export type MigrationResult = { ok: true } | { ok: false; step: string; error: string }

/**
 * Plaintext → sealed. Steps (each verified; any failure returns before plaintext is touched):
 *  1. read the current plaintext snapshot (must exist and parse)
 *  2. get or create the device key (written and read back)
 *  3. seal; open again and compare byte-for-byte
 *  4. mark 'migrando', write sealed snapshot, read it back from IndexedDB, open and compare
 *  5. re-seal every recovery copy (verified), write them
 *  6. mark 'ativo'; install codec; THEN remove the plaintext snapshot and localStorage mirror
 */
export async function migrateToVault(ks: KeyStore, opts: { isNative: boolean }): Promise<MigrationResult> {
  if (!opts.isNative) return { ok: false, step: 'plataforma', error: 'Disponível apenas no aplicativo nativo.' }
  if (codecActive() || safeGet(MARKER) === 'ativo') return { ok: true }
  const fail = (step: string, e: unknown): MigrationResult => {
    safeRemove(MARKER)
    deleteRaw(VAULT_KEY).catch(() => {})
    return { ok: false, step, error: e instanceof Error ? e.message : String(e) }
  }
  // 1
  const plain = await readRaw('v1').catch(() => null)
  if (!plain) {
    // First installation: nothing to migrate. Only allowed when there is truly no local data
    // (no plaintext mirror either) — otherwise refuse and change nothing.
    if (safeGet('dosecerta:v1')) return { ok: false, step: 'leitura', error: 'Os dados locais ainda não foram sincronizados; tente de novo em alguns segundos.' }
    try {
      const key = await getDataKey(ks, true)
      setCodec(makeCodec(key!))
      safeSet(MARKER, 'ativo')
      return { ok: true }
    } catch (e) {
      return fail('chave', e)
    }
  }
  try {
    JSON.parse(plain.json)
  } catch (e) {
    return { ok: false, step: 'leitura', error: `Os dados locais não puderam ser lidos; nada foi alterado (${e instanceof Error ? e.name : 'erro'}).` }
  }
  // 2
  let codec: Codec
  try {
    const key = await getDataKey(ks, true)
    codec = makeCodec(key!)
  } catch (e) {
    return fail('chave', e)
  }
  try {
    // 3
    const sealed = await codec.seal(plain.json)
    if ((await codec.open(sealed)) !== plain.json) throw new Error('verificação falhou')
    // 4
    safeSet(MARKER, 'migrando')
    await writeRaw(VAULT_KEY, { ...plain, json: sealed })
    const back = await readRaw(VAULT_KEY)
    if (!back || (await codec.open(back.json)) !== plain.json) throw new Error('verificação após gravar falhou')
    // 5
    const copies = await rawCopies()
    const resealed: RecoveryCopy[] = []
    for (const c of copies) {
      if (c.selado) {
        resealed.push(c)
        continue
      }
      const s = await codec.seal(c.json)
      if ((await codec.open(s)) !== c.json) throw new Error('verificação de cópia falhou')
      resealed.push({ ...c, json: s, selado: true })
    }
    if (resealed.length) await replaceCopies(resealed)
  } catch (e) {
    return fail('gravação', e)
  }
  // 6 — point of no return: sealed data verified
  safeSet(MARKER, 'ativo')
  setCodec(codec)
  await finishCleanup()
  return { ok: true }
}

/**
 * The key is gone and the person chose to start over (usually followed by restoring a DoseCerta
 * backup). The unreadable sealed snapshot is KEPT as a sealed recovery copy (in case the key comes
 * back, e.g. after restoring the phone), and a new key is created.
 */
export async function startOverWithNewKey(ks: KeyStore): Promise<void> {
  const old = await readRaw(VAULT_KEY)
  if (old) {
    const { saveCopy } = await import('../persist')
    await saveCopy('cofre-sem-chave', old.json, { alreadySealed: true })
    await deleteRaw(VAULT_KEY)
  }
  const key = await getDataKey(ks, true)
  setCodec(makeCodec(key!))
  safeSet(MARKER, 'ativo')
}

/** For "apagar todos os dados": removes the device key and the marker. */
export async function deleteVaultKey(ks: KeyStore): Promise<void> {
  await ks.remove(KEY_NAME).catch(() => {})
  safeRemove(MARKER)
  setCodec(null)
}

function safeGet(k: string): string | null {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
function safeSet(k: string, v: string) {
  try {
    localStorage.setItem(k, v)
  } catch {
    /* ignore */
  }
}
function safeRemove(k: string) {
  try {
    localStorage.removeItem(k)
  } catch {
    /* ignore */
  }
}
