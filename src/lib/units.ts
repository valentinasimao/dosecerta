/*
 * Pharmaceutical units: what a catalogue presentation contains, in the unit a person counts,
 * and whether that matches how a medication is registered.
 *
 * Rule: a purchase quantity is only calculated when the medication's unit and the package's
 * unit are the SAME counted unit and the package size is known with confidence. Bottles,
 * millilitres, drops, doses, ampoules, syringes, pens and patches are never treated as
 * interchangeable, and no conversion is assumed (e.g. drops per mL varies by product).
 */
import type { CatalogItem } from './catalog/types'
import type { Medication, UnitKind } from './types'

export interface PresentationCount {
  /** The unit a person counts for this presentation. */
  unit: UnitKind
  /** How many of `unit` one package holds, or null when it can't be read with confidence. */
  perPackage: number | null
  /** Why perPackage is null (shown to the person). */
  why?: string
}

const COUNTED: UnitKind[] = ['comprimido', 'capsula', 'seringa', 'ampola', 'sache', 'ml']

/** What one package of this presentation holds, in the unit a person counts. */
export function presentationCount(item: CatalogItem): PresentationCount {
  const ap = item.apresentacao
  const raw = (ap.raw ?? '').toUpperCase()
  const forma = (ap.forma ?? '').toLowerCase()
  const q = ap.confiavel !== false && typeof ap.quantidade === 'number' && ap.quantidade > 0 ? ap.quantidade : null

  // Drops: the package is described in mL and drops per mL vary by product — never converted.
  if (forma.includes('gotas') || /\bSOL GOT\b|\bGTS?\b/.test(raw.replace(/\bCGT\b/g, ''))) {
    return { unit: 'gota', perPackage: null, why: 'A embalagem é descrita em mL; a quantidade de gotas por mL varia e não é informada.' }
  }
  // Inhalers: count doses/actuations only when the text states them.
  if (forma.includes('aerossol') || forma.includes('inala') || /\bINAL\b/.test(raw)) {
    const m = raw.match(/X\s*(\d{1,4})\s*(DOSES|ACIONAMENTOS|APLICA[ÇC][ÕO]ES|INALA[ÇC][ÕO]ES)\b/)
    return m
      ? { unit: 'dose', perPackage: Number(m[1]) }
      : { unit: 'dose', perPackage: null, why: 'O número de doses por embalagem não consta na descrição oficial.' }
  }
  // Patches: packaging is often "N envelopes × M" — ambiguous.
  if (forma.includes('adesivo') || /\bADES\b/.test(raw)) {
    return { unit: 'adesivo', perPackage: null, why: 'A descrição oficial não deixa claro quantos adesivos há por embalagem.' }
  }
  // Pens: only when the text counts pens ("CT 2 CAN …").
  if (/\bCAN(ETA)?S?\b/.test(raw) && ap.unidade !== 'seringa') {
    const m = raw.match(/\bCT\s*(\d{1,3})\s*CAN/)
    return m
      ? { unit: 'caneta', perPackage: Number(m[1]) }
      : { unit: 'caneta', perPackage: null, why: 'A descrição oficial não informa quantas canetas há por embalagem.' }
  }
  if (ap.unidade && COUNTED.includes(ap.unidade as UnitKind)) return { unit: ap.unidade as UnitKind, perPackage: q }
  if (ap.unidade === 'frasco') return { unit: 'frasco', perPackage: q }
  return { unit: 'unidade', perPackage: q }
}

export type UnitCheck =
  | { ok: true; perPackage: number; unit: UnitKind }
  | { ok: false; reason: string }

/** Can purchase quantities for `med` be calculated in packages of `item`? */
export function checkUnits(med: Pick<Medication, 'unit'>, item: CatalogItem, label: (u: UnitKind, n?: number) => string): UnitCheck {
  const pres = presentationCount(item)
  if (med.unit !== pres.unit) {
    return {
      ok: false,
      reason: `Você registra este remédio em ${label(med.unit)} e esta embalagem é contada em ${label(pres.unit)}. Sem uma conversão verificada, o DoseCerta não calcula quantas embalagens comprar.`,
    }
  }
  if (pres.perPackage === null) return { ok: false, reason: pres.why ?? 'A quantidade por embalagem não pôde ser lida com segurança.' }
  return { ok: true, perPackage: pres.perPackage, unit: pres.unit }
}
