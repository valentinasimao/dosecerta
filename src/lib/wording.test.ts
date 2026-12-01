import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { FORBIDDEN_PHRASES } from './regulatory'

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|css)$/.test(f) && !/\.test\.ts$/.test(f) && !p.endsWith('regulatory.ts') ? [p] : []
  })
}

describe('no promotional wording about medicines (RDC 96/2008)', () => {
  it.each(FORBIDDEN_PHRASES)('“%s” does not appear in the app', (phrase) => {
    const hits = files('src').filter((f) => readFileSync(f, 'utf8').toLowerCase().includes(phrase))
    expect(hits).toEqual([])
  })
})
