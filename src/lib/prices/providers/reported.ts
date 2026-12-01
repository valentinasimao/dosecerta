import { toCents } from '../money'
import type { Offer, PriceProvider, PriceQuery } from '../types'
import type { State } from '@/lib/types'

/*
 * Prices the person recorded themselves: purchases/prices on their medications linked to this
 * presentation, plus price reports made from the product page. Always labelled as theirs —
 * a record of what was paid or seen on a date, not a current offer.
 */
export function reportedProvider(getState: () => State): PriceProvider {
  return {
    id: 'reported',
    name: 'Seus registros',
    kind: 'reported',
    maxAgeMinutes: 90 * 24 * 60,
    cacheMinutes: 0,
    supportsCep: false,
    async fetchOffers(q: PriceQuery) {
      const s = getState()
      const offers: Offer[] = []
      for (const r of s.reports ?? []) {
        if (r.catalogId !== q.catalogId) continue
        offers.push({
          id: `report:${r.id}`,
          kind: 'reported',
          providerId: 'reported',
          pharmacyId: `nome:${r.store.toLowerCase()}`,
          pharmacyName: r.store,
          product: { ean: r.ean, name: q.name, packageQuantity: r.units },
          packagePrice: r.priceCents,
          availability: 'unknown',
          coverage: r.region,
          verifiedAt: new Date(r.date + 'T12:00:00').toISOString(),
          source: r.paid ? 'Você pagou' : 'Você viu este preço',
        })
      }
      for (const m of s.meds) {
        if (m.catalogo?.id !== q.catalogId) continue
        for (const p of m.prices) {
          const cents = toCents(p.price)
          if (!cents) continue
          offers.push({
            id: `med:${m.id}:${p.id}`,
            kind: 'reported',
            providerId: 'reported',
            pharmacyId: `nome:${p.store.toLowerCase()}`,
            pharmacyName: p.store,
            product: { name: m.name, packageQuantity: p.units },
            packagePrice: cents,
            availability: 'unknown',
            verifiedAt: p.date,
            source: p.bought ? `Você pagou (${m.name})` : `Você viu este preço (${m.name})`,
          })
        }
      }
      return { state: 'ok' as const, offers, fetchedAt: new Date().toISOString() }
    },
  }
}
