import type { Cents } from './money'
import { perUnit } from './money'
import type { Offer } from './types'

/*
 * How much does it cost to get the quantity the treatment needs? Packages are bought whole,
 * so the cheapest price per unit is not always the cheapest way to cover the treatment.
 * The needed quantity always comes from the person's own treatment — this never changes it.
 */

export interface PurchasePlan {
  offer: Offer
  unitsPerPackage: number
  packages: number
  unitsBought: number
  excessUnits: number
  itemsTotal: Cents
  delivery: Cents | null // null = delivery cost unknown
  total: Cents | null // null when delivery is unknown
  pricePerUnit: Cents | null
}

export function planPurchase(offer: Offer, neededUnits: number): PurchasePlan | null {
  const per = offer.product.packageQuantity
  if (!per || per <= 0 || !(neededUnits > 0)) return null
  const packages = Math.ceil(neededUnits / per - 1e-9)
  const itemsTotal = packages * offer.packagePrice
  let delivery: Cents | null = offer.deliveryFee ?? null
  if (offer.freeDeliveryFrom != null && itemsTotal >= offer.freeDeliveryFrom) delivery = 0
  return {
    offer,
    unitsPerPackage: per,
    packages,
    unitsBought: packages * per,
    excessUnits: packages * per - neededUnits,
    itemsTotal,
    delivery,
    total: delivery == null ? null : itemsTotal + delivery,
    pricePerUnit: perUnit(offer.packagePrice, per),
  }
}

export type SortKey = 'package' | 'unit' | 'total' | 'delivery_time' | 'delivery_fee' | 'treatment'

/** Sorts offers; anything missing the sort field goes last (never treated as zero). */
export function sortOffers(offers: Offer[], key: SortKey, neededUnits?: number): Offer[] {
  const val = (o: Offer): number | null => {
    switch (key) {
      case 'package':
        return o.packagePrice
      case 'unit':
        return o.product.packageQuantity ? o.packagePrice / o.product.packageQuantity : null
      case 'total':
        return o.deliveryFee == null ? null : o.packagePrice + o.deliveryFee
      case 'delivery_time':
        return o.deliveryDays?.max ?? null
      case 'delivery_fee':
        return o.deliveryFee ?? null
      case 'treatment': {
        const p = neededUnits ? planPurchase(o, neededUnits) : null
        return p?.total ?? null
      }
    }
  }
  return [...offers].sort((a, b) => {
    const x = val(a)
    const y = val(b)
    if (x == null && y == null) return a.pharmacyName.localeCompare(b.pharmacyName)
    if (x == null) return 1
    if (y == null) return -1
    return x - y || a.pharmacyName.localeCompare(b.pharmacyName)
  })
}
