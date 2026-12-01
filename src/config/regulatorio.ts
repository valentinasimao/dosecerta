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

export type RegCategory = 'isento' | 'prescricao' | 'biologico' | 'controlado' | 'desconhecido'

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

export const REGULATORY_POLICY_VERSION = '2026-12-01'

export const POLICY: Record<RegCategory, PricePolicy> = {
  isento: {
    retailListing: true,
    priceSorting: true,
    affiliateLinks: false, // until legal review (docs/REGULACAO.md, Q4)
    discounts: true,
    pharmacyLinks: true,
    note: '',
  },
  prescricao: {
    retailListing: true, // neutral list with the art. 18 identification fields
    priceSorting: false,
    affiliateLinks: false,
    discounts: false,
    pharmacyLinks: true,
    note: 'Medicamento de venda sob prescrição: preços listados em ordem alfabética de farmácia, sem destaque ou promoção.',
  },
  biologico: {
    retailListing: false,
    priceSorting: false,
    affiliateLinks: false,
    discounts: false,
    pharmacyLinks: true,
    note: 'Medicamento biológico: a listagem de preços de farmácias está desativada até a validação jurídica (RDC 96/2008, art. 11 §3). Seus próprios registros continuam disponíveis.',
  },
  controlado: {
    retailListing: false,
    priceSorting: false,
    affiliateLinks: false,
    discounts: false,
    pharmacyLinks: false, // online sale of Portaria 344 controlled medicines is prohibited
    note: 'Medicamento de tarja preta ou com retenção de receita: por cautela, o DoseCerta não mostra preços nem links de compra (a venda pela internet de controlados é proibida).',
  },
  desconhecido: {
    retailListing: true,
    priceSorting: false,
    affiliateLinks: false,
    discounts: false,
    pharmacyLinks: true,
    note: 'Categoria regulatória não informada na lista oficial: aplicamos as regras mais restritivas.',
  },
}
