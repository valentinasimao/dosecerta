import type { Cents } from './money'

/*
 * Price engine contracts. Every offer says where it came from and when it was checked;
 * nothing is shown as a live offer unless a provider fetched it from an authorised source.
 */

/** How much to trust an offer as a *current* price. */
export type OfferKind =
  | 'live' //      fetched now (or recently) from an authorised pharmacy/aggregator source
  | 'feed' //      from an authorised product feed (e.g. affiliate network), refreshed periodically
  | 'reported' //  a price the person recorded themselves (what they paid or saw)
  | 'community' // reported by other users — never verified

export type Availability = 'in_stock' | 'out_of_stock' | 'unknown'

/** What a provider knows about the product it is quoting. */
export interface OfferProduct {
  ean?: string
  name: string
  activeIngredient?: string
  manufacturer?: string
  strength?: string
  form?: string
  route?: string
  /** Units in the package, in `unit`. */
  packageQuantity?: number
  unit?: string
  /** The source's own product id/SKU. */
  sourceProductId?: string
}

export interface Offer {
  id: string
  kind: OfferKind
  providerId: string
  pharmacyId: string
  pharmacyName: string
  product: OfferProduct
  /** Price for one package, in centavos. */
  packagePrice: Cents
  /** Full price when packagePrice is a promotional/conditional one (RDC 96/2008 art. 11 §4 asks to show both). */
  fullPrice?: Cents
  deliveryFee?: Cents
  freeDeliveryFrom?: Cents
  deliveryDays?: { min: number; max: number }
  availability: Availability
  /** Where the price applies: a CEP prefix, a state, "BR" for nationwide online, or unknown. */
  coverage?: string
  /** Plain link to the product at the pharmacy. */
  url?: string
  /** Commission-earning link (only used where the regulatory policy allows it). */
  affiliateUrl?: string
  /**
   * ISO time the SOURCE says the price was valid/updated (e.g. the feed's last_updated column).
   * Absent when the source doesn't say — then the offer is never treated as a current price.
   */
  verifiedAt?: string
  /** ISO time DoseCerta imported it (feed build). Not a verification date. */
  importedAt?: string
  source: string
  /** The source marks this as a sale/promotional price. */
  promotional?: boolean
  /** Price needs a membership, coupon, loyalty programme, PBM (lab discount with CPF) or similar. */
  condition?: { type: 'membership' | 'coupon' | 'loyalty' | 'pbm' | 'other'; description: string }
}

export interface PriceQuery {
  /** Catalogue presentation (CMED GGREM) being priced. */
  catalogId: string
  eans: string[]
  name: string
  activeIngredients: string[]
  strength?: string
  form?: string
  packageQuantity?: number
  manufacturer?: string
  cep?: string
}

export type ProviderStatus =
  | { state: 'ok'; offers: Offer[]; fetchedAt: string; fromCache?: boolean }
  | { state: 'not_configured'; message: string }
  | { state: 'error'; message: string }
  | { state: 'timeout' }

export interface PriceProvider {
  id: string
  name: string
  kind: OfferKind
  /** After this many minutes an offer from this provider is treated as expired (not shown as current). */
  maxAgeMinutes: number
  /** Cache provider results for this long. */
  cacheMinutes: number
  supportsCep: boolean
  fetchOffers(q: PriceQuery, signal: AbortSignal): Promise<ProviderStatus>
}
