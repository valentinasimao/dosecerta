import { useSyncExternalStore } from 'react'
import { dateKey } from './calc'
import type { DoseLog, Medication, PriceRecord, Profile, State } from './types'

/*
 * All data lives on this device (localStorage). Nothing is sent anywhere.
 * When accounts arrive (Supabase), this module is the one place to change.
 */

const KEY = 'dosecerta:v1'
export const PROFILE_COLORS = ['#00C896', '#F5C842', '#5B8DEF', '#FF5C5C', '#B57EDC', '#FF9F43']

export function uid(): string {
  try {
    return crypto.randomUUID()
  } catch {
    return Math.random().toString(36).slice(2) + Date.now().toString(36)
  }
}

function fresh(): State {
  const me: Profile = { id: uid(), name: 'Eu', color: PROFILE_COLORS[0] }
  return { version: 1, profiles: [me], activeProfileId: me.id, meds: [], logs: [], settings: { notify: false } }
}

function isState(x: unknown): x is State {
  const s = x as State
  return !!s && s.version === 1 && Array.isArray(s.profiles) && s.profiles.length > 0 && Array.isArray(s.meds) && Array.isArray(s.logs)
}

function load(): State {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const parsed = JSON.parse(raw)
      if (isState(parsed)) return parsed
    }
  } catch {
    /* storage unavailable or corrupt — start fresh */
  }
  return fresh()
}

let state: State = load()
const listeners = new Set<() => void>()

function commit(next: State) {
  state = next
  try {
    localStorage.setItem(KEY, JSON.stringify(state))
  } catch {
    /* private mode / quota — keep working in memory */
  }
  listeners.forEach((l) => l())
}

function update(fn: (s: State) => State) {
  commit(fn(state))
}

// Keep several open tabs in sync.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) {
      state = load()
      listeners.forEach((l) => l())
    }
  })
}

export function getState(): State {
  return state
}

export function useAppState(): State {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}

/** Meds visible under the selected profile ("all" shows everyone's). */
export function visibleMeds(s: State): Medication[] {
  return s.activeProfileId === 'all' ? s.meds : s.meds.filter((m) => m.profileId === s.activeProfileId)
}

export function profileOf(s: State, id: string): Profile | undefined {
  return s.profiles.find((p) => p.id === id)
}

/* ─── Profiles ─────────────────────────────────── */

export function setActiveProfile(id: string) {
  update((s) => ({ ...s, activeProfileId: id }))
}

export function addProfile(name: string): Profile {
  const p: Profile = { id: uid(), name: name.trim(), color: PROFILE_COLORS[state.profiles.length % PROFILE_COLORS.length] }
  update((s) => ({ ...s, profiles: [...s.profiles, p] }))
  return p
}

export function renameProfile(id: string, name: string) {
  update((s) => ({ ...s, profiles: s.profiles.map((p) => (p.id === id ? { ...p, name: name.trim() } : p)) }))
}

/** Removes a profile and everything belonging to it. The last profile can't be removed. */
export function removeProfile(id: string) {
  update((s) => {
    if (s.profiles.length <= 1) return s
    const profiles = s.profiles.filter((p) => p.id !== id)
    const medIds = new Set(s.meds.filter((m) => m.profileId === id).map((m) => m.id))
    return {
      ...s,
      profiles,
      activeProfileId: s.activeProfileId === id ? profiles[0].id : s.activeProfileId,
      meds: s.meds.filter((m) => !medIds.has(m.id)),
      logs: s.logs.filter((l) => !medIds.has(l.medId)),
    }
  })
}

/* ─── Medications ──────────────────────────────── */

export function saveMed(med: Medication) {
  update((s) => {
    const exists = s.meds.some((m) => m.id === med.id)
    return { ...s, meds: exists ? s.meds.map((m) => (m.id === med.id ? med : m)) : [...s.meds, med] }
  })
}

export function deleteMed(id: string) {
  update((s) => ({ ...s, meds: s.meds.filter((m) => m.id !== id), logs: s.logs.filter((l) => l.medId !== id) }))
}

function patchMed(id: string, fn: (m: Medication) => Medication, s: State): Medication[] {
  return s.meds.map((m) => (m.id === id ? fn(m) : m))
}

export function setStock(id: string, stock: number) {
  update((s) => ({ ...s, meds: patchMed(id, (m) => ({ ...m, stock: Math.max(0, stock) }), s) }))
}

/** Records a price. If it was bought, the units are added to stock. */
export function addPrice(medId: string, rec: Omit<PriceRecord, 'id' | 'date'>) {
  const full: PriceRecord = { ...rec, id: uid(), date: new Date().toISOString() }
  update((s) => ({
    ...s,
    meds: patchMed(
      medId,
      (m) => ({ ...m, prices: [full, ...m.prices], stock: rec.bought ? m.stock + rec.units : m.stock }),
      s,
    ),
  }))
}

export function removePrice(medId: string, priceId: string) {
  update((s) => ({
    ...s,
    meds: patchMed(medId, (m) => {
      const rec = m.prices.find((p) => p.id === priceId)
      return {
        ...m,
        prices: m.prices.filter((p) => p.id !== priceId),
        stock: rec?.bought ? Math.max(0, m.stock - rec.units) : m.stock,
      }
    }, s),
  }))
}

/* ─── Doses ────────────────────────────────────── */

const KEEP_LOG_DAYS = 90

/** Mark a scheduled dose taken (removes it from stock) or skipped (stock unchanged). */
export function logDose(medId: string, date: string, time: string, status: DoseLog['status']) {
  update((s) => {
    if (s.logs.some((l) => l.medId === medId && l.date === date && l.time === time)) return s
    const cutoff = dateKey(new Date(Date.now() - KEEP_LOG_DAYS * 86_400_000))
    const log: DoseLog = { id: uid(), medId, date, time, status, at: new Date().toISOString() }
    return {
      ...s,
      logs: [...s.logs.filter((l) => l.date >= cutoff), log],
      meds:
        status === 'taken'
          ? patchMed(medId, (m) => ({ ...m, stock: Math.max(0, m.stock - m.dosePerTake) }), s)
          : s.meds,
    }
  })
}

/** Undo a taken/skipped mark; a taken dose goes back into stock. */
export function undoDose(medId: string, date: string, time: string) {
  update((s) => {
    const log = s.logs.find((l) => l.medId === medId && l.date === date && l.time === time)
    if (!log) return s
    return {
      ...s,
      logs: s.logs.filter((l) => l !== log),
      meds: log.status === 'taken' ? patchMed(medId, (m) => ({ ...m, stock: m.stock + m.dosePerTake }), s) : s.meds,
    }
  })
}

/* ─── Settings & backup ────────────────────────── */

export function setNotify(on: boolean) {
  update((s) => ({ ...s, settings: { ...s.settings, notify: on } }))
}

export function exportData(): string {
  return JSON.stringify(state, null, 2)
}

/** Replaces all data with a backup. Returns false if the file isn't a DoseCerta backup. */
export function importData(json: string): boolean {
  try {
    const parsed = JSON.parse(json)
    if (!isState(parsed)) return false
    commit(parsed)
    return true
  } catch {
    return false
  }
}

/** For tests. */
export function _reset(s?: State) {
  commit(s ?? fresh())
}
