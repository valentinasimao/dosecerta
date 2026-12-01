/*
 * Where the app is running. Today: browser / installed PWA. Later (V0.5): inside a Capacitor
 * native shell on iPhone/Android, where reminders, camera and secure storage use native plugins.
 * Screens should ask this module instead of checking browser APIs directly, so switching to the
 * native implementations is a change in one place (docs/NATIVO.md).
 */
interface CapacitorGlobal {
  isNativePlatform?: () => boolean
  getPlatform?: () => 'ios' | 'android' | 'web'
}

export function platform(): 'ios-native' | 'android-native' | 'pwa' | 'browser' {
  const cap = (globalThis as { Capacitor?: CapacitorGlobal }).Capacitor
  if (cap?.isNativePlatform?.()) return cap.getPlatform?.() === 'ios' ? 'ios-native' : 'android-native'
  if (typeof window !== 'undefined' && (window.matchMedia?.('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone)) return 'pwa'
  return 'browser'
}

/** Reminders that fire with the app closed need the native shell (or a push server). */
export function reliableRemindersAvailable(): boolean {
  return platform().endsWith('-native')
}
