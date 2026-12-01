import type { DoseLog, Medication, UnitKind } from './types'

const pad = (n: number) => String(n).padStart(2, '0')

export function dateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate())
}

export function addDays(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n)
}

export function daysBetween(a: Date, b: Date): number {
  return Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / 86_400_000)
}

export function at(day: Date, time: string): Date {
  const [h, m] = time.split(':').map(Number)
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m)
}

/** Is the treatment active on this day (start/end dates) and scheduled for this weekday? */
export function takesOn(med: Medication, day: Date): boolean {
  const key = dateKey(day)
  if (med.startDate && key < med.startDate) return false
  if (med.endDate && key > med.endDate) return false
  return med.daysOfWeek.length === 0 || med.daysOfWeek.includes(day.getDay())
}

export function parseDay(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y, m - 1, d)
}

/** Treatment finished (end date before today). */
export function isFinished(med: Medication, now = new Date()): boolean {
  return !!med.endDate && med.endDate < dateKey(now)
}

/**
 * Units the prescribed schedule uses from now until `until` (inclusive), not counting doses already
 * logged today. Used for "how much do I need to buy" — it reads the schedule, never changes it.
 */
export function unitsNeeded(med: Medication, logs: DoseLog[], until: Date, now = new Date()): number {
  const handled = new Set(logs.filter((l) => l.medId === med.id && l.date === dateKey(now)).map((l) => l.time))
  let total = 0
  const days = Math.min(daysBetween(now, until), 3650)
  for (let i = 0; i <= days; i++) {
    const day = addDays(now, i)
    if (!takesOn(med, day)) continue
    for (const t of med.times) if (!(i === 0 && handled.has(t))) total += med.dosePerTake
  }
  return total
}

/** Average units used per day. */
export function dailyUnits(med: Medication): number {
  const perDay = med.dosePerTake * med.times.length
  return med.daysOfWeek.length ? (perDay * med.daysOfWeek.length) / 7 : perDay
}

export interface StockForecast {
  /** When the next dose can no longer be covered by the stock on hand. null = not within 2 years / no schedule. */
  runOutAt: Date | null
  /** Whole days until runOutAt (0 = today). Infinity when runOutAt is null. */
  daysLeft: number
  /** Last day to buy to keep the warning margin (never before today). */
  buyBy: Date | null
  status: 'ok' | 'low' | 'out'
  /** Temporary treatment whose remaining doses are all covered by the stock. */
  coversUntilEnd?: boolean
}

/**
 * Walks the schedule forward from now, taking one dose at a time from the stock.
 * Today's doses that are already logged (taken or skipped) are not counted again;
 * today's unlogged doses — even late ones — are assumed to still be taken.
 */
export function forecast(med: Medication, logs: DoseLog[], now = new Date()): StockForecast {
  if (med.dosePerTake <= 0 || med.times.length === 0 || isFinished(med, now)) {
    return { runOutAt: null, daysLeft: Infinity, buyBy: null, status: 'ok' }
  }
  const lastDay = med.endDate ? parseDay(med.endDate) : null
  if (lastDay && unitsNeeded(med, logs, lastDay, now) <= med.stock) {
    return { runOutAt: null, daysLeft: Infinity, buyBy: null, status: 'ok', coversUntilEnd: true }
  }
  // Not enough for one dose: "out" only if a dose is due today; a treatment that starts later
  // runs out at its first scheduled dose (handled by the loop below).
  const today = dateKey(now)
  const handled = new Set(
    logs.filter((l) => l.medId === med.id && l.date === today).map((l) => l.time),
  )
  const times = [...med.times].sort()
  let stock = med.stock
  let runOutAt: Date | null = null

  outer: for (let i = 0; i < 731; i++) {
    const day = addDays(now, i)
    if (lastDay && day > lastDay) break
    if (!takesOn(med, day)) continue
    for (const t of times) {
      if (i === 0 && handled.has(t)) continue
      if (stock < med.dosePerTake) {
        runOutAt = at(day, t)
        break outer
      }
      stock = Math.round((stock - med.dosePerTake) * 1000) / 1000
    }
  }

  if (!runOutAt) return { runOutAt: null, daysLeft: Infinity, buyBy: null, status: 'ok' }
  const daysLeft = Math.max(0, daysBetween(now, runOutAt))
  if (med.stock < med.dosePerTake && daysLeft === 0) return { runOutAt, daysLeft: 0, buyBy: startOfDay(now), status: 'out' }
  const buyByRaw = addDays(runOutAt, -med.refillDays)
  const buyBy = buyByRaw < startOfDay(now) ? startOfDay(now) : startOfDay(buyByRaw)
  return { runOutAt, daysLeft, buyBy, status: daysLeft <= med.refillDays ? 'low' : 'ok' }
}

export type SlotStatus = 'taken' | 'skipped' | 'late' | 'now' | 'upcoming'

export interface Slot {
  med: Medication
  time: string
  date: string
  when: Date
  status: SlotStatus
}

/** Every scheduled dose for a day, sorted by time. "now" = within 30 min either side; "late" = more than 30 min past. */
export function scheduleFor(meds: Medication[], logs: DoseLog[], day: Date, now = new Date()): Slot[] {
  const key = dateKey(day)
  const slots: Slot[] = []
  for (const med of meds) {
    if (!takesOn(med, day)) continue
    for (const time of med.times) {
      const when = at(day, time)
      const log = logs.find((l) => l.medId === med.id && l.date === key && l.time === time)
      let status: SlotStatus
      if (log) status = log.status
      else {
        const diff = (now.getTime() - when.getTime()) / 60_000
        status = diff > 30 ? 'late' : diff >= -30 ? 'now' : 'upcoming'
      }
      slots.push({ med, time, date: key, when, status })
    }
  }
  return slots.sort((a, b) => a.when.getTime() - b.when.getTime() || a.med.name.localeCompare(b.med.name))
}

const UNITS: Record<UnitKind, [string, string]> = {
  comprimido: ['comprimido', 'comprimidos'],
  capsula: ['cápsula', 'cápsulas'],
  seringa: ['seringa', 'seringas'],
  ml: ['mL', 'mL'],
  gota: ['gota', 'gotas'],
  sache: ['sachê', 'sachês'],
  aplicacao: ['aplicação', 'aplicações'],
  ampola: ['ampola', 'ampolas'],
  frasco: ['frasco', 'frascos'],
  dose: ['dose', 'doses'],
  adesivo: ['adesivo', 'adesivos'],
  caneta: ['caneta', 'canetas'],
  unidade: ['unidade', 'unidades'],
}
export const UNIT_OPTIONS = Object.entries(UNITS).map(([k, v]) => ({ value: k as UnitKind, label: v[1] }))

export function units(n: number, unit: UnitKind): string {
  const [one, many] = UNITS[unit]
  return `${fmtNumber(n)} ${n === 1 ? one : many}`
}
export function unitName(unit: UnitKind, n = 2): string {
  return UNITS[unit][n === 1 ? 0 : 1]
}

export function fmtNumber(n: number): string {
  return n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })
}
export function fmtMoney(n: number): string {
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}
export function fmtDay(d: Date, now = new Date()): string {
  const diff = daysBetween(now, d)
  if (diff === 0) return 'hoje'
  if (diff === 1) return 'amanhã'
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })
}

export const WEEKDAYS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

/** Lower-case, accents removed — for search. */
export function norm(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

export function unitPrice(p: { price: number; units: number }): number {
  return p.units > 0 ? p.price / p.units : Infinity
}

/** Every barcode stored on a medication (old single field + list), without duplicates. */
export function barcodesOf(m: { barcode?: string; barcodes?: string[] }): string[] {
  return [...new Set([...(m.barcodes ?? []), ...(m.barcode ? [m.barcode] : [])])]
}

/**
 * Parses a quantity typed by a person: "1", "1,5" or "1.5". Returns null for anything else
 * (empty, negative signs, letters, thousands separators, Infinity/NaN).
 */
export function parseQty(v: string): number | null {
  const t = v.trim()
  if (!/^\d{1,7}([.,]\d{1,4})?$/.test(t)) return null
  const n = Number(t.replace(',', '.'))
  return Number.isFinite(n) ? n : null
}

export type HistoryStatus = 'taken' | 'skipped' | 'missed'

export interface HistoryEntry {
  med: Medication
  date: string
  time: string
  when: Date
  status: HistoryStatus
  /** When it was marked (taken/skipped). */
  at?: string
}

/**
 * Past scheduled doses between `fromDay` and now, newest first: taken, skipped, or "missed"
 * (scheduled, more than `graceMinutes` ago, never marked). Only counts doses after the medication
 * was added to the app and inside its start/end dates — the app can't know about earlier ones.
 * Purely a record; it never suggests what to do about a missed dose.
 */
export function doseHistory(meds: Medication[], logs: DoseLog[], fromDay: Date, now = new Date(), graceMinutes = 60): HistoryEntry[] {
  const out: HistoryEntry[] = []
  const byKey = new Map(logs.map((l) => [`${l.medId}|${l.date}|${l.time}`, l]))
  for (let day = startOfDay(fromDay); day <= now; day = addDays(day, 1)) {
    const key = dateKey(day)
    for (const med of meds) {
      if (!takesOn(med, day)) continue
      const added = med.createdAt ? new Date(med.createdAt) : null
      for (const time of med.times) {
        const when = at(day, time)
        const log = byKey.get(`${med.id}|${key}|${time}`)
        if (log) {
          out.push({ med, date: key, time, when, status: log.status, at: log.at })
          continue
        }
        if (added && !Number.isNaN(added.getTime()) && when < added) continue
        if ((now.getTime() - when.getTime()) / 60_000 <= graceMinutes) continue
        out.push({ med, date: key, time, when, status: 'missed' })
      }
    }
  }
  return out.sort((a, b) => b.when.getTime() - a.when.getTime() || a.med.name.localeCompare(b.med.name))
}

/** Counts for a period, for a neutral summary ("18 de 20 doses marcadas como tomadas"). */
export function historySummary(h: HistoryEntry[]) {
  return {
    total: h.length,
    taken: h.filter((x) => x.status === 'taken').length,
    skipped: h.filter((x) => x.status === 'skipped').length,
    missed: h.filter((x) => x.status === 'missed').length,
  }
}
