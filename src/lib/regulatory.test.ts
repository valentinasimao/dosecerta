import { describe, expect, it } from 'vitest'
import { POLICY } from '@/config/regulatorio'
import { applyOfferPolicy, isSafeUrl, policyFor, regCategory } from './regulatory'
import categorias from './__fixtures__/categorias.json'
import type { Offer } from './prices/types'
import type { CatalogItem } from './catalog/types'

// tarja/tipo values exactly as they appear in the CMED list of 09/10/2026
describe('regulatory category from official data', () => {
  it('maps real CMED values', () => {
    expect(regCategory({ tarja: 'Tarja Vermelha', tipo: 'Biológico' })).toBe('biologico') // Heparinox
    expect(regCategory({ tarja: 'Tarja Preta', tipo: 'Genérico' })).toBe('controlado') // Alprazolam
    expect(regCategory({ tarja: 'Tarja Vermelha sob restrição', tipo: 'Genérico' })).toBe('controlado')
    expect(regCategory({ tarja: 'Tarja Vermelha', tipo: 'Genérico' })).toBe('prescricao') // Acebrofilina
    expect(regCategory({ tarja: 'Tarja Sem Tarja', tipo: 'Genérico' })).toBe('isento')
    expect(regCategory({ tarja: undefined, tipo: 'Novo' })).toBe('desconhecido') // "- (*)" in the list
    expect(regCategory({ tarja: 'Tarja Vermelha', restricao_hospitalar: true })).toBe('hospitalar')
    expect(regCategory({ tarja: 'Tarja Sem Tarja', anvisa: { registro: '1', situacao: 'Inativo' } })).toBe('registro_inativo')
    expect(regCategory({ tarja: 'Tarja Sem Tarja', anvisa: { registro: '1', situacao: 'Ativo', vencimento: '10/2026' } }, new Date(2026, 11, 1))).toBe('registro_inativo')
    expect(regCategory({ tarja: 'Tarja Sem Tarja', tipo: 'Similar', anvisa: { registro: '1', categoria: 'Biológico' } })).toBe('biologico')
  })
  it('conservative defaults: nothing commission-based anywhere, no listing for biological/controlled', () => {
    for (const p of Object.values(POLICY)) expect(p.affiliateLinks).toBe(false)
    expect(policyFor({ tarja: 'Tarja Vermelha', tipo: 'Biológico' }).retailListing).toBe(false)
    expect(policyFor({ tarja: 'Tarja Preta' }).pharmacyLinks).toBe(false)
    expect(policyFor({ tarja: 'Tarja Vermelha', tipo: 'Genérico' })).toMatchObject({ retailListing: true, priceSorting: false, discounts: false })
  })
  it('unknown, hospital-only and inactive registrations: no prices and no pharmacy links', () => {
    for (const item of [{ tarja: undefined }, { tarja: 'Tarja Sem Tarja', restricao_hospitalar: true }, { tarja: 'Tarja Sem Tarja', anvisa: { registro: '1', situacao: 'Inativo' } }]) {
      expect(policyFor(item)).toMatchObject({ retailListing: false, pharmacyLinks: false, affiliateLinks: false })
    }
  })
  it('same answers as the server-side generator on 175 real catalogue rows (parity)', () => {
    const now = new Date(2026, 11, 1)
    for (const it of categorias.itens) expect([it.produto, regCategory(it as unknown as CatalogItem, now)]).toEqual([it.produto, it.esperado])
  })
})

describe('offer-level policy', () => {
  const base: Offer = {
    id: 'o1', kind: 'feed', providerId: 'awin', pharmacyId: 'awin:1', pharmacyName: 'Farmácia', product: { name: 'x', ean: '7890000000017' },
    packagePrice: 1000, availability: 'in_stock', verifiedAt: '2026-12-01T10:00:00Z', source: 'teste',
    url: 'https://www.farmacia.com.br/p', affiliateUrl: 'https://www.awin1.com/cread.php?x=1',
  }
  const otc = policyFor({ tarja: 'Tarja Sem Tarja' })
  const rx = policyFor({ tarja: 'Tarja Vermelha' })
  it('promotion without a verified full price is never shown', () => {
    expect(applyOfferPolicy({ ...base, promotional: true }, otc)).toEqual({ suppressed: 'promocao-sem-preco-cheio' })
    expect(applyOfferPolicy({ ...base, promotional: true, fullPrice: 900 }, otc)).toEqual({ suppressed: 'promocao-sem-preco-cheio' })
  })
  it('promotions with full price: shown for OTC, suppressed where discounts are off', () => {
    const r = applyOfferPolicy({ ...base, promotional: true, fullPrice: 1290 }, otc)
    expect('offer' in r && r.offer.fullPrice).toBe(1290)
    expect(applyOfferPolicy({ ...base, fullPrice: 1290 }, rx)).toEqual({ suppressed: 'promocao' })
    expect(applyOfferPolicy({ ...base, condition: { type: 'coupon', description: 'cupom' } }, rx)).toEqual({ suppressed: 'condicional' })
  })
  it('affiliate URLs are always stripped while disabled; unsafe links are dropped', () => {
    const r = applyOfferPolicy({ ...base, url: 'http://farmacia.com.br/p' }, otc)
    expect('offer' in r && r.offer.affiliateUrl).toBeFalsy()
    expect('offer' in r && r.offer.url).toBeFalsy()
    const ok = applyOfferPolicy(base, rx)
    expect('offer' in ok && ok.offer.url).toBe('https://www.farmacia.com.br/p')
    expect('offer' in ok && ok.offer.affiliateUrl).toBeFalsy()
  })
  it('URL validation', () => {
    expect(isSafeUrl('https://www.paguemenos.com.br/x', ['paguemenos.com.br'])).toBe(true)
    for (const bad of ['http://a.com.br', 'javascript:alert(1)', 'https://u:p@a.com.br', 'https://1.2.3.4/', 'https://a.com.br:8080/', 'https://paguemenos.com.br.evil.example/']) {
      expect(isSafeUrl(bad, ['paguemenos.com.br']), bad).toBe(false)
    }
  })
})

describe('GTIN check digit', () => {
  it('validates like the pipeline', async () => {
    const { gtinValid } = await import('./gtin')
    expect(gtinValid('7896676435610')).toBe(true) // Heparinox
    expect(gtinValid('07896676435610')).toBe(true)
    expect(gtinValid('7896676435611')).toBe(false)
    expect(gtinValid('7936382709568')).toBe(false) // one of the 100 official-list codes with a bad check digit
    expect(gtinValid('abc')).toBe(false)
  })
})
