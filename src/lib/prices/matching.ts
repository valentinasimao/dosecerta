import { normalize } from '@/lib/catalog/search'
import type { CatalogItem } from '@/lib/catalog/types'
import type { OfferProduct } from './types'

/*
 * Does an offer's product match the catalogue presentation? The barcode decides when present.
 * Without it, every pharmaceutical attribute must agree. Anything uncertain is never merged
 * with the exact product — it is shown apart as "confira" or dropped.
 */

export type MatchLevel = 'exact' | 'probable' | 'uncertain' | 'different'

export interface MatchResult {
  level: MatchLevel
  /** Same medicine and presentation, but a different pack size — compare per unit only. */
  differentPackage?: boolean
  reasons: string[]
}

const digits = (s?: string) => (s ?? '').replace(/\D/g, '')

/** "40 MG/0,4 ML" → "40mg/0,4ml" ; "1,0 MG" → "1mg" */
export function normStrength(s?: string): string {
  return normalize(s ?? '')
    .replace(/(\d),0+\b/g, '$1')
    .replace(/\s+/g, '')
}

function ingredientSet(list: string[]): string {
  return list
    .flatMap((s) => s.split(/[;+,]| e /))
    .map((s) => normalize(s).trim())
    .filter(Boolean)
    .sort()
    .join('|')
}

export function matchOffer(item: CatalogItem, p: OfferProduct): MatchResult {
  const reasons: string[] = []
  const ean = digits(p.ean)
  const eans = (item.eans ?? []).map(digits)
  if (ean) {
    if (eans.includes(ean) || eans.includes(ean.replace(/^0/, '')) || eans.some((e) => '0' + e === ean)) {
      return { level: 'exact', reasons: ['mesmo código de barras'] }
    }
    // A different barcode is strong evidence of a different presentation (or product).
    reasons.push('código de barras diferente')
  }

  const ap = item.apresentacao
  const checks: [string, boolean | null][] = [
    ['princípio ativo', p.activeIngredient ? ingredientSet([p.activeIngredient]) === ingredientSet(item.substancias) : null],
    ['concentração', p.strength ? normStrength(p.strength) === normStrength(ap.concentracao ?? ap.dosagem) || normStrength(p.strength) === normStrength(ap.dosagem) : null],
    ['forma farmacêutica', p.form && ap.forma ? normalize(p.form).split(' ')[0] === normalize(ap.forma).split(' ')[0] : null],
    ['via', p.route && ap.via ? normalize(p.route) === normalize(ap.via) : null],
    ['fabricante', p.manufacturer && item.laboratorio ? normalize(item.laboratorio).startsWith(normalize(p.manufacturer).split(' ')[0]) : null],
  ]
  const failed = checks.filter(([, ok]) => ok === false).map(([k]) => k)
  const unknown = checks.filter(([, ok]) => ok === null).map(([k]) => k)
  if (failed.length) return { level: 'different', reasons: [...reasons, ...failed.map((k) => `${k} diferente`)] }

  const differentPackage = p.packageQuantity != null && ap.quantidade != null && p.packageQuantity !== ap.quantidade
  // Ingredient + strength + form + manufacturer all confirmed, no barcode conflict → probable.
  const essential = ['princípio ativo', 'concentração', 'forma farmacêutica', 'fabricante']
  if (!ean && essential.every((k) => !unknown.includes(k))) {
    return { level: 'probable', differentPackage, reasons: ['mesmos princípio ativo, concentração, forma e fabricante'] }
  }
  return {
    level: 'uncertain',
    differentPackage,
    reasons: [...reasons, ...(unknown.length ? [`sem informação de: ${unknown.join(', ')}`] : [])],
  }
}
