import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { AppHeader, Card } from '@/components/ui'
import { CatalogSourceNote, PresentationCard, SearchRowLink } from '@/components/catalog'
import { fmtMoney } from '@/lib/calc'
import { getItem, pmcRange, priceAt, sourceDate, stateRates, titleCase, useAsync, useCatalogIndex, useCatalogMeta } from '@/lib/catalog/catalog'
import { PHARMACIES } from '@/lib/pharmacies'
import { setIcms, useAppState } from '@/lib/store'

export const Route = createFileRoute('/catalogo/$id')({
  validateSearch: (s: Record<string, unknown>): { codigo?: string } =>
    s.codigo != null && String(s.codigo) ? { codigo: String(s.codigo).replace(/\D/g, '') } : {},
  component: CatalogProduct,
})

function CatalogProduct() {
  const { id } = Route.useParams()
  const { codigo } = Route.useSearch()
  const navigate = useNavigate()
  const s = useAppState()
  const meta = useCatalogMeta()
  const { data: item, loading, error } = useAsync(() => getItem(id), [id])
  const idx = useCatalogIndex(true)

  if (loading || meta === undefined) return <Screen><p className="muted center">Carregando…</p></Screen>
  if (error || !item || !meta) {
    return (
      <Screen>
        <Card className="empty">
          <p>{error ? 'Não foi possível abrir o catálogo agora (sem internet?).' : 'Apresentação não encontrada no catálogo atual.'}</p>
          <Link to="/buscar" className="btn">Buscar</Link>
        </Card>
      </Screen>
    )
  }

  const rates = stateRates(meta)
  const rate = s.settings.icms && rates.includes(s.settings.icms) ? s.settings.icms : null
  const range = pmcRange(item, meta)
  const pmc = rate ? priceAt(item, meta, 'pmc', rate) : null
  const pf = rate ? priceAt(item, meta, 'pf', rate) : null
  const siblings = idx.status === 'ready' ? idx.rows.filter((r) => r.produto === item.produto && r.laboratorio === (item.laboratorio ?? '') && r.id !== item.id) : []
  const perUnit = pmc != null && item.apresentacao.quantidade ? pmc / item.apresentacao.quantidade : null

  return (
    <Screen>
      <PresentationCard item={item}>
        <button className="btn block mt" onClick={() => navigate({ to: '/novo', search: { catalogo: item.id, ...(codigo ? { barcode: codigo } : {}) } })}>
          Adicionar ao meu tratamento
        </button>
      </PresentationCard>

      <Card>
        <h2>Preço máximo regulado (CMED)</h2>
        <p className="muted small">
          É o <b>teto legal</b> que farmácias podem cobrar — não é o preço praticado. Na farmácia o valor costuma ser
          bem menor. Varia com o ICMS do estado.
        </p>
        {item.restricao_hospitalar ? (
          <p className="info mt">Uso restrito a hospitais e clínicas: não tem preço máximo ao consumidor publicado.</p>
        ) : !range ? (
          <p className="muted small mt">Sem PMC publicado para esta apresentação.</p>
        ) : (
          <>
            <label className="field mt">
              <span>Alíquota de ICMS do seu estado</span>
              <select value={rate ?? ''} onChange={(e) => setIcms(e.target.value)}>
                <option value="">Escolha…</option>
                {rates.map((r) => <option key={r} value={r}>{r}%</option>)}
              </select>
            </label>
            <div className="reg-price">
              {pmc != null ? (
                <>
                  <div className="reg-price-big">{fmtMoney(pmc)}</div>
                  <div className="muted small">PMC com ICMS {rate}%{perUnit != null && ` · ${fmtMoney(perUnit)} por unidade`}</div>
                  {pf != null && <div className="muted tiny">Preço fábrica (PF): {fmtMoney(pf)}</div>}
                </>
              ) : (
                <div className="muted small">PMC entre <b>{fmtMoney(range[0])}</b> e <b>{fmtMoney(range[1])}</b>, conforme o estado.</div>
              )}
            </div>
            {item.preco_com_asterisco && <p className="muted tiny">Valor marcado com “*” na lista oficial da CMED.</p>}
          </>
        )}
        <p className="small mt"><b>Preços reais nas farmácias:</b> a comparação automática ainda não está disponível.</p>
        <div className="pharmacy-grid">
          {PHARMACIES.slice(0, 4).map((p) => (
            <a key={p.name} href={p.url(`${titleCase(item.produto)} ${item.apresentacao.dosagem ?? ''}`.trim())} target="_blank" rel="noopener noreferrer" className="pharmacy">
              <span className="pharmacy-dot" style={{ background: p.color }} />{p.name}<span className="ext">↗</span>
            </a>
          ))}
        </div>
      </Card>

      <Card>
        <h2>Informações regulatórias</h2>
        <dl className="facts">
          <Fact k="Princípio ativo" v={titleCase(item.substancias.join(' + '))} />
          <Fact k="Fabricante / detentor" v={item.laboratorio} />
          <Fact k="Tipo" v={item.tipo ?? item.anvisa?.categoria} />
          <Fact k="Receita" v={item.prescricao ?? (item.tarja ? item.tarja : 'Não informada na lista')} />
          <Fact k="Via (pela descrição)" v={item.apresentacao.via} />
          <Fact k="Classe terapêutica" v={item.classe} />
          <Fact k="Registro ANVISA" v={item.registro} />
          <Fact k="Situação do registro" v={item.anvisa?.situacao && `${item.anvisa.situacao}${item.anvisa.vencimento ? ` · vence ${item.anvisa.vencimento}` : ''}`} />
          <Fact k="Código GGREM" v={item.id} />
          <Fact k="Código(s) de barras" v={item.eans?.join(', ')} />
          <Fact k="Regime de preço" v={item.regime} />
          <Fact k="Lista PIS/COFINS" v={item.lista_pis_cofins} />
          <Fact k="CAP / CONFAZ 87 / ICMS 0%" v={[item.cap ? 'CAP' : null, item.confaz87 ? 'CONFAZ 87' : null, item.icms0 ? 'isento de ICMS' : null].filter(Boolean).join(' · ') || 'Não'} />
          {item.comercializado?.ano && <Fact k={`Comercializado em ${item.comercializado.ano}`} v={item.comercializado.valor == null ? null : item.comercializado.valor ? 'Sim' : 'Não'} />}
        </dl>
        <CatalogSourceNote date={sourceDate(meta, 'CMED')} />
      </Card>

      {siblings.length > 0 && (
        <Card>
          <h2>Outras apresentações de {titleCase(item.produto)}</h2>
          <div className="cat-rows">{siblings.map((r) => <SearchRowLink key={r.id} row={r} codigo={codigo} />)}</div>
        </Card>
      )}
      <p className="muted tiny center">O DoseCerta não recomenda trocar de marca ou formulação. Converse com seu médico ou farmacêutico.</p>
    </Screen>
  )
}

function Fact({ k, v }: { k: string; v?: string | null }) {
  if (!v) return null
  return (<><dt>{k}</dt><dd>{v}</dd></>)
}

function Screen({ children }: { children: React.ReactNode }) {
  return (
    <main className="screen">
      <AppHeader title="Catálogo oficial" back />
      {children}
    </main>
  )
}
