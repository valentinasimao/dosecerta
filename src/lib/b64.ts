/**
 * Base64 for byte arrays of any size.
 *
 * Audit MEDIUM-01: `btoa(String.fromCharCode(...u))` spreads every byte as a separate function
 * argument; above roughly 100k–500k bytes (engine-dependent) it throws RangeError. The bytes are
 * converted in 32 KiB chunks instead, which stays far below every engine's argument limit.
 */
const CHUNK = 0x8000

export function bytesToB64(u: Uint8Array): string {
  let s = ''
  for (let i = 0; i < u.length; i += CHUNK) s += String.fromCharCode.apply(null, u.subarray(i, i + CHUNK) as unknown as number[])
  return btoa(s)
}

export function b64ToBytes(s: string): Uint8Array {
  const bin = atob(s)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}
