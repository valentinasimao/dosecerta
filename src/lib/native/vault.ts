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
import { b64ToBytes, bytesToB64 } from '../b64'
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
/**
 * Audit HIGH-03: second copy of the marker, in IndexedDB next to the sealed snapshot. Every marker
 * write is read back; the migration stops before touching plaintext unless at least one copy verified.
 */
export const MARKER_META_KEY = 'cofre-meta'
type Marker = 'migrando' | 'ativo'
const PLAINTEXT_KEYS = ['dosecerta:v1', 'dosecerta:v1:salvo-em']

// Audit MEDIUM-01: chunked conversion (the old spread form overflowed on large data).
const b64 = bytesToB64
const unb64 = b64ToBytes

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
  let marker = await readMarker()
  if (!marker) {
    // Audit HIGH-03: both marker copies are missing (failed write, cleared storage). Decide from the
    // data itself instead of assuming "not encrypted" — which used to hide existing sealed data.
    const sealed = await readRaw(VAULT_KEY).catch(() => null)
    if (sealed) {
      const plain = await readRaw('v1').catch(() => null)
      const plainInLs = !!safeGet('dosecerta:v1')
      if (!plain && !plainInLs) {
        // Only sealed data exists: it is the authoritative copy. Repair the marker and open it.
        marker = 'ativo'
        await writeMarker('ativo')
      } else if (plain && (sealed.rev ?? 0) > (plain.rev ?? 0)) {
        // Sealed data is newer than the leftover plaintext: the migration finished, cleanup didn't.
        marker = 'ativo'
        await writeMarker('ativo')
      } else {
        // Ambiguous or interrupted: plaintext stays in use, and the sealed snapshot is KEPT as a
        // sealed recovery copy (never deleted on a guess) before being removed from the active slot.
        const { saveCopy } = await import('../persist')
        if (await saveCopy('cofre-sem-marcador', sealed.json, { alreadySealed: true })) await deleteRaw(VAULT_KEY).catch(() => {})
        return 'desligado'
      }
    }
  }
  if (marker !== 'ativo') {
    // An interrupted migration ('migrando') leaves plaintext authoritative: discard the half-written
    // sealed copy (written from the same plaintext snapshot, so nothing is lost).
    if (marker === 'migrando') {
      await deleteRaw(VAULT_KEY).catch(() => {})
      await clearMarker()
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
  if (codecActive() || (await readMarker()) === 'ativo') return { ok: true }
  const fail = async (step: string, e: unknown): Promise<MigrationResult> => {
    setCodec(null)
    await clearMarker()
    await deleteRaw(VAULT_KEY).catch(() => {})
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
      // Audit HIGH-03: never switch to encrypted writes unless the marker is durably recorded.
      if (!(await writeMarker('ativo'))) throw new Error('não foi possível gravar o marcador de criptografia')
      setCodec(makeCodec(key!))
      return { ok: true }
    } catch (e) {
      return await fail('chave', e)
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
    return await fail('chave', e)
  }
  try {
    // 3
    const sealed = await codec.seal(plain.json)
    if ((await codec.open(sealed)) !== plain.json) throw new Error('verificação falhou')
    // 4
    if (!(await writeMarker('migrando'))) throw new Error('não foi possível gravar o marcador de migração')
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
    return await fail('gravação', e)
  }
  // 6 — sealed data verified. Audit HIGH-03: the 'ativo' marker must be durably recorded (read
  // back) BEFORE any plaintext is removed. If it can't be, abort: plaintext stays authoritative.
  if (!(await writeMarker('ativo'))) return await fail('marcador', new Error('não foi possível gravar o marcador de criptografia; nada foi apagado'))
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
  // If both marker copies fail, bootVault still detects the sealed-only state (HIGH-03).
  await writeMarker('ativo')
}

/** For "apagar todos os dados": removes the device key and the marker. */
export async function deleteVaultKey(ks: KeyStore): Promise<void> {
  await ks.remove(KEY_NAME).catch(() => {})
  await clearMarker()
  setCodec(null)
}

function safeGet(k: string): string | null {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
/** Reads both marker copies. 'ativo' in either wins: it is only ever written after sealed data was verified. */
async function readMarker(): Promise<Marker | null> {
  const ls = safeGet(MARKER)
  const meta = (await readRaw(MARKER_META_KEY).catch(() => null))?.json ?? null
  if (ls === 'ativo' || meta === 'ativo') return 'ativo'
  if (ls === 'migrando' || meta === 'migrando') return 'migrando'
  return null
}

/** Writes the marker to localStorage AND IndexedDB, reading each back. True if at least one copy verified. */
async function writeMarker(v: Marker): Promise<boolean> {
  let lsOk = false
  try {
    localStorage.setItem(MARKER, v)
    lsOk = localStorage.getItem(MARKER) === v
  } catch {
    /* checked below */
  }
  if (!lsOk) safeRemove(MARKER) // never leave an older value that disagrees
  let idbOk = false
  try {
    await writeRaw(MARKER_META_KEY, { savedAt: new Date().toISOString(), json: v, rev: 0 })
    idbOk = (await readRaw(MARKER_META_KEY))?.json === v
  } catch {
    /* checked below */
  }
  if (!idbOk) await deleteRaw(MARKER_META_KEY).catch(() => {})
  return lsOk || idbOk
}

async function clearMarker() {
  safeRemove(MARKER)
  await deleteRaw(MARKER_META_KEY).catch(() => {})
}
function safeRemove(k: string) {
  try {
    localStorage.removeItem(k)
  } catch {
    /* ignore */
  }
}
