import { Link } from '@tanstack/react-router'
import { fmtMoney, fmtNumber, unitName } from '@/lib/calc'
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
      <div className="cat-row-price">
        {row.hosp ? <span className="tiny muted">uso hospitalar</span> : row.pmcMax != null ? (
          <>
            <span className="tiny muted">PMC até</span>
            <span className="small">{fmtMoney(row.pmcMax)}</span>
          </>
        ) : null}
      </div>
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
