import { Capacitor } from '@capacitor/core'

/**
 * Where price data (offers and price history) is read from.
 *
 * The daily pipeline publishes it to the public site. In the browser that is the same origin, so a
 * relative path works. The installed Android/iOS app serves its own files from inside the package
 * (built once), so it must read the CURRENT files from the public site instead, otherwise it would
 * only ever see the prices frozen at build time. The site is also allowed in the CSP (connect-src).
 *
 * Privacy: the app asks the site for one of 100 shard files (not the medicine itself) and only when
 * the person opens a price comparison. No personal data is sent.
 */
export const SITE_PUBLICO = 'https://valentinasimao.github.io/dosecerta/'

export function priceDataBase(): string {
  return Capacitor.isNativePlatform() ? SITE_PUBLICO : ''
}
