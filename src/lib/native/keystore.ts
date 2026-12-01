/*
 * Keychain (iOS) / Keystore (Android) adapter for the vault. Native only: on the web the plugin
 * falls back to plain localStorage, so this refuses to run there.
 */
import { KeychainAccess, SecureStorage } from '@aparajita/capacitor-secure-storage'
import { Capacitor } from '@capacitor/core'
import type { KeyStore } from './vault'

export function deviceKeyStore(): KeyStore {
  if (!Capacitor.isNativePlatform()) throw new Error('Armazenamento seguro disponível apenas no aplicativo nativo.')
  return {
    async get(name) {
      const v = await SecureStorage.get(name, false, false)
      return typeof v === 'string' ? v : null
    },
    async set(name, value) {
      // No iCloud Keychain sync. "whenUnlocked": readable while the phone is unlocked; on iOS it moves
      // to a new iPhone only inside an ENCRYPTED device backup (decision recorded in docs/CRIPTOGRAFIA.md).
      await SecureStorage.set(name, value, false, false, KeychainAccess.whenUnlocked)
    },
    async remove(name) {
      await SecureStorage.remove(name, false)
    },
  }
}
