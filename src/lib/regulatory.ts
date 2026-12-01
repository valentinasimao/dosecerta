import { POLICY, type PricePolicy, type RegCategory } from '@/config/regulatorio'
import { norm } from './calc'
import type { CatalogItem } from './catalog/types'

/**
 * Category from the official data. The most restrictive applicable category wins:
 * controlled > biological > prescription > unknown > OTC.
 */
export function regCategory(item: Pick<CatalogItem, 'tarja' | 'tipo' | 'anvisa'>): RegCategory {
  const tarja = norm(item.tarja ?? '')
  const tipo = norm(item.tipo ?? '')
  const cat = norm(item.anvisa?.categoria ?? '')
  if (tarja.includes('preta') || tarja.includes('sob restricao')) return 'controlado'
  if (tipo.includes('biologic') || cat.includes('biologic')) return 'biologico'
  if (tarja.includes('vermelha')) return 'prescricao'
  if (tarja.includes('sem tarja')) return 'isento'
  return 'desconhecido'
}

export function policyFor(item: Pick<CatalogItem, 'tarja' | 'tipo' | 'anvisa'>): PricePolicy & { category: RegCategory } {
  const category = regCategory(item)
  return { ...POLICY[category], category }
}

export const CATEGORY_LABEL: Record<RegCategory, string> = {
  isento: 'Isento de prescrição',
  prescricao: 'Venda sob prescrição',
  biologico: 'Medicamento biológico',
  controlado: 'Controle especial',
  desconhecido: 'Categoria não informada',
}

/** Words the app must never use about medicines or offers (checked by a test over the source code). */
export const FORBIDDEN_PHRASES = ['melhor remédio', 'melhor medicamento', 'remédio recomendado', 'medicamento recomendado', 'compre já', 'compre agora', 'aproveite', 'imperdível', 'últimas unidades', 'antes que acabe', 'melhor opção']
