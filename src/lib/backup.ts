/*
 * Password-protected, portable backups.
 *
 * Uses only the browser's built-in Web Crypto API (no extra library):
 *   key  = PBKDF2-HMAC-SHA-256(password, random 16-byte salt, 600 000 iterations) → 256-bit key
 *   data = AES-256-GCM(key, random 12-byte IV, UTF-8 JSON of all personal data)
 * AES-GCM is authenticated: a wrong password or a modified file fails to open instead of
 * producing garbage. The password is never stored; if it is lost, the backup cannot be opened.
 *
 * File (JSON, readable header, encrypted content):
 *   { formato: 'dosecerta-backup', versao: 2, criadoEm, cifra: 'AES-256-GCM',
 *     kdf: { nome: 'PBKDF2-SHA-256', iteracoes, sal }, iv, dados }   (base64)
 * The header holds no health data — only the creation date and crypto parameters.
 */

import { b64ToBytes, bytesToB64 } from './b64'

export const BACKUP_FORMAT = 'dosecerta-backup'
export const PBKDF2_ITERATIONS = 600_000
export const MIN_PASSWORD = 8

export interface EncryptedBackup {
  formato: typeof BACKUP_FORMAT
  versao: 2
  criadoEm: string
  cifra: 'AES-256-GCM'
  kdf: { nome: 'PBKDF2-SHA-256'; iteracoes: number; sal: string }
  iv: string
  dados: string
}

export class BackupError extends Error {
  constructor(public code: 'senha' | 'formato' | 'sem-cripto') {
    super(code)
  }
}

// Audit MEDIUM-01: chunked conversion (the old spread form overflowed on large data).
const b64 = bytesToB64
const unb64 = b64ToBytes

function subtle(): SubtleCrypto {
  const s = globalThis.crypto?.subtle
  if (!s) throw new BackupError('sem-cripto') // only over HTTPS / localhost
  return s
}

async function deriveKey(password: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await subtle().importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey'])
  return subtle().deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}

export async function encryptBackup(json: string, password: string, iterations = PBKDF2_ITERATIONS): Promise<string> {
  if (password.length < MIN_PASSWORD) throw new BackupError('senha')
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const key = await deriveKey(password, salt, iterations)
  const data = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(json)))
  const file: EncryptedBackup = {
    formato: BACKUP_FORMAT,
    versao: 2,
    criadoEm: new Date().toISOString(),
    cifra: 'AES-256-GCM',
    kdf: { nome: 'PBKDF2-SHA-256', iteracoes: iterations, sal: b64(salt) },
    iv: b64(iv),
    dados: b64(data),
  }
  return JSON.stringify(file, null, 1)
}

export function isEncryptedBackup(text: string): boolean {
  try {
    const f = JSON.parse(text)
    return f?.formato === BACKUP_FORMAT && f?.cifra === 'AES-256-GCM'
  } catch {
    return false
  }
}

/** Opens an encrypted backup. Throws BackupError('senha') for a wrong password or altered file. */
export async function decryptBackup(text: string, password: string): Promise<string> {
  let f: EncryptedBackup
  try {
    f = JSON.parse(text)
  } catch {
    throw new BackupError('formato')
  }
  if (
    f?.formato !== BACKUP_FORMAT ||
    f.cifra !== 'AES-256-GCM' ||
    f.kdf?.nome !== 'PBKDF2-SHA-256' ||
    !Number.isInteger(f.kdf.iteracoes) ||
    f.kdf.iteracoes < 100_000 ||
    f.kdf.iteracoes > 10_000_000
  ) {
    throw new BackupError('formato')
  }
  let salt: Uint8Array, iv: Uint8Array, data: Uint8Array
  try {
    salt = unb64(f.kdf.sal)
    iv = unb64(f.iv)
    data = unb64(f.dados)
  } catch {
    throw new BackupError('formato')
  }
  if (salt.length !== 16 || iv.length !== 12) throw new BackupError('formato')
  const key = await deriveKey(password, salt, f.kdf.iteracoes)
  try {
    const plain = await subtle().decrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, data as BufferSource)
    return new TextDecoder().decode(plain)
  } catch {
    throw new BackupError('senha')
  }
}
