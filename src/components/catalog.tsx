import { Link } from '@tanstack/react-router'
import { fmtNumber, unitName } from '@/lib/calc'
import { titleCase } from '@/lib/catalog/catalog'
import type { CatalogItem, SearchRow } from '@/lib/catalog/types'
import type { UnitKind } from '@/lib/types'

export function qtyText(unidade?: string | null, quantidade?: number | null): string | null {
  if (!unidade || quantidade == null) return null
  return `${fmtNumber(quantidade)} ${unitName(unidade as UnitKind, quantidade)}`
}

/** One presentation, as found by a scan or a search. */
export function PresentationCard({ item, children }: { item: CatalogItem; children?: React.ReactNode }) {
  const ap = item.apresentacao
  const qty = qtyText(ap.unidade, ap.quantidade)
  return (
    <div className="pres-card">
      <div className="pres-head">
        <div>
          <div className="pres-name">{titleCase(item.produto)}</div>
          <div className="muted small">{titleCase(item.substancias.join(' + '))}</div>
        </div>
        {item.tipo && <span className="tag">{item.tipo}</span>}
      </div>
      <div className="pres-facts">
        {ap.dosagem && <span><b>{ap.concentracao ?? ap.dosagem}</b></span>}
        {ap.forma && <span>{ap.forma}</span>}
        {qty && <span>{qty}</span>}
      </div>
      <div className="pres-raw">{ap.raw}</div>
      <div className="muted small">{item.laboratorio}</div>
      {children}
    </div>
  )
}

/** Compact row for search results. */
export function SearchRowLink({ row, codigo }: { row: SearchRow; codigo?: string }) {
  const qty = qtyText(row.unidade, row.quantidade)
  return (
    <Link to="/catalogo/$id" params={{ id: row.id }} search={codigo ? { codigo } : {}} className="cat-row">
      <div className="cat-row-main">
        <div className="small"><b>{row.dosagem ?? ''}</b> {row.forma ?? ''}{qty ? ` · ${qty}` : ''}</div>
        <div className="muted tiny">{row.apresentacao}</div>
      </div>
      {row.hosp && <span className="tiny muted">uso hospitalar</span>}
    </Link>
  )
}

export function CatalogSourceNote({ date }: { date: string | null }) {
  return (
    <p className="muted tiny">
      Fonte: lista de preços da CMED{date ? ` publicada em ${date}` : ''} e registros da ANVISA (dados abertos,
      dados.anvisa.gov.br). Confira sempre a embalagem e a receita.
    </p>
  )
}

/* ─── Form filters for search results ─────────────── */

export const FORM_FILTERS: { id: string; label: string; test: (r: SearchRow) => boolean }[] = [
  { id: 'oral-solido', label: 'Comprimidos e cápsulas', test: (r) => r.unidade === 'comprimido' || r.unidade === 'capsula' },
  { id: 'seringa', label: 'Seringas', test: (r) => r.unidade === 'seringa' },
  { id: 'injetavel', label: 'Injetáveis', test: (r) => /injet|infus/.test(r.forma ?? '') },
  { id: 'gotas', label: 'Gotas', test: (r) => /gotas/.test(r.forma ?? '') },
  { id: 'liquido', label: 'Xaropes e soluções orais', test: (r) => /xarope|elixir|solução oral|suspensão oral|emulsão oral/.test(r.forma ?? '') },
  { id: 'inalatorio', label: 'Inalatórios e sprays', test: (r) => /aerossol|inala|spray/.test(r.forma ?? '') },
  { id: 'topico', label: 'Cremes, pomadas e géis', test: (r) => /creme|pomada|gel|loção/.test(r.forma ?? '') },
  { id: 'adesivo', label: 'Adesivos', test: (r) => /adesivo/.test(r.forma ?? '') },
  { id: 'colirio', label: 'Colírios e oftálmicos', test: (r) => /oftálm/.test(r.forma ?? '') },
]
