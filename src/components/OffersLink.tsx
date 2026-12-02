import { Link } from '@tanstack/react-router'
import { barcodesOf } from '@/lib/calc'
import type { Medication } from '@/lib/types'

/**
 * "Buscar ofertas" for one of the person's medicines. Opens the price comparison for the exact
 * presentation when the medicine is linked to the official catalogue; otherwise searches the
 * catalogue by its barcode, or by its active ingredient/name. It never picks a different
 * medicine on the person's behalf — the search shows results and the person chooses.
 */
export function OffersLink({ med, compact, block }: { med: Medication; compact?: boolean; block?: boolean }) {
  const cls = block ? 'btn outline block mt' : `chip ${compact ? 'chip-sm' : 'compare-chip'}`
  if (med.catalogo)
    return <Link to="/catalogo/$id" params={{ id: med.catalogo.id }} search={{ med: med.id }} className={cls}>Buscar ofertas</Link>
  // The catalogue search accepts a barcode as the query: it finds the exact presentation(s).
  const q = barcodesOf(med)[0] || med.activeIngredient || med.name
  return <Link to="/buscar" search={{ q }} className={cls}>Buscar ofertas</Link>
}
