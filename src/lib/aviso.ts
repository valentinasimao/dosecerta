/** A single short on-screen notice (e.g. after undoing an old dose). Not persisted. */
import { useSyncExternalStore } from 'react'

let msg: string | null = null
let timer: ReturnType<typeof setTimeout> | undefined
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

export function showNotice(text: string, ms = 10_000) {
  msg = text
  clearTimeout(timer)
  timer = setTimeout(() => ((msg = null), emit()), ms)
  emit()
}
export function clearNotice() {
  msg = null
  emit()
}
export function useNotice(): string | null {
  return useSyncExternalStore(
    (l) => (listeners.add(l), () => void listeners.delete(l)),
    () => msg,
  )
}

/** Audit MEDIUM-02: wording after undoing a dose recorded before V0.4 (stock not changed). */
export const LEGACY_UNDO_NOTICE =
  'Marcação desfeita. Esta dose foi registrada numa versão antiga do app, que não guardava quanto saiu do estoque — por isso o estoque não foi alterado. Confira a quantidade em casa e, se precisar, corrija em “Editar estoque”.'
