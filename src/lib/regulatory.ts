import { POLICY, type PricePolicy, type RegCategory } from '@/config/regulatorio'
import { norm } from './calc'
import type { CatalogItem } from './catalog/types'
import type { Offer } from './prices/types'

type RegFields = Pick<CatalogItem, 'tarja' | 'tipo' | 'anvisa' | 'restricao_hospitalar'>

/** "MM/AAAA" registration expiry → true if before the current month. */
export function registrationExpired(vencimento: string | undefined, now = new Date()): boolean {
  const m = vencimento?.match(/^(\d{2})\/(\d{4})$/)
  if (!m) return false
  const exp = Number(m[2]) * 12 + Number(m[1])
  return exp < now.getFullYear() * 12 + now.getMonth() + 1
}

/**
 * Category from the official data. The most restrictive applicable category wins:
 * hospital-only / inactive registration / controlled > biological > unknown > prescription > OTC.
 * Missing or unrecognised data never relaxes a rule.
 */
export function regCategory(item: RegFields, now = new Date()): RegCategory {
  const tarja = norm(item.tarja ?? '')
  const tipo = norm(item.tipo ?? '')
  const cat = norm(item.anvisa?.categoria ?? '')
  const situacao = norm(item.anvisa?.situacao ?? '')
  if (item.restricao_hospitalar === true || cat.includes('radiofarmaco')) return 'hospitalar'
  if ((situacao && situacao !== 'ativo') || registrationExpired(item.anvisa?.vencimento, now)) return 'registro_inativo'
  if (tarja.includes('preta') || tarja.includes('sob restricao')) return 'controlado'
  if (tipo.includes('biologic') || cat.includes('biologic') || tipo.includes('terapia avancada') || cat.includes('produto de t')) return 'biologico'
  if (tarja.includes('vermelha')) return 'prescricao'
  if (tarja === 'tarja sem tarja' || tarja === 'sem tarja') return 'isento'
  return 'desconhecido'
}

export function policyFor(item: RegFields, now = new Date()): PricePolicy & { category: RegCategory } {
  const category = regCategory(item, now)
  return { ...POLICY[category], category }
}

export const CATEGORY_LABEL: Record<RegCategory, string> = {
  isento: 'Isento de prescrição',
  prescricao: 'Venda sob prescrição',
  biologico: 'Medicamento biológico',
  controlado: 'Controle especial',
  hospitalar: 'Uso restrito a hospitais',
  registro_inativo: 'Registro inativo ou vencido',
  desconhecido: 'Categoria não informada',
}

/** Words the app must never use about medicines or offers (checked by a test over the source code). */
export const FORBIDDEN_PHRASES = ['melhor remédio', 'melhor medicamento', 'remédio recomendado', 'medicamento recomendado', 'compre já', 'compre agora', 'aproveite', 'imperdível', 'últimas unidades', 'antes que acabe', 'melhor opção']

/** A link we are willing to open: https, a real host name, no credentials or odd ports. */
export function isSafeUrl(u: string | undefined, allowedHosts?: string[]): boolean {
  if (!u) return false
  let url: URL
  try {
    url = new URL(u)
  } catch {
    return false
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) return false
  const host = url.hostname.toLowerCase()
  if (!host.includes('.') || /^[\d.]+$/.test(host) || host.includes(':')) return false
  return !allowedHosts || allowedHosts.some((h) => host === h || host.endsWith('.' + h))
}

export type SuppressReason = 'categoria' | 'promocao-sem-preco-cheio' | 'condicional' | 'promocao' | 'indisponivel'

/**
 * Applies the category policy to one offer. Returns the offer as it may be shown (links stripped
 * where not allowed) or the reason it must not be shown. The same rules run in the feed generator.
 */
export function applyOfferPolicy(o: Offer, policy: PricePolicy): { offer: Offer } | { suppressed: SuppressReason } {
  if (!policy.retailListing) return { suppressed: 'categoria' }
  const isPromo = !!o.promotional || (o.fullPrice !== undefined && o.fullPrice > o.packagePrice)
  // RDC 96/2008 art. 11 §4: a reduced price needs the full price next to it. Unverifiable → not shown.
  if (o.promotional && !(o.fullPrice !== undefined && o.fullPrice > o.packagePrice)) return { suppressed: 'promocao-sem-preco-cheio' }
  if (!policy.discounts && o.condition) return { suppressed: 'condicional' }
  if (!policy.discounts && isPromo) return { suppressed: 'promocao' }
  const out: Offer = { ...o }
  if (!policy.affiliateLinks || !isSafeUrl(out.affiliateUrl)) delete out.affiliateUrl
  if (!policy.pharmacyLinks || !isSafeUrl(out.url)) delete out.url
  if (!policy.discounts) delete out.fullPrice
  return { offer: out }
}

export const SUPPRESS_LABEL: Record<SuppressReason, string> = {
  categoria: 'categoria do medicamento',
  'promocao-sem-preco-cheio': 'promoção sem o preço cheio verificado',
  condicional: 'preço condicionado (cupom, programa ou cadastro)',
  promocao: 'preço promocional (não exibido para esta categoria)',
  indisponivel: 'indisponível',
}
