/*
 * Optional app lock (native only): asks for Face ID / Touch ID / fingerprint, or the device PIN,
 * when the app opens or returns after RELOCK_AFTER_MS in the background.
 *
 * This is a gate on the screen, NOT encryption: it doesn't protect the files themselves.
 * See docs/SEGURANCA.md for how it relates to secure key storage and database encryption.
 */
import { App } from '@capacitor/app'
import { BiometricAuth } from '@aparajita/capacitor-biometric-auth'
import { isNative } from './notifications'

export const RELOCK_AFTER_MS = 60_000

export async function lockAvailable(): Promise<{ available: boolean; reason?: string }> {
  if (!isNative()) return { available: false, reason: 'Disponível só no aplicativo para Android e iPhone.' }
  try {
    const r = await BiometricAuth.checkBiometry()
    // Device PIN/pattern is an accepted fallback, so a device with a screen lock is enough.
    return r.isAvailable || r.deviceIsSecure ? { available: true } : { available: false, reason: 'Ative um bloqueio de tela (PIN, digital ou rosto) no aparelho primeiro.' }
  } catch (e) {
    return { available: false, reason: e instanceof Error ? e.message : 'Indisponível neste aparelho.' }
  }
}

/** Resolves true when the person authenticated. Never throws. */
export async function unlock(): Promise<boolean> {
  try {
    await BiometricAuth.authenticate({
      reason: 'Desbloquear o DoseCerta',
      cancelTitle: 'Cancelar',
      allowDeviceCredential: true,
      iosFallbackTitle: 'Usar código',
      androidTitle: 'DoseCerta',
      androidSubtitle: 'Confirme que é você',
      androidConfirmationRequired: false,
    })
    return true
  } catch {
    return false
  }
}

/** Calls onLock when the app comes back after RELOCK_AFTER_MS in the background. */
export function watchBackground(onLock: () => void): () => void {
  if (!isNative()) return () => {}
  let hiddenAt = 0
  const h = App.addListener('appStateChange', ({ isActive }) => {
    if (!isActive) hiddenAt = Date.now()
    else if (hiddenAt && Date.now() - hiddenAt > RELOCK_AFTER_MS) onLock()
  })
  return () => void h.then((x) => x.remove())
}
