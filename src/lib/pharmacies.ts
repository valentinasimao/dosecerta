/*
 * Free price comparison for now: open each pharmacy's own search for the medication.
 * Phase 3 replaces this with authorized price feeds / partnerships.
 */
export interface PharmacyLink {
  name: string
  url: (q: string) => string
  color: string
}

const e = encodeURIComponent

export const PHARMACIES: PharmacyLink[] = [
  { name: 'Consulta Remédios', color: '#E4002B', url: (q) => `https://consultaremedios.com.br/b/${e(q)}` },
  { name: 'Drogasil', color: '#E2001A', url: (q) => `https://www.drogasil.com.br/search?w=${e(q)}` },
  { name: 'Droga Raia', color: '#00A859', url: (q) => `https://www.drogaraia.com.br/search?w=${e(q)}` },
  { name: 'Drogaria São Paulo', color: '#D7182A', url: (q) => `https://www.drogariasaopaulo.com.br/${e(q)}?_q=${e(q)}&map=ft` },
  { name: 'Pague Menos', color: '#E30613', url: (q) => `https://www.paguemenos.com.br/${e(q)}?_q=${e(q)}&map=ft` },
  { name: 'Google Shopping', color: '#4285F4', url: (q) => `https://www.google.com.br/search?tbm=shop&q=${e(q + ' farmácia')}` },
]

export const FARMACIA_POPULAR_URL = 'https://www.gov.br/saude/pt-br/composicao/sectics/farmacia-popular'
