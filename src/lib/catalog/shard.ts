/** FNV-1a 32-bit + murmur3 finaliser, mod 100, two digits. Must match pipeline/catalogo/build.py → shard(). */
export function shard(code: string): string {
  let h = 0x811c9dc5
  for (const byte of new TextEncoder().encode(code)) {
    h ^= byte
    h = Math.imul(h, 0x01000193) >>> 0
  }
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b) >>> 0
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35) >>> 0
  h ^= h >>> 16
  return String((h >>> 0) % 100).padStart(2, '0')
}
