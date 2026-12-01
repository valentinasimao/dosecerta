import { useSyncExternalStore } from 'react'
import { dateKey } from './calc'
import type { DoseLog, Medication, PriceRecord, PriceReport, Profile, State, StockEvent } from './types'
import { readSnapshot, requestPersistence, writeSnapshot } from './persist'

/*
 * All data lives on this device (localStorage). Nothing is sent anywhere.
 * When accounts arrive (Supabase), this module is the one place to change.
 */

const KEY = 'dosecerta:v1'
const SAVED_AT_KEY = 'dosecerta:v1:salvo-em'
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

/** Problems the UI must show — never lose data silently. */
export interface StorageIssue {
  kind: 'corrupt' | 'unavailable' | 'save-failed'
  /** Key where the unreadable data was preserved, for recovery. */
  backupKey?: string
}
let issue: StorageIssue | null = null
export function getStorageIssue(): StorageIssue | null {
  return issue
}
export function dismissStorageIssue() {
  issue = null
  listeners.forEach((l) => l())
}

function load(): State {
  let raw: string | null = null
  try {
    raw = localStorage.getItem(KEY)
  } catch {
    issue = { kind: 'unavailable' }
    return fresh()
  }
  if (!raw) return fresh()
  try {
    const parsed = JSON.parse(raw)
    if (isState(parsed)) return normalize(parsed)
  } catch {
    /* handled below */
  }
  // Unreadable data: keep an untouched copy so it can be recovered, then start fresh.
  const backupKey = `${KEY}:recuperacao:${Date.now()}`
  try {
    localStorage.setItem(backupKey, raw)
  } catch {
    /* if even this fails, the original key is left untouched below */
  }
  issue = { kind: 'corrupt', backupKey }
  return fresh()
}

/** Fill in fields added after V0.1 so older data and backups keep working. */
function normalize(s: State): State {
  return {
    ...s,
    settings: { ...s.settings, notify: !!s.settings?.notify },
    meds: s.meds.map((m) => ({ ...m, daysOfWeek: m.daysOfWeek ?? [], prices: m.prices ?? [], times: m.times ?? [] })),
  }
}

/** Raw text of preserved unreadable data, for the recovery download. */
export function readRecoveryCopy(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

let state: State = load()
const listeners = new Set<() => void>()

let idbReady = false

function commit(next: State) {
  state = next
  // Don't overwrite data we couldn't read until the person has seen the warning.
  if (issue?.kind !== 'corrupt' || issue.backupKey) {
    const json = JSON.stringify(state)
    const savedAt = new Date().toISOString()
    let lsOk = true
    try {
      localStorage.setItem(KEY, json)
      localStorage.setItem(SAVED_AT_KEY, savedAt)
    } catch {
      lsOk = false
    }
    if (idbReady) {
      writeSnapshot({ savedAt, json }).then((ok) => {
        if (!ok && !lsOk) setIssue({ kind: 'save-failed' })
        else if (issue?.kind === 'save-failed') setIssue(null)
      })
    } else if (!lsOk) {
      issue = { kind: 'save-failed' }
    } else if (issue?.kind === 'save-failed') {
      issue = null
    }
  }
  listeners.forEach((l) => l())
}

function setIssue(i: StorageIssue | null) {
  issue = i
  listeners.forEach((l) => l())
}

/**
 * Called once at start-up: moves data into IndexedDB (or recovers from it) and asks for
 * persistent storage. Safe to call when IndexedDB isn't available — the app keeps using localStorage.
 */
export async function initPersistence(): Promise<'migrated' | 'recovered' | 'in-sync' | 'unavailable'> {
  requestPersistence()
  let snap
  try {
    snap = await readSnapshot()
  } catch {
    return 'unavailable'
  }
  idbReady = true
  let lsSavedAt: string | null = null
  try {
    lsSavedAt = localStorage.getItem(SAVED_AT_KEY)
  } catch {
    /* unavailable */
  }
  if (snap) {
    let parsed: unknown = null
    try {
      parsed = JSON.parse(snap.json)
    } catch {
      /* ignore */
    }
    let lsRaw: string | null = null
    try {
      lsRaw = localStorage.getItem(KEY)
    } catch {
      /* unavailable */
    }
    if (lsRaw === snap.json) return 'in-sync'
    const lsBroken = !lsRaw || issue?.kind === 'corrupt' || issue?.kind === 'unavailable'
    // localStorage wins only when it holds readable data at least as new as the IndexedDB copy.
    // Data written without a timestamp (by an older version of the app) counts as newer.
    const idbNewer = !!lsSavedAt && snap.savedAt > lsSavedAt
    if (isState(parsed) && (lsBroken || idbNewer)) {
      if (lsRaw && !lsBroken) {
        // Never silently drop the other copy: keep it under a recovery key.
        try {
          localStorage.setItem(`${KEY}:antes-recuperar:${Date.now()}`, lsRaw)
        } catch {
          /* best effort */
        }
      }
      state = normalize(parsed)
      if (issue?.kind === 'corrupt') issue = null // the damaged copy stays under its recovery key
      try {
        localStorage.setItem(KEY, snap.json)
        localStorage.setItem(SAVED_AT_KEY, snap.savedAt)
      } catch {
        /* mirror only */
      }
      listeners.forEach((l) => l())
      return 'recovered'
    }
  }
  if (issue?.kind === 'corrupt') return 'in-sync' // don't overwrite the IndexedDB copy with an empty state
  const savedAt = lsSavedAt ?? new Date().toISOString()
  await writeSnapshot({ savedAt, json: JSON.stringify(state) })
  return 'migrated'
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

function subscribe(l: () => void) {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}

export function useAppState(): State {
  return useSyncExternalStore(subscribe, () => state)
}

export function useStorageIssue(): StorageIssue | null {
  return useSyncExternalStore(subscribe, () => issue)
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
  update((s) => ({
    ...s,
    meds: s.meds.filter((m) => m.id !== id),
    logs: s.logs.filter((l) => l.medId !== id),
    stockEvents: (s.stockEvents ?? []).filter((e) => e.medId !== id),
  }))
}

function patchMed(id: string, fn: (m: Medication) => Medication, s: State): Medication[] {
  return s.meds.map((m) => (m.id === id ? fn(m) : m))
}

function stockEvent(s: State, medId: string, delta: number, reason: StockEvent['reason'], stockAfter: number): StockEvent[] {
  const ev: StockEvent = { id: uid(), medId, at: new Date().toISOString(), delta, reason, stockAfter }
  return [ev, ...(s.stockEvents ?? [])].slice(0, 2000)
}

export function setStock(id: string, stock: number) {
  update((s) => {
    const med = s.meds.find((m) => m.id === id)
    if (!med) return s
    const next = Math.max(0, stock)
    return {
      ...s,
      meds: patchMed(id, (m) => ({ ...m, stock: next }), s),
      stockEvents: stockEvent(s, id, next - med.stock, 'ajuste', next),
    }
  })
}

/** Records a price. If it was bought, the units are added to stock. */
export function addPrice(medId: string, rec: Omit<PriceRecord, 'id' | 'date'>) {
  const full: PriceRecord = { ...rec, id: uid(), date: new Date().toISOString() }
  update((s) => {
    const med = s.meds.find((m) => m.id === medId)
    if (!med) return s
    return {
      ...s,
      meds: patchMed(medId, (m) => ({ ...m, prices: [full, ...m.prices], stock: rec.bought ? m.stock + rec.units : m.stock }), s),
      stockEvents: rec.bought ? stockEvent(s, medId, rec.units, 'compra', med.stock + rec.units) : s.stockEvents,
    }
  })
}

export function removePrice(medId: string, priceId: string) {
  update((s) => {
    const med = s.meds.find((m) => m.id === medId)
    const rec = med?.prices.find((p) => p.id === priceId)
    if (!med || !rec) return s
    const after = rec.bought ? Math.max(0, med.stock - rec.units) : med.stock
    return {
      ...s,
      meds: patchMed(medId, (m) => ({ ...m, prices: m.prices.filter((p) => p.id !== priceId), stock: after }), s),
      stockEvents: rec.bought ? stockEvent(s, medId, after - med.stock, 'remocao-compra', after) : s.stockEvents,
    }
  })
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

export function setIcms(rate: string) {
  update((s) => ({ ...s, settings: { ...s.settings, icms: rate } }))
}

/** Adds a barcode to a medication (no-op if already there). */
export function addBarcode(medId: string, code: string) {
  const clean = code.replace(/\D/g, '')
  if (!clean) return
  update((s) => ({
    ...s,
    meds: patchMed(medId, (m) => {
      const list = [...new Set([...(m.barcodes ?? []), ...(m.barcode ? [m.barcode] : []), clean])]
      return { ...m, barcodes: list, barcode: m.barcode ?? clean }
    }, s),
  }))
}

export function removeBarcode(medId: string, code: string) {
  update((s) => ({
    ...s,
    meds: patchMed(medId, (m) => {
      const list = [...new Set([...(m.barcodes ?? []), ...(m.barcode ? [m.barcode] : [])])].filter((c) => c !== code)
      return { ...m, barcodes: list, barcode: list[0] }
    }, s),
  }))
}

/** The medication (any profile) that has this barcode, if any. */
export function medByBarcode(code: string): Medication | undefined {
  const clean = code.replace(/\D/g, '')
  return state.meds.find((m) => m.barcode === clean || m.barcodes?.includes(clean))
}

/* ─── Price reports (V0.3) ─────────────────────── */

export function addReport(r: Omit<PriceReport, 'id' | 'createdAt'>) {
  const full: PriceReport = { ...r, id: uid(), createdAt: new Date().toISOString() }
  update((s) => ({ ...s, reports: [full, ...(s.reports ?? [])] }))
}

export function removeReport(id: string) {
  update((s) => ({ ...s, reports: (s.reports ?? []).filter((r) => r.id !== id) }))
}

/** Keeps only the first 5 digits of a CEP (the region), or clears it. */
export function setCep(cep: string) {
  const d = cep.replace(/\D/g, '').slice(0, 5)
  update((s) => ({ ...s, settings: { ...s.settings, cep: d.length === 5 ? d : undefined } }))
}

export function setIcsPrivate(on: boolean) {
  update((s) => ({ ...s, settings: { ...s.settings, icsPrivate: on } }))
}

export function setNotify(on: boolean) {
  update((s) => ({ ...s, settings: { ...s.settings, notify: on } }))
}

export function exportData(): string {
  return JSON.stringify(state, null, 2)
}

/**
 * Replaces all data with a backup. The current data is kept under a recovery key first,
 * so a wrong file can be undone. Returns false (and changes nothing) if the file isn't a valid backup.
 */
export function importData(json: string): boolean {
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    return false
  }
  if (!isState(parsed) || !isValidBackup(parsed)) return false
  try {
    localStorage.setItem(`${KEY}:antes-importar:${Date.now()}`, JSON.stringify(state))
  } catch {
    /* best effort */
  }
  if (issue?.kind === 'corrupt') issue = null
  commit(normalize(parsed))
  return true
}

/** Deeper check than isState: every medication and log has the fields the app relies on. */
export function isValidBackup(s: State): boolean {
  const ids = new Set(s.profiles.map((p) => p?.id))
  return (
    s.profiles.every((p) => typeof p?.id === 'string' && typeof p.name === 'string') &&
    s.meds.every(
      (m) =>
        typeof m?.id === 'string' &&
        typeof m.name === 'string' &&
        ids.has(m.profileId) &&
        typeof m.dosePerTake === 'number' &&
        typeof m.stock === 'number' &&
        Array.isArray(m.times),
    ) &&
    s.logs.every((l) => typeof l?.medId === 'string' && typeof l.date === 'string' && typeof l.time === 'string') &&
    (s.reports === undefined ||
      (Array.isArray(s.reports) &&
        s.reports.every((r) => typeof r?.catalogId === 'string' && Number.isInteger(r.priceCents) && r.priceCents >= 0 && r.units > 0)))
  )
}

/** For tests. */
export function _reset(s?: State) {
  commit(s ?? fresh())
}
