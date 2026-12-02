import { addDays, isFinished, unitsNeeded } from './calc'
import { toCents } from './prices/money'
import type { DoseLog, Medication, PriceRecord } from './types'

/*
 * Estimated medication spending for the next 30 days.
 *
 * Built ONLY from what the person recorded:
 *   - units needed = the prescribed schedule over the next 30 days (unitsNeeded: reads the
 *     schedule, never changes it; respects end dates and weekdays);
 *   - unit cost   = the LAST purchase they recorded as bought ("Registrar compra", bought = true).
 * A medicine without a recorded purchase has no estimate — it is listed as "sem preço registrado",
 * never filled in with a catalogue, CMED or market price. Stock on hand is NOT subtracted: this is
 * what the treatment costs per month, not what to buy now.
 */

export const ESTIMATE_DAYS = 30

export interface MonthlyLine {
  med: Medication
  /** Units the schedule uses in the next 30 days. */
  units: number
  /** From the last recorded purchase; absent when there is none. */
  basis?: { unitCents: number; date: string; store: string }
  /** units × unit cost, in centavos; absent when there is no recorded purchase. */
  cents?: number
}

export interface MonthlyEstimate {
  lines: MonthlyLine[]
  /** Sum of the lines that have a recorded price. */
  totalCents: number
  /** Medicines in use with no recorded purchase (not included in the total). */
  withoutPrice: number
}

/** Last purchase recorded as bought, with a usable price and quantity. */
export function lastPurchase(prices: PriceRecord[]): PriceRecord | undefined {
  return prices
    .filter((p) => p.bought && p.units > 0 && (toCents(p.price) ?? 0) > 0)
    .sort((a, b) => b.date.localeCompare(a.date))[0]
}

export function monthlyEstimate(meds: Medication[], logs: DoseLog[], now = new Date()): MonthlyEstimate {
  const until = addDays(now, ESTIMATE_DAYS - 1)
  const lines: MonthlyLine[] = []
  for (const med of meds) {
    if (isFinished(med, now) || !med.times.length || med.dosePerTake <= 0) continue
    const units = unitsNeeded(med, logs, until, now)
    if (units <= 0) continue
    const p = lastPurchase(med.prices)
    if (!p) {
      lines.push({ med, units })
      continue
    }
    const unitCents = toCents(p.price)! / p.units
    lines.push({ med, units, basis: { unitCents, date: p.date, store: p.store }, cents: Math.round(unitCents * units) })
  }
  lines.sort((a, b) => (b.cents ?? -1) - (a.cents ?? -1))
  return {
    lines,
    totalCents: lines.reduce((t, l) => t + (l.cents ?? 0), 0),
    withoutPrice: lines.filter((l) => l.cents == null).length,
  }
}
