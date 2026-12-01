import { describe, expect, it } from 'vitest'
import { POLICY } from '@/config/regulatorio'
import { policyFor, regCategory } from './regulatory'

// tarja/tipo values exactly as they appear in the CMED list of 09/10/2026
describe('regulatory category from official data', () => {
  it('maps real CMED values', () => {
    expect(regCategory({ tarja: 'Tarja Vermelha', tipo: 'Biológico' })).toBe('biologico') // Heparinox
    expect(regCategory({ tarja: 'Tarja Preta', tipo: 'Genérico' })).toBe('controlado') // Alprazolam
    expect(regCategory({ tarja: 'Tarja Vermelha sob restrição', tipo: 'Genérico' })).toBe('controlado')
    expect(regCategory({ tarja: 'Tarja Vermelha', tipo: 'Genérico' })).toBe('prescricao') // Acebrofilina
    expect(regCategory({ tarja: 'Tarja Sem Tarja', tipo: 'Genérico' })).toBe('isento')
    expect(regCategory({ tarja: undefined, tipo: 'Novo' })).toBe('desconhecido') // "- (*)" in the list
    expect(regCategory({ tarja: 'Tarja Sem Tarja', tipo: 'Similar', anvisa: { registro: '1', categoria: 'Biológico' } })).toBe('biologico')
  })
  it('conservative defaults: nothing commission-based anywhere, no listing for biological/controlled', () => {
    for (const p of Object.values(POLICY)) expect(p.affiliateLinks).toBe(false)
    expect(policyFor({ tarja: 'Tarja Vermelha', tipo: 'Biológico' }).retailListing).toBe(false)
    expect(policyFor({ tarja: 'Tarja Preta' }).pharmacyLinks).toBe(false)
    expect(policyFor({ tarja: 'Tarja Vermelha', tipo: 'Genérico' })).toMatchObject({ retailListing: true, priceSorting: false, discounts: false })
  })
})
