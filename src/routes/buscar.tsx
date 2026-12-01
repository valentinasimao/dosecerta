import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { AppHeader, Card } from '@/components/ui'
import { PriceForm } from '@/components/PriceForm'
import { fmtMoney, norm, unitName, unitPrice } from '@/lib/calc'
import { FARMACIA_POPULAR_URL, PHARMACIES } from '@/lib/pharmacies'
import { profileOf, useAppState } from '@/lib/store'
import { CatalogResults } from '@/components/CatalogResults'
import type { Medication } from '@/lib/types'

export const Route = createFileRoute('/buscar')({
  validateSearch: (s: Record<string, unknown>): { q?: string; codigo?: string } => ({
    ...(s.q != null && String(s.q) ? { q: String(s.q) } : {}),
    ...(s.codigo != null && String(s.codigo) ? { codigo: String(s.codigo).replace(/\D/g, '') } : {}),
  }),
  component: Buscar,
})

const SUGGESTIONS = ['Enoxaparina 40 mg', 'Losartana 50 mg', 'Metformina 850 mg', 'Omeprazol 20 mg', 'Atenolol 25 mg']

interface LiveResult {
  title: string
  price: string
  price_raw: number
  store: string
  link: string
  delivery: string | null
}

function Buscar() {
  const { q = '', codigo } = Route.useSearch()
  const navigate = useNavigate({ from: '/buscar' })
  const s = useAppState()
  const [text, setText] = useState(q)
  const [priceFor, setPriceFor] = useState<string | null>(null)

  const query = q.trim()
  const nq = norm(query)
  const mine = nq
    ? s.meds.filter((m) => {
        const hay = norm(`${m.name} ${m.activeIngredient ?? ''}`)
        return nq.split(/\s+/).every((w) => hay.includes(w))
      })
    : []

  function search(value: string) {
    setText(value)
    navigate({ search: { ...(value.trim() ? { q: value.trim() } : {}), ...(codigo ? { codigo } : {}) }, replace: true })
  }

  return (
    <main className="screen">
      <AppHeader title="Buscar" />
      {codigo && (
        <p className="info">
          Procure o remédio do código <b>{codigo}</b> pelo nome e escolha a apresentação da sua caixa. O código fica
          guardado no remédio que você adicionar.
        </p>
      )}
      <form className="searchbar" onSubmit={(e) => { e.preventDefault(); search(text) }}>
        <input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Nome, princípio ativo, fabricante ou código"
          aria-label="Buscar medicamento"
          enterKeyHint="search"
        />
        <button className="btn" type="submit">Buscar</button>
      </form>

      {!query && (
        <>
          <div className="chips wrap">
            {[...new Set([...s.meds.map((m) => m.name), ...SUGGESTIONS])].slice(0, 8).map((x) => (
              <button key={x} className="chip" onClick={() => search(x)}>{x}</button>
            ))}
          </div>
          <Card>
            <h2>O que dá para buscar</h2>
            <p className="muted small">
              Todo o catálogo oficial de medicamentos com preço regulado (lista da CMED/ANVISA): nome comercial,
              princípio ativo (com ou sem acento), fabricante, dose (“40 mg”), forma (“seringa”, “xarope”) ou o
              número do código de barras. Não precisa cadastrar o remédio antes.
            </p>
            <p className="muted small mt">
              Preços reais das farmácias ainda não são comparados automaticamente: por enquanto, abra a busca de cada
              farmácia e registre o preço que encontrar — o DoseCerta calcula o valor por unidade.
            </p>
          </Card>
        </>
      )}

      {query && (
        <>
          {mine.length > 0 && (
            <Card>
              <h2>Seus remédios</h2>
              <ul className="med-rows">
                {mine.map((m) => (
                  <MineRow key={m.id} med={m} who={s.profiles.length > 1 ? profileOf(s, m.profileId)?.name : undefined}
                    open={priceFor === m.id} onToggle={() => setPriceFor(priceFor === m.id ? null : m.id)} />
                ))}
              </ul>
            </Card>
          )}

          <CatalogResults query={query} codigo={codigo} />

          <Card>
            <h2>Comparar nas farmácias</h2>
            <p className="muted small">Abre a busca de “{query}” em cada site.</p>
            <div className="pharmacy-grid">
              {PHARMACIES.map((p) => (
                <a key={p.name} href={p.url(query)} target="_blank" rel="noopener noreferrer" className="pharmacy">
                  <span className="pharmacy-dot" style={{ background: p.color }} />
                  {p.name}
                  <span className="ext">↗</span>
                </a>
              ))}
            </div>
            {mine.length === 0 && (
              <p className="small mt">
                Achou um bom preço? <Link to="/novo" className="link">Adicione o remédio</Link> para registrar e acompanhar.
              </p>
            )}
          </Card>

          {__HAS_BACKEND__ && <LivePrices query={query} />}

          <Card className="soft">
            <h2>Farmácia Popular</h2>
            <p className="muted small">
              Alguns remédios para hipertensão, diabetes, asma e outros são gratuitos ou têm desconto pelo programa do
              governo, com receita. <a href={FARMACIA_POPULAR_URL} target="_blank" rel="noopener noreferrer" className="link">Ver no gov.br ↗</a>
            </p>
          </Card>
          <p className="muted small center">
            Trocar marca por genérico ou similar? Confirme antes com o farmacêutico ou médico — mesmo princípio ativo,
            concentração e forma.
          </p>
        </>
      )}
    </main>
  )
}

function MineRow({ med, who, open, onToggle }: { med: Medication; who?: string; open: boolean; onToggle: () => void }) {
  const priced = med.prices.filter((p) => p.price > 0)
  const best = [...priced].sort((a, b) => unitPrice(a) - unitPrice(b))[0]
  const last = priced[0]
  return (
    <li>
      <div className="med-row">
        <Link to="/remedio/$id" params={{ id: med.id }} className="med-row-main">
          <div className="med-row-name">{med.name}{who && <span className="muted small"> · {who}</span>}</div>
          <div className="muted small">
            {best
              ? <>Melhor: <strong>{fmtMoney(unitPrice(best))}</strong>/{unitName(med.unit, 1)} na {best.store}{last && last !== best && ` · último: ${fmtMoney(unitPrice(last))}`}</>
              : 'Nenhum preço registrado ainda'}
          </div>
        </Link>
        <button className="chip" onClick={onToggle}>{open ? 'Fechar' : '+ Preço'}</button>
      </div>
      {open && <PriceForm med={med} bought={false} onDone={onToggle} />}
    </li>
  )
}

/** Live Google Shopping results — only on the Netlify deploy with SCALESERP_API_KEY set. */
function LivePrices({ query }: { query: string }) {
  const [state, setState] = useState<{ q: string; loading: boolean; error?: string; results?: LiveResult[] }>({ q: '', loading: false })

  async function load() {
    setState({ q: query, loading: true })
    try {
      const res = await fetch(`/.netlify/functions/prices?q=${encodeURIComponent(query)}`)
      const data = await res.json()
      if (!res.ok) throw new Error()
      setState({ q: query, loading: false, results: [...(data.results ?? [])].sort((a: LiveResult, b: LiveResult) => (a.price_raw || 0) - (b.price_raw || 0)) })
    } catch {
      setState({ q: query, loading: false, error: 'Não foi possível buscar preços agora.' })
    }
  }

  const fresh = state.q === query
  return (
    <Card>
      <div className="card-head">
        <h2>Preços ao vivo</h2>
        <button className="chip" onClick={load} disabled={state.loading}>{state.loading ? 'Buscando…' : fresh ? 'Atualizar' : 'Buscar'}</button>
      </div>
      {fresh && state.error && <p className="form-errors">{state.error}</p>}
      {fresh && state.results && (
        state.results.length === 0 ? <p className="muted small">Nada encontrado.</p> : (
          <ul className="price-list">
            {state.results.map((r, i) => (
              <li key={i} className={i === 0 ? 'best' : ''}>
                <a href={r.link} target="_blank" rel="noopener noreferrer">
                  <div><strong>{r.store}</strong></div>
                  <div className="muted small">{r.title}{r.delivery && ` · ${r.delivery}`}</div>
                </a>
                <div className="price-unit">{r.price}</div>
              </li>
            ))}
          </ul>
        )
      )}
      <p className="muted small">Via Google Shopping. Confirme no site da farmácia antes de comprar.</p>
    </Card>
  )
}
