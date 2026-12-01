/*
 * App-level glue for encrypted native storage. Kept apart from vault.ts so the core stays
 * testable without Capacitor.
 */
import { useSyncExternalStore } from 'react'
import { CRIPTOGRAFIA_NATIVA } from '@/config/seguranca'
import { onDeleteAll } from '../store'
import { isNative } from './notifications'
import { deviceKeyStore } from './keystore'
import { bootVault, migrateToVault, startOverWithNewKey, deleteVaultKey, type MigrationResult, type VaultState } from './vault'

let vaultState: VaultState = 'desligado'
const listeners = new Set<() => void>()
const set = (v: VaultState) => {
  vaultState = v
  listeners.forEach((l) => l())
}

/** Before storage starts. Always boots when native: data sealed earlier must stay readable even if the switch is off again. */
export async function prepareVault(): Promise<void> {
  if (!isNative()) return
  const ks = deviceKeyStore()
  onDeleteAll(() => deleteVaultKey(ks))
  set(await bootVault(ks))
}

export function useVaultState(): VaultState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => vaultState,
  )
}

/** Shown only in developer builds with CRIPTOGRAFIA_NATIVA = 'teste'. */
export const vaultOfferedHere = () => isNative() && CRIPTOGRAFIA_NATIVA === 'teste'

export async function turnOnVault(): Promise<MigrationResult> {
  const r = await migrateToVault(deviceKeyStore(), { isNative: isNative() })
  if (r.ok) set('ativo')
  return r
}

export async function recoverWithNewKey(): Promise<void> {
  await startOverWithNewKey(deviceKeyStore())
  set('ativo')
}
