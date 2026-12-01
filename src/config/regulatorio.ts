/*
 * Regulatory switches for price information, per medicine category.
 *
 * Why this exists: RDC 96/2008 (ANVISA) restricts consumer price comparisons to interchangeable
 * medicines (art. 11), forbids price comparison in advertising of biological medicines (art. 11 §3),
 * allows neutral price LISTS with specific identification fields (art. 18), and requires the full
 * price next to any discount (art. 11 §4). Online sale of controlled medicines is prohibited.
 * How these rules apply to an app listing the SAME presentation at several pharmacies — and whether
 * an affiliate commission changes that — has NOT been confirmed by a lawyer yet
 * (docs/REGULACAO.md lists the open questions).
 *
 * So every category starts conservative, and each feature can be switched on or off here after
 * legal review — without touching the screens. Changing this file is a reviewed code change.
 */

import rules from './regulatorio.json'

export type RegCategory = 'isento' | 'prescricao' | 'biologico' | 'controlado' | 'hospitalar' | 'registro_inativo' | 'desconhecido'

export interface PricePolicy {
  /** List current retail offers (same presentation, several pharmacies). */
  retailListing: boolean
  /** Let the person re-order that list (by price, per unit, total…). Off = neutral order (pharmacy name). */
  priceSorting: boolean
  /** Use affiliate (commission-earning) links. Off = plain links to the pharmacy. */
  affiliateLinks: boolean
  /** Show promotional/conditional prices. Always shown together with the full price when on. */
  discounts: boolean
  /** Links to the pharmacy's own search/product page. */
  pharmacyLinks: boolean
  /** Short explanation shown when something is switched off. */
  note: string
}

/** The rules live in regulatorio.json so the server-side feed generator enforces the same ones. */
export const REGULATORY_POLICY_VERSION: string = rules.versao

/** Master switch: affiliate links stay off everywhere (app and generated files) until legal review. */
export const AFFILIATE_LINKS_ENABLED: boolean = rules.links_de_afiliado_habilitados

export const POLICY: Record<RegCategory, PricePolicy> = Object.fromEntries(
  Object.entries(rules.categorias).map(([k, v]) => [k, { ...v, affiliateLinks: v.affiliateLinks && AFFILIATE_LINKS_ENABLED }]),
) as Record<RegCategory, PricePolicy>
