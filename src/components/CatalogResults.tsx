import { useState } from 'react'
import { Card } from './ui'
import { SearchRowLink } from './catalog'
import { fmtNumber } from '@/lib/calc'
import { loadIndex, sourceDate, titleCase, useCatalogIndex } from '@/lib/catalog/catalog'
import { search } from '@/lib/catalog/search'

/** Search results from the whole official catalogue, grouped by product. */
export function CatalogResults({ query, codigo }: { query: string; codigo?: string }) {
  const idx = useCatalogIndex(true)
  const [open, setOpen] = useState<string | null>(null)

  if (idx.status !== 'ready' && idx.status !== 'error') {
    const pct = idx.status === 'loading' && idx.total ? Math.min(99, Math.round(((idx.loaded ?? 0) / idx.total) * 100)) : null
    return (
      <Card>
        <h2>Catálogo oficial</h2>
        <p className="muted small">
          {pct != null ? `Baixando o catálogo para usar sem internet… ${pct}%` : 'Abrindo o catálogo…'}
        </p>
        <div className="progress"><span style={{ width: `${pct ?? 5}%` }} /></div>
      </Card>
    )
  }
  if (idx.status === 'error') {
    return (
      <Card>
        <h2>Catálogo oficial</h2>
        <p className="muted small">{idx.message}</p>
        <button className="chip mt" onClick={() => loadIndex()}>Tentar de novo</button>
      </Card>
    )
  }

  const groups = search(idx.index, query)
  return (
    <Card>
      <div className="card-head">
        <h2>Catálogo oficial</h2>
        <span className="muted tiny">{fmtNumber(idx.meta.totais.apresentacoes)} apresentações · CMED {sourceDate(idx.meta, 'CMED')}</span>
      </div>
      {groups.length === 0 ? (
        <p className="muted small">Nada encontrado para “{query}”. Tente só o nome ou o princípio ativo.</p>
      ) : (
        <ul className="cat-groups">
          {groups.map((g) => {
            const isOpen = open === g.key || groups.length === 1
            return (
              <li key={g.key}>
                <button className="cat-group" onClick={() => setOpen(isOpen ? null : g.key)} aria-expanded={isOpen}>
                  <span className="cat-group-main">
                    <span className="cat-group-name">{titleCase(g.produto)}</span>
                    <span className="muted tiny">{titleCase(g.substancias)} · {g.laboratorio}</span>
                  </span>
                  <span className="cat-group-side">
                    {g.tipo && <span className="tag">{g.tipo}</span>}
                    <span className="muted tiny">{g.rows.length} apresent.</span>
                  </span>
                </button>
                {isOpen && <div className="cat-rows">{g.rows.map((r) => <SearchRowLink key={r.id} row={r} codigo={codigo} />)}</div>}
              </li>
            )
          })}
        </ul>
      )}
      <p className="muted tiny mt">PMC = preço máximo permitido por lei, não o preço da farmácia.</p>
    </Card>
  )
}
