import { useSyncExternalStore } from 'react'
import { dateKey } from './calc'
import type { DoseLog, Medication, PriceRecord, PriceReport, Profile, State, StockEvent } from './types'
import { codecActive, deleteDatabase, readSnapshot, requestPersistence, saveCopy, VaultLockedError, writeSnapshot } from './persist'

/*
 * All data lives on this device (IndexedDB, mirrored to localStorage). Nothing is sent anywhere.
 * When accounts arrive (Supabase), this module is the one place to change.
 */

export const KEY = 'dosecerta:v1'
const SAVED_AT_KEY = 'dosecerta:v1:salvo-em'
/** Revision counter (V0.4): +1 on every save; lets tabs and the two copies tell which is newer. */
const REV_KEY = 'dosecerta:v1:rev'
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
  /** conflict: two different copies were found; the newer is in use and the other was kept (V0.4).
   *  cofre: encrypted native storage couldn't be opened (key missing) — nothing is written (V0.5). */
  kind: 'corrupt' | 'unavailable' | 'save-failed' | 'conflict' | 'cofre'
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

function readRev(): number {
  try {
    const n = Number(localStorage.getItem(REV_KEY))
    return Number.isInteger(n) && n > 0 ? n : 0
  } catch {
    return 0
  }
}

let state: State = load()
let rev = readRev()
const listeners = new Set<() => void>()

let idbReady = false
/** False until initPersistence has reconciled the two copies. Changes made before are queued. */
let ready = false
let pending: Array<(s: State) => State> = []

export function isReady(): boolean {
  return ready
}

function commit(next: State) {
  state = next
  // Never write over encrypted data we couldn't open.
  if (issue?.kind === 'cofre') {
    listeners.forEach((l) => l())
    return
  }
  // Don't overwrite data we couldn't read until the person has seen the warning.
  if (issue?.kind !== 'corrupt' || issue.backupKey) {
    const json = JSON.stringify(state)
    const savedAt = new Date().toISOString()
    rev = Math.max(rev, readRev()) + 1
    // With encrypted native storage there is no plaintext mirror; the revision counter isn't sensitive.
    const mirror = !codecActive()
    let lsOk = true
    try {
      if (mirror) {
        localStorage.setItem(KEY, json)
        localStorage.setItem(SAVED_AT_KEY, savedAt)
      }
      localStorage.setItem(REV_KEY, String(rev))
    } catch {
      // Audit HIGH-02: only the plaintext mirror counts as a saved copy. With encrypted storage the
      // mirror is deliberately absent, so a localStorage failure here says nothing about the data.
      lsOk = false
    }
    // The localStorage mirror is a real second copy only when it holds the data (no encryption).
    const mirrorSaved = mirror && lsOk
    if (idbReady) {
      writeSnapshot({ savedAt, json, rev }).then((ok) => {
        // Audit HIGH-02: with encrypted storage the sealed IndexedDB write is the ONLY copy, so its
        // failure is always reported — it was previously hidden because lsOk stayed true.
        if (!ok && !mirrorSaved) setIssue({ kind: 'save-failed' })
        else if (issue?.kind === 'save-failed') setIssue(null) // saved in at least one real copy
      })
    } else if (!mirror) {
      // Audit HIGH-02: encrypted storage but IndexedDB never became usable — nothing was persisted.
      issue = { kind: 'save-failed' }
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

/** True if a state holds anything worth keeping (not just the automatic empty profile). */
function hasContent(x: State): boolean {
  return x.meds.length > 0 || x.logs.length > 0 || (x.reports?.length ?? 0) > 0 || x.profiles.length > 1
}

function parseState(json: string): State | null {
  try {
    const p = JSON.parse(json)
    return isState(p) ? p : null
  } catch {
    return null
  }
}

/**
 * Called once at start-up, before the app accepts changes: reconciles IndexedDB and localStorage,
 * keeping the other copy whenever they differ, and asks for persistent storage.
 * Safe without IndexedDB — the app keeps using localStorage.
 */
export async function initPersistence(): Promise<'migrated' | 'recovered' | 'in-sync' | 'unavailable'> {
  try {
    return await reconcile()
  } finally {
    ready = true
    const queued = pending
    pending = []
    for (const fn of queued) update(fn)
    listeners.forEach((l) => l())
  }
}

async function reconcile(): Promise<'migrated' | 'recovered' | 'in-sync' | 'unavailable'> {
  requestPersistence()
  if (codecActive()) return reconcileVault()
  let snap
  try {
    // Some browsers (private modes, broken profiles) never answer: don't keep the app waiting.
    snap = await Promise.race([
      readSnapshot(),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 4000)),
    ])
  } catch {
    return 'unavailable'
  }
  idbReady = true
  let lsRaw: string | null = null
  let lsSavedAt: string | null = null
  try {
    lsRaw = localStorage.getItem(KEY)
    lsSavedAt = localStorage.getItem(SAVED_AT_KEY)
  } catch {
    /* unavailable */
  }
  const lsUsable = !!lsRaw && issue?.kind !== 'corrupt' && issue?.kind !== 'unavailable'

  const writeFromLocal = async () => {
    const json = JSON.stringify(state)
    await writeSnapshot({ savedAt: lsSavedAt ?? new Date().toISOString(), json, rev })
  }

  if (!snap) {
    if (!lsUsable) return 'in-sync' // nothing anywhere worth writing (or unreadable: wait for the person)
    await writeFromLocal()
    return 'migrated'
  }

  const idbState = parseState(snap.json)
  if (!idbState) {
    // Unreadable IndexedDB copy: keep it before anything replaces it.
    const kept = await saveCopy('indexeddb-ilegivel', snap.json)
    if (!lsUsable || !kept) return 'in-sync'
    await writeFromLocal()
    issue = { kind: 'conflict' }
    return 'migrated'
  }

  if (lsRaw === snap.json) {
    if ((snap.rev ?? 0) > rev) rev = snap.rev!
    return 'in-sync'
  }

  if (!lsUsable) {
    adoptSnapshot(snap, idbState)
    if (issue?.kind === 'corrupt' || issue?.kind === 'unavailable') issue = null // the damaged copy stays under its recovery key
    return 'recovered'
  }

  // Both readable but different. The newer wins: revision numbers when both have them, otherwise
  // the save time; data written by a version without timestamps counts as newer. The other is kept.
  const lsRev = readRev()
  const idbNewer = snap.rev !== undefined && lsRev > 0 ? snap.rev > lsRev : !!lsSavedAt && snap.savedAt > lsSavedAt
  if (idbNewer) {
    const lsState = parseState(lsRaw!)
    if (lsState && hasContent(lsState)) {
      const kept = await saveCopy('localstorage-conflito', lsRaw!)
      if (!kept) {
        try {
          localStorage.setItem(`${KEY}:antes-recuperar:${Date.now()}`, lsRaw!)
        } catch {
          return 'in-sync' // can't keep the other copy anywhere: change nothing
        }
      }
      issue = { kind: 'conflict' }
    }
    adoptSnapshot(snap, idbState)
    return 'recovered'
  }
  if (hasContent(idbState)) {
    if (!(await saveCopy('indexeddb-conflito', snap.json))) return 'in-sync' // never overwrite without a copy
    issue = { kind: 'conflict' }
  }
  await writeFromLocal()
  return 'migrated'
}

/** Encrypted native storage: the sealed IndexedDB snapshot is the only copy. */
async function reconcileVault(): Promise<'recovered' | 'in-sync' | 'unavailable'> {
  try {
    const snap = await readSnapshot()
    idbReady = true
    if (!snap) return 'in-sync'
    const parsed = parseState(snap.json)
    if (!parsed) {
      issue = { kind: 'cofre' }
      return 'unavailable'
    }
    state = normalize(parsed)
    rev = Math.max(snap.rev ?? 0, rev)
    listeners.forEach((l) => l())
    return 'recovered'
  } catch (e) {
    if (e instanceof VaultLockedError) {
      idbReady = true
      issue = { kind: 'cofre' }
    }
    return 'unavailable'
  }
}

function adoptSnapshot(snap: { json: string; savedAt: string; rev?: number }, parsed: State) {
  state = normalize(parsed)
  rev = Math.max(snap.rev ?? 0, rev)
  if (codecActive()) {
    listeners.forEach((l) => l())
    return
  }
  try {
    localStorage.setItem(KEY, snap.json)
    localStorage.setItem(SAVED_AT_KEY, snap.savedAt)
    localStorage.setItem(REV_KEY, String(rev))
  } catch {
    /* mirror only */
  }
  listeners.forEach((l) => l())
}

function update(fn: (s: State) => State) {
  if (!ready) {
    pending.push(fn)
    return
  }
  // Another tab saved since we last read: start from its data, so its change isn't overwritten.
  const lsRev = readRev()
  if (lsRev > rev && issue?.kind !== 'corrupt') {
    const other = readOtherTab()
    if (other) {
      state = other
      rev = lsRev
    }
  }
  commit(fn(state))
}

/** The data another tab saved, or null if it can't be read (then this tab's data is kept). */
function readOtherTab(): State | null {
  try {
    const raw = localStorage.getItem(KEY)
    const parsed = raw ? parseState(raw) : null
    return parsed ? normalize(parsed) : null
  } catch {
    return null
  }
}

// Keep several open tabs in sync.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === KEY || e.key === REV_KEY) {
      const other = readOtherTab()
      if (!other) return
      state = other
      rev = Math.max(rev, readRev())
      listeners.forEach((l) => l())
    }
  })
}

export function getState(): State {
  return state
}

export function subscribe(l: () => void) {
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
  const meds = activeMeds(s)
  return s.activeProfileId === 'all' ? meds : meds.filter((m) => m.profileId === s.activeProfileId)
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

/** Largest values the app accepts — anything above is almost certainly a typing mistake. */
export const LIMITS = { dose: 1000, stock: 100_000, units: 100_000, price: 1_000_000 }

/** Rounds away floating-point noise from fractional doses (0,1 + 0,2 mL). */
export function qty(n: number): number {
  return Math.round(n * 1000) / 1000
}

/** A finite number within [min, max]. */
export function validNumber(n: unknown, min: number, max: number): n is number {
  return typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max
}

/** Medications not archived (what today's schedule, alerts and calendar use). */
export function activeMeds(s: State): Medication[] {
  return s.meds.filter((m) => !m.archivedAt)
}

/** Fields that identify the medicine. If any changes, a catalogue link may no longer be the same presentation. */
export function identityChanged(a: Medication, b: Medication): boolean {
  const norm = (x?: string) => (x ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
  return norm(a.activeIngredient) !== norm(b.activeIngredient) || norm(a.strength) !== norm(b.strength) || a.unit !== b.unit
}

export function saveMed(med: Medication) {
  update((s) => {
    const prev = s.meds.find((m) => m.id === med.id)
    const next: Medication = { ...med, stock: qty(med.stock) }
    // Keep the catalogue link only while ingredient, strength and unit still match what was linked.
    if (prev?.catalogo && next.catalogo?.id === prev.catalogo.id && identityChanged(prev, next)) next.catalogo = undefined
    let events = s.stockEvents
    if (!prev) {
      if (next.stock !== 0) events = ledger(s, next.id, next.stock, 'inicial', 0)
    } else if (prev.stock !== next.stock) {
      events = ledger(s, next.id, qty(next.stock - prev.stock), 'edicao', prev.stock)
    }
    const settings = prev || s.settings.onboarded ? s.settings : { ...s.settings, onboarded: true }
    return { ...s, settings, meds: prev ? s.meds.map((m) => (m.id === med.id ? next : m)) : [...s.meds, next], stockEvents: events }
  })
}

/** Ends a treatment without deleting anything: history, purchases and spending stay. */
export function archiveMed(id: string, archived = true) {
  update((s) => ({ ...s, meds: patchMed(id, (m) => ({ ...m, archivedAt: archived ? new Date().toISOString() : undefined }), s) }))
}

/** Deletes a medication and its history. The UI offers archiving first. */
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

const MAX_EVENTS = 20_000

/** Appends one ledger entry (newest first). */
function ledger(
  s: State,
  medId: string,
  delta: number,
  reason: StockEvent['reason'],
  stockBefore: number,
  extra: Partial<Pick<StockEvent, 'doseLogId' | 'priceId' | 'legado'>> = {},
): StockEvent[] {
  const ev: StockEvent = { id: uid(), medId, at: new Date().toISOString(), delta: qty(delta), reason, stockBefore, stockAfter: qty(stockBefore + delta), ...extra }
  return [ev, ...(s.stockEvents ?? [])].slice(0, MAX_EVENTS)
}

/** Sets the counted stock. Invalid numbers are ignored. */
export function setStock(id: string, stock: number) {
  if (!validNumber(stock, 0, LIMITS.stock)) return
  update((s) => {
    const med = s.meds.find((m) => m.id === id)
    if (!med) return s
    const next = qty(stock)
    if (next === med.stock) return s
    return { ...s, meds: patchMed(id, (m) => ({ ...m, stock: next }), s), stockEvents: ledger(s, id, next - med.stock, 'ajuste', med.stock) }
  })
}

/** Removes lost/damaged or expired units. Never takes stock below zero. */
export function discardStock(id: string, units: number, reason: 'perda' | 'vencido') {
  if (!validNumber(units, 0, LIMITS.units) || units === 0) return
  update((s) => {
    const med = s.meds.find((m) => m.id === id)
    if (!med) return s
    const removed = Math.min(med.stock, qty(units))
    if (removed <= 0) return s
    return { ...s, meds: patchMed(id, (m) => ({ ...m, stock: qty(m.stock - removed) }), s), stockEvents: ledger(s, id, -removed, reason, med.stock) }
  })
}

/** Records a price. If it was bought, the units are added to stock. */
export function addPrice(medId: string, rec: Omit<PriceRecord, 'id' | 'date'>) {
  if (!validNumber(rec.units, 0, LIMITS.units) || rec.units <= 0 || !validNumber(rec.price, 0, LIMITS.price)) return
  const full: PriceRecord = { ...rec, id: uid(), date: new Date().toISOString() }
  update((s) => {
    const med = s.meds.find((m) => m.id === medId)
    if (!med) return s
    return {
      ...s,
      meds: patchMed(medId, (m) => ({ ...m, prices: [full, ...m.prices], stock: rec.bought ? qty(m.stock + rec.units) : m.stock }), s),
      stockEvents: rec.bought ? ledger(s, medId, rec.units, 'compra', med.stock, { priceId: full.id }) : s.stockEvents,
    }
  })
}

export function removePrice(medId: string, priceId: string) {
  update((s) => {
    const med = s.meds.find((m) => m.id === medId)
    const rec = med?.prices.find((p) => p.id === priceId)
    if (!med || !rec) return s
    const after = rec.bought ? qty(Math.max(0, med.stock - rec.units)) : med.stock
    return {
      ...s,
      meds: patchMed(medId, (m) => ({ ...m, prices: m.prices.filter((p) => p.id !== priceId), stock: after }), s),
      stockEvents: rec.bought ? ledger(s, medId, after - med.stock, 'remocao-compra', med.stock, { priceId }) : s.stockEvents,
    }
  })
}

/* ─── Doses ────────────────────────────────────── */

/** Dose history kept for two years (enough for adherence and spending history). */
const KEEP_LOG_DAYS = 730

/**
 * Mark a scheduled dose taken (removes it from stock) or skipped (stock unchanged).
 * The log stores the prescribed quantity and what was actually removed, so undo is exact
 * even if the prescription changes later or stock was short.
 */
export function logDose(medId: string, date: string, time: string, status: DoseLog['status']) {
  update((s) => {
    if (s.logs.some((l) => l.medId === medId && l.date === date && l.time === time)) return s
    const med = s.meds.find((m) => m.id === medId)
    if (!med) return s
    const cutoff = dateKey(new Date(Date.now() - KEEP_LOG_DAYS * 86_400_000))
    const deducted = status === 'taken' ? qty(Math.min(med.stock, med.dosePerTake)) : 0
    const log: DoseLog = { id: uid(), medId, date, time, status, at: new Date().toISOString(), dose: med.dosePerTake, deducted }
    return {
      ...s,
      logs: [...s.logs.filter((l) => l.date >= cutoff), log],
      meds: deducted > 0 ? patchMed(medId, (m) => ({ ...m, stock: qty(m.stock - deducted) }), s) : s.meds,
      stockEvents: status === 'taken' ? ledger(s, medId, -deducted, 'dose', med.stock, { doseLogId: log.id }) : s.stockEvents,
    }
  })
}

/**
 * How much undoing this log puts back. V0.4+ logs: exactly what was removed.
 *
 * Audit MEDIUM-02: logs from before V0.4 did not record what was removed. Using the CURRENT dose was
 * wrong when the dose changed since, or when stock was 0 at the time (nothing was removed, yet undo
 * added units). The amount is unknown, so stock is left unchanged and the person is asked to check it.
 */
export function undoAmount(log: DoseLog, _med?: Medication): number {
  if (log.status !== 'taken') return 0
  if (typeof log.deducted === 'number') return log.deducted
  return 0
}

/** True when undoing this log cannot restore stock exactly (taken dose recorded before V0.4). */
export function isLegacyTaken(log: DoseLog): boolean {
  return log.status === 'taken' && typeof log.deducted !== 'number'
}

/**
 * Undo a taken/skipped mark; a taken dose puts back exactly what it removed.
 * Returns 'estoque-nao-alterado' for a pre-V0.4 taken dose (stock left unchanged — see undoAmount),
 * so the screen can ask the person to check the stock; 'ok' otherwise; null if nothing to undo.
 */
export function undoDose(medId: string, date: string, time: string): 'ok' | 'estoque-nao-alterado' | null {
  const found = state.logs.find((l) => l.medId === medId && l.date === date && l.time === time)
  update((s) => {
    const log = s.logs.find((l) => l.medId === medId && l.date === date && l.time === time)
    const med = s.meds.find((m) => m.id === medId)
    if (!log || !med) return s
    const back = undoAmount(log, med)
    return {
      ...s,
      logs: s.logs.filter((l) => l !== log),
      meds: back > 0 ? patchMed(medId, (m) => ({ ...m, stock: qty(m.stock + back) }), s) : s.meds,
      stockEvents: log.status === 'taken' ? ledger(s, medId, back, 'dose-desfeita', med.stock, { doseLogId: log.id, ...(isLegacyTaken(log) ? { legado: true } : {}) }) : s.stockEvents,
    }
  })
  if (!found) return null
  return isLegacyTaken(found) ? 'estoque-nao-alterado' : 'ok'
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

export function setNotifyPrivate(on: boolean) {
  update((s) => ({ ...s, settings: { ...s.settings, notifyPrivate: on } }))
}

export function setAppLock(on: boolean) {
  update((s) => ({ ...s, settings: { ...s.settings, appLock: on } }))
}

export function setOnboarded() {
  update((s) => ({ ...s, settings: { ...s.settings, onboarded: true } }))
}

export function setNotify(on: boolean) {
  update((s) => ({ ...s, settings: { ...s.settings, notify: on } }))
}

export function exportData(): string {
  return JSON.stringify(state, null, 2)
}

/** Remembers when the last backup was made (for the reminder). */
export function markBackup() {
  update((s) => ({ ...s, settings: { ...s.settings, lastBackupAt: new Date().toISOString(), backupSnoozeUntil: undefined } }))
}

export function snoozeBackupReminder(days = 7) {
  update((s) => ({ ...s, settings: { ...s.settings, backupSnoozeUntil: new Date(Date.now() + days * 86_400_000).toISOString() } }))
}

/** Remind when there is something to lose and no backup in 30 days (unless snoozed). */
export function backupDue(s: State, now = new Date()): boolean {
  if (s.meds.length === 0) return false
  if (s.settings.backupSnoozeUntil && s.settings.backupSnoozeUntil > now.toISOString()) return false
  const last = s.settings.lastBackupAt
  return !last || now.getTime() - new Date(last).getTime() > 30 * 86_400_000
}

export interface BackupSummary {
  profiles: number
  meds: number
  doses: number
  purchases: number
}

/** Parses and fully validates backup content. Returns the data or null — never changes anything. */
export function parseBackup(json: string): { state: State; summary: BackupSummary } | null {
  let parsed: unknown
  try {
    parsed = JSON.parse(json)
  } catch {
    return null
  }
  if (!isState(parsed) || !isValidBackup(parsed)) return null
  const st = normalize(parsed)
  return {
    state: st,
    summary: {
      profiles: st.profiles.length,
      meds: st.meds.length,
      doses: st.logs.filter((l) => l.status === 'taken').length,
      purchases: st.meds.reduce((n, m) => n + m.prices.filter((p) => p.bought).length, 0),
    },
  }
}

/**
 * Replaces all data with a backup. The current data is kept as a recovery copy first
 * (IndexedDB, or localStorage if that fails); if it can't be kept anywhere, nothing is replaced.
 * Returns false (and changes nothing) if the content isn't a valid backup.
 */
export async function importData(json: string): Promise<boolean> {
  const parsed = parseBackup(json)
  if (!parsed) return false
  const current = JSON.stringify(state)
  if (hasContent(state)) {
    let kept = idbReady && (await saveCopy('antes-restaurar', current))
    if (!kept && !codecActive()) {
      try {
        localStorage.setItem(`${KEY}:antes-importar:${Date.now()}`, current)
        kept = true
      } catch {
        /* no room */
      }
    }
    if (!kept) return false
  }
  // Restoring a backup is the recovery path when encrypted storage can't be opened: the caller
  // (vault.ts) has already kept the unreadable sealed data and started a new key.
  if (issue?.kind === 'corrupt' || issue?.kind === 'conflict' || issue?.kind === 'cofre') issue = null
  ready = true
  commit(parsed.state)
  return true
}

/** Recovery copies kept in localStorage (older versions and fallbacks). */
export function localRecoveryCopies(): { key: string; reason: string; savedAt: string; json: string }[] {
  const out: { key: string; reason: string; savedAt: string; json: string }[] = []
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      const m = k?.match(/^dosecerta:v1:(recuperacao|antes-importar|antes-recuperar):(\d+)$/)
      if (!k || !m) continue
      out.push({ key: k, reason: m[1], savedAt: new Date(Number(m[2])).toISOString(), json: localStorage.getItem(k) ?? '' })
    }
  } catch {
    /* unavailable */
  }
  return out.sort((a, b) => b.savedAt.localeCompare(a.savedAt))
}

export function removeLocalCopy(key: string) {
  try {
    if (key.startsWith(`${KEY}:`) && key !== KEY && key !== SAVED_AT_KEY && key !== REV_KEY) localStorage.removeItem(key)
  } catch {
    /* ignore */
  }
}

/**
 * Deletes ALL DoseCerta data on this device: personal data, recovery copies, settings and the
 * downloaded catalogue cache. Cannot be undone. The caller offers a backup first.
 */
/** After the person chose to start over with a new key (encrypted storage), allow writing again. */
export function resolveVaultIssue() {
  if (issue?.kind === 'cofre') {
    issue = null
    listeners.forEach((l) => l())
  }
}

const deleteHooks: Array<() => Promise<void>> = []
/** Lets the native vault remove its device key when everything is deleted. */
export function onDeleteAll(fn: () => Promise<void>) {
  deleteHooks.push(fn)
}

export async function deleteAllData(): Promise<boolean> {
  let ok = true
  for (const h of deleteHooks) {
    try {
      await h()
    } catch {
      ok = false
    }
  }
  try {
    const keys: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (k && k.startsWith('dosecerta')) keys.push(k)
    }
    keys.forEach((k) => localStorage.removeItem(k))
  } catch {
    ok = false
  }
  if (!(await deleteDatabase())) ok = false
  try {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase('dosecerta') // public catalogue cache
      req.onsuccess = req.onerror = req.onblocked = () => resolve()
    })
  } catch {
    /* not available */
  }
  try {
    // Downloaded catalogue files (public data, but part of "everything DoseCerta saved").
    for (const k of await caches.keys()) if (k.startsWith('dosecerta-catalogo-')) await caches.delete(k)
  } catch {
    /* Cache Storage not available */
  }
  state = fresh()
  rev = 0
  issue = null
  listeners.forEach((l) => l())
  return ok
}

/** Deeper check than isState: every record has the fields the app relies on, with finite, sane numbers. */
export function isValidBackup(s: State): boolean {
  const ids = new Set(s.profiles.map((p) => p?.id))
  const medIds = new Set(s.meds.map((m) => m?.id))
  const isDay = (d: unknown) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)
  const isTime = (t: unknown) => typeof t === 'string' && /^\d{2}:\d{2}$/.test(t)
  const optNum = (n: unknown, min: number, max: number) => n === undefined || validNumber(n, min, max)
  return (
    s.profiles.every((p) => typeof p?.id === 'string' && typeof p.name === 'string') &&
    (s.activeProfileId === 'all' || ids.has(s.activeProfileId)) &&
    medIds.size === s.meds.length &&
    s.meds.every(
      (m) =>
        typeof m?.id === 'string' &&
        typeof m.name === 'string' &&
        ids.has(m.profileId) &&
        validNumber(m.dosePerTake, 0.0001, LIMITS.dose) &&
        validNumber(m.stock, 0, LIMITS.stock) &&
        Array.isArray(m.times) &&
        m.times.every(isTime) &&
        (m.daysOfWeek === undefined || (Array.isArray(m.daysOfWeek) && m.daysOfWeek.every((d) => Number.isInteger(d) && d >= 0 && d <= 6))) &&
        (m.startDate === undefined || isDay(m.startDate)) &&
        (m.endDate === undefined || isDay(m.endDate)) &&
        optNum(m.refillDays, 0, 365) &&
        optNum(m.packageSize, 0, LIMITS.units) &&
        (m.prices === undefined ||
          (Array.isArray(m.prices) && m.prices.every((p) => typeof p?.id === 'string' && validNumber(p.price, 0, LIMITS.price) && validNumber(p.units, 0, LIMITS.units)))),
    ) &&
    s.logs.every(
      (l) =>
        typeof l?.medId === 'string' &&
        isDay(l.date) &&
        isTime(l.time) &&
        (l.status === 'taken' || l.status === 'skipped') &&
        optNum(l.deducted, 0, LIMITS.dose) &&
        optNum(l.dose, 0, LIMITS.dose),
    ) &&
    (s.stockEvents === undefined ||
      (Array.isArray(s.stockEvents) &&
        s.stockEvents.every((e) => typeof e?.medId === 'string' && Number.isFinite(e.delta) && Number.isFinite(e.stockAfter) && typeof e.reason === 'string'))) &&
    (s.reports === undefined ||
      (Array.isArray(s.reports) &&
        s.reports.every((r) => typeof r?.catalogId === 'string' && Number.isInteger(r.priceCents) && r.priceCents >= 0 && validNumber(r.units, 0.0001, LIMITS.units))))
  )
}

/** For tests. */
export function _reset(s?: State) {
  ready = true
  commit(s ?? fresh())
}
