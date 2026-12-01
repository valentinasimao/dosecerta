/*
 * Money is kept in integer centavos everywhere in the price engine: R$ 218,00 = 21800.
 * Only display code converts back to reais.
 */
export type Cents = number

/** "218", "218,00", "1.234,56", "R$ 36,33", 218.5 → centavos. null when not a valid non-negative amount. */
export function toCents(v: string | number | null | undefined): Cents | null {
  if (v == null) return null
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) : null
  let s = v.replace(/R\$|\s/g, '')
  if (!s) return null
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '') // "1.234" = mil duzentos…
  if (!/^\d+(\.\d+)?$/.test(s)) return null
  return Math.round(parseFloat(s) * 100)
}

export function fmtCents(c: Cents): string {
  return (c / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/** Price per unit, rounded to the nearest centavo (display only — totals never use it). */
export function perUnit(packagePrice: Cents, unitsPerPackage: number): Cents | null {
  return unitsPerPackage > 0 ? Math.round(packagePrice / unitsPerPackage) : null
}
