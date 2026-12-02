import { describe, expect, it, vi } from 'vitest'

let native = false
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native } }))

describe('where price data is read from', () => {
  it('browser: same origin (relative path)', async () => {
    native = false
    const { priceDataBase } = await import('./dados')
    expect(priceDataBase()).toBe('')
  })

  it('installed app: the CURRENT files on the public site, not the copy frozen in the package', async () => {
    native = true
    const { priceDataBase, SITE_PUBLICO } = await import('./dados')
    expect(priceDataBase()).toBe(SITE_PUBLICO)
    const { feedProvider } = await import('@/lib/prices/providers/feed')
    const urls: string[] = []
    vi.stubGlobal('fetch', async (u: string) => (urls.push(u), new Response('', { status: 404 })))
    await feedProvider({ id: 'awin', name: 'x', notConfigured: 'n' }).fetchOffers({ catalogId: '1' } as never, new AbortController().signal)
    expect(urls[0]).toBe('https://valentinasimao.github.io/dosecerta/ofertas/awin/meta.json')
    vi.unstubAllGlobals()
  })

  it('the public site is allowed by the CSP (connect-src) and nothing else is added', async () => {
    const fs = await import('node:fs')
    const csp = /connect-src ([^;]*);/.exec(fs.readFileSync('index.html', 'utf8'))![1]
    expect(csp.split(/\s+/)).toEqual(["'self'", 'https://valentinasimao.github.io'])
  })
})
