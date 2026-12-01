/** Shapes of the static catalogue files written by pipeline/catalogo/build.py. */

export interface CatalogSource {
  nome: 'CMED' | 'ANVISA' | string
  url: string
  bytes: number
  sha256: string
  last_modified?: string
  publicado?: string
  baixado_em?: string
}

export interface CatalogMeta {
  versao: string
  gerado_em: string
  fontes: CatalogSource[]
  totais: { apresentacoes: number; produtos: number; eans: number }
  aliquotas: string[]
  arquivos: { busca: string; detalhe: string; ean: string }
  tamanho_busca_bytes: number
}

/** Parsed presentation text. Every derived field is best-effort; `raw` is the official text. */
export interface CatalogPresentationText {
  raw: string
  dosagem?: string
  concentracao?: string
  forma?: string
  forma_abrev?: string
  via?: string
  unidade?: 'comprimido' | 'capsula' | 'seringa' | 'ampola' | 'frasco' | 'ml' | 'sache' | 'unidade'
  quantidade?: number
  volume_unidade?: string
  confiavel?: boolean
}

/** One presentation (CMED row, keyed by its GGREM code). */
export interface CatalogItem {
  id: string
  produto: string
  substancias: string[]
  laboratorio?: string
  cnpj?: string
  registro?: string
  apresentacao: CatalogPresentationText
  classe?: string
  tipo?: string
  regime?: string
  tarja?: string
  prescricao?: string
  restricao_hospitalar?: boolean
  cap?: boolean
  confaz87?: boolean
  icms0?: boolean
  analise_recursal?: string
  lista_pis_cofins?: string
  comercializado?: { ano?: string; valor?: boolean }
  eans?: string[]
  /** Aligned with CatalogMeta.aliquotas. */
  pf?: (number | null)[]
  pmc?: (number | null)[]
  preco_com_asterisco?: boolean
  linha_cmed?: number
  anvisa?: {
    registro: string
    nome?: string
    situacao?: string
    categoria?: string
    vencimento?: string
    detentora?: string
    classe?: string
    principio_ativo?: string
  }
}

/** Compact search row (see SEARCH_COLS in build.py). */
export interface SearchRow {
  id: string
  produto: string
  substancias: string
  laboratorio: string
  apresentacao: string
  dosagem: string | null
  forma: string | null
  tipo: string | null
  eans: string[]
  unidade: string | null
  quantidade: number | null
  pmcMin: number | null
  pmcMax: number | null
  hosp: boolean
  situacao: string | null
}
