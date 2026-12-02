import { useMemo, useState } from 'react'
import { Card } from './ui'
import { addDays, dateKey, fmtNumber, parseQty, unitName, unitsNeeded } from '@/lib/calc'
import { checkUnits, presentationCount } from '@/lib/units'
import { titleCase, useAsync } from '@/lib/catalog/catalog'
import { loadHistory, packageSpread, summarize } from '@/lib/prices/history'
import type { CatalogItem } from '@/lib/catalog/types'
import { fetchAllOffers } from '@/lib/prices/engine'
import { matchOffer } from '@/lib/prices/matching'
import { fmtCents, perUnit, toCents } from '@/lib/prices/money'
import { planPurchase, sortOffers, type SortKey } from '@/lib/prices/optimizer'
import { COMMUNITY_STATUS, PROVIDERS } from '@/lib/prices/providers'
import type { Offer } from '@/lib/prices/types'
import { applyOfferPolicy, CATEGORY_LABEL, policyFor, SUPPRESS_LABEL, type SuppressReason } from '@/lib/regulatory'
import { PHARMACIES } from '@/lib/pharmacies'
import { addReport, removeReport, setCep, useAppState } from '@/lib/store'
import type { Medication, UnitKind } from '@/lib/types'

const SORTS: { key: SortKey; label: string }[] = [
  { key: 'treatment', label: 'Menor custo para a quantidade do tratamento' },
  { key: 'package', label: 'Menor preço da embalagem' },
  { key: 'unit', label: 'Menor preço por unidade' },
  { key: 'total', label: 'Menor total com entrega' },
  { key: 'delivery_time', label: 'Entrega mais rápida' },
  { key: 'delivery_fee', label: 'Menor taxa de entrega' },
]

/**
 * Prices for ONE official presentation. Only offers whose barcode matches this presentation are
 * listed; other brands and presentations are never mixed in. What is shown is governed by the
 * regulatory policy for the medicine's category (src/config/regulatorio.ts).
 */
export function PriceComparison({ item, med }: { item: CatalogItem; med?: Medication }) {
  const s = useAppState()
  const policy = policyFor(item)
  const count = presentationCount(item)
  const unit = count.unit
  const pkg = count.perPackage ?? undefined
  // Purchase quantities only when the medication's unit and this package's unit match and the size is known.
  const units = med ? checkUnits(med, item, unitName) : count.perPackage !== null ? null : { ok: false as const, reason: count.why ?? '' }
  const [cepText, setCepText] = useState(s.settings.cep ?? '')
  const [days, setDays] = useState(30)
  const [manualNeed, setManualNeed] = useState('')
  const [sortChoice, setSort] = useState<SortKey>('treatment')
  const [showForm, setShowForm] = useState(false)

  // Quantity the treatment needs — read from the person's own schedule; never changed by the app.
  const fromTreatment = useMemo(() => {
    if (!med || !units?.ok) return null
    const now = new Date()
    const until = med.endDate ? new Date(med.endDate + 'T00:00:00') : addDays(now, days - 1)
    const need = unitsNeeded(med, s.logs, until, now)
    return { need, missing: Math.max(0, Math.ceil(need - med.stock)), until }
  }, [med, s.logs, days, units?.ok])
  const canPlan = !units || units.ok
  const sort: SortKey = !canPlan && (sortChoice === 'treatment' || sortChoice === 'unit') ? 'package' : sortChoice
  const needed = !canPlan ? 0 : manualNeed ? parseQty(manualNeed) ?? 0 : fromTreatment?.missing ?? 0

  const query = {
    catalogId: item.id,
    eans: item.eans ?? [],
    name: item.produto,
    activeIngredients: item.substancias,
    strength: item.apresentacao.concentracao ?? item.apresentacao.dosagem,
    form: item.apresentacao.forma,
    packageQuantity: pkg,
    manufacturer: item.laboratorio,
    cep: s.settings.cep,
  }
  const reportsKey = JSON.stringify([s.reports?.length, s.meds.map((m) => m.prices.length)])
  const { data, loading } = useAsync(() => fetchAllOffers(PROVIDERS, query), [item.id, s.settings.cep, reportsKey])

  // Exact presentation only. Your own records are tied to this presentation already.
  const isExact = (o: Offer) => o.providerId === 'reported' || matchOffer(item, o.product).level === 'exact'
  const current = (data?.current ?? []).filter(isExact)
  const ignored = (data?.current ?? []).length - current.length
  // Regulatory policy per offer (same rules as the feed generator): promotions without a verified
  // full price, conditional prices and disallowed links never reach the screen.
  const suppressed: Record<string, number> = {}
  const allowed = (list: Offer[]) =>
    list.flatMap((o) => {
      const r = applyOfferPolicy(o, policy)
      if ('suppressed' in r) {
        suppressed[r.suppressed] = (suppressed[r.suppressed] ?? 0) + 1
        return []
      }
      // official package size only; a feed's own count may use another unit
      return [{ ...r.offer, product: { ...r.offer.product, packageQuantity: pkg } }]
    })
  const retailAll = allowed(current.filter((o) => o.kind === 'live' || o.kind === 'feed'))
  // Out-of-stock offers are never part of a purchase recommendation or price ordering.
  const retail = retailAll.filter((o) => o.availability !== 'out_of_stock')
  const unavailable = retailAll.filter((o) => o.availability === 'out_of_stock')
  const mine = [...current, ...(data?.expired ?? [])].filter((o) => o.kind === 'reported').sort((a, b) => (b.verifiedAt ?? '').localeCompare(a.verifiedAt ?? ''))
  const expiredRetail = (data?.expired ?? []).filter((o) => o.kind !== 'reported' && isExact(o))
  const undatedRetail = (data?.undated ?? []).filter((o) => o.kind !== 'reported' && isExact(o))
  const cepSupported = PROVIDERS.some((p) => p.supportsCep && p.kind !== 'reported')

  const ordered = policy.priceSorting ? sortOffers(retail, sort, needed || undefined) : [...retail].sort((a, b) => a.pharmacyName.localeCompare(b.pharmacyName))
  const retailStatuses = data?.outcomes.filter((o) => o.provider.kind !== 'reported') ?? []

  return (
    <Card>
      <div className="card-head">
        <h2>Preços nas farmácias</h2>
        <span className="tag">{CATEGORY_LABEL[policy.category]}</span>
      </div>
      <p className="muted small">
        Somente esta apresentação exata (mesmo código de barras). Outras marcas e apresentações não são comparadas.
      </p>

      {/* Treatment quantity */}
      {!canPlan ? (
        <div className="need-box">
          <div className="small"><b>Quantidade para o tratamento não calculada.</b></div>
          <div className="muted small">{units && !units.ok ? units.reason : ''}</div>
          <div className="muted tiny">Os preços abaixo são por embalagem. Confira na receita e na embalagem quanto você precisa.</div>
        </div>
      ) : (
      <div className="need-box">
        {fromTreatment ? (
          <>
            <div className="small">
              Pelo seu tratamento com <b>{med!.name}</b>
              {med!.endDate ? <> até {new Date(med!.endDate + 'T00:00:00').toLocaleDateString('pt-BR')}</> : (
                <> nos próximos{' '}
                  <select className="inline-select" value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Período">
                    {[7, 15, 30, 60, 90].map((d) => <option key={d} value={d}>{d} dias</option>)}
                  </select></>
              )}
              : precisa de <b>{fmtNumber(fromTreatment.need)} {unitName(unit, fromTreatment.need)}</b>, tem {fmtNumber(med!.stock)} →{' '}
              <b>faltam {fmtNumber(fromTreatment.missing)}</b>.
            </div>
            <div className="muted tiny">Calculado a partir da dose e dos horários que você cadastrou. O DoseCerta não altera o tratamento.</div>
          </>
        ) : (
          <div className="muted small">Informe quantas {unitName(unit)} precisa comprar para comparar o custo total.</div>
        )}
        <label className="field mt">
          <span>Quantidade a comprar ({unitName(unit)})</span>
          <input inputMode="decimal" value={manualNeed} onChange={(e) => setManualNeed(e.target.value)} placeholder={fromTreatment ? String(fromTreatment.missing) : 'Ex: 12'} />
        </label>
        {pkg && <div className="muted tiny">Cada embalagem: {fmtNumber(pkg)} {unitName(unit, pkg)} (descrição oficial).</div>}
      </div>
      )}

      {/* Retail offers */}
      {!policy.retailListing ? (
        <p className="info mt">{policy.note}</p>
      ) : (
        <>
          {policy.note && <p className="muted tiny mt">{policy.note}</p>}
          <div className="row2 mt">
            {cepSupported ? (
              <label className="field">
                <span>CEP (5 primeiros dígitos)</span>
                <input inputMode="numeric" value={cepText} maxLength={9} onChange={(e) => setCepText(e.target.value)} onBlur={() => setCep(cepText)} placeholder="Ex: 01310" />
              </label>
            ) : (
              <p className="muted tiny">
                As fontes de preço atuais não informam preço nem estoque por CEP: os valores são das lojas online, sem garantia de entrega ou disponibilidade na sua região. Confira no site antes de comprar.
              </p>
            )}
            {policy.priceSorting && retail.length > 1 && (
              <label className="field">
                <span>Ordenar por</span>
                <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
                  {SORTS.filter((x) => canPlan || (x.key !== 'treatment' && x.key !== 'unit')).map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
                </select>
              </label>
            )}
          </div>
          {loading ? (
            <p className="muted small mt">Consultando fontes de preço…</p>
          ) : retail.length === 0 ? (
            <div className="empty-prices mt">
              <b>Nenhum preço atual disponível para esta apresentação.</b>
              <div className="muted small">Não mostramos preços estimados ou simulados.</div>
            </div>
          ) : (
            <ul className="offer-list mt">
              {ordered.map((o) => <OfferRow key={o.id} o={o} needed={needed} unit={unit} discounts={policy.discounts} affiliate={policy.affiliateLinks} links={policy.pharmacyLinks} />)}
            </ul>
          )}
          {policy.priceSorting && <SavingsLine offers={retail} />}
          <HistorySection catalogId={item.id} />
          {unavailable.length > 0 && (
            <details className="mt"><summary className="small">Indisponíveis no momento ({unavailable.length})</summary>
              <ul className="offer-list">{unavailable.map((o) => <OfferRow key={o.id} o={o} needed={0} unit={unit} discounts={policy.discounts} affiliate={false} links={policy.pharmacyLinks} expired />)}</ul>
            </details>
          )}
          {ignored > 0 && <p className="muted tiny">{ignored} oferta(s) sem código de barras confirmado foram ignoradas.</p>}
          {Object.keys(suppressed).length > 0 && (
            <p className="muted tiny">
              Não exibidas: {Object.entries(suppressed).map(([k, n]) => `${n} por ${SUPPRESS_LABEL[k as SuppressReason]}`).join('; ')}.
            </p>
          )}
          {undatedRetail.length > 0 && (
            <p className="muted tiny">{undatedRetail.length} oferta(s) sem data de verificação pela fonte não são mostradas como preço atual.</p>
          )}
          {expiredRetail.length > 0 && (
            <details className="mt"><summary className="small">Preços antigos ({expiredRetail.length}) — não são atuais</summary>
              <ul className="offer-list">{expiredRetail.map((o) => <OfferRow key={o.id} o={o} needed={needed} unit={unit} discounts={false} affiliate={false} links={false} expired />)}</ul>
            </details>
          )}
          <details className="mt sources">
            <summary className="small">Fontes de preço</summary>
            <ul className="small">
              {retailStatuses.map(({ provider, status }) => (
                <li key={provider.id}>
                  <b>{provider.name}:</b>{' '}
                  {status.state === 'ok' ? `consultado (${status.offers.length} oferta(s))` : status.state === 'not_configured' ? status.message : status.state === 'timeout' ? 'não respondeu a tempo' : `erro (${status.message})`}
                </li>
              ))}
              <li>{COMMUNITY_STATUS}</li>
            </ul>
          </details>
        </>
      )}

      {/* The person's own price history — always available */}
      <div className="mt">
        <div className="card-head">
          <h3 className="h3">Seus registros de preço</h3>
          <button className="chip" onClick={() => setShowForm(!showForm)}>{showForm ? 'Fechar' : '+ Registrar preço'}</button>
        </div>
        {showForm && <ReportForm item={item} unit={unit} pkg={pkg} onDone={() => setShowForm(false)} />}
        {mine.length === 0 ? (
          <p className="muted small">Registre o que você pagou ou viu (ex.: um post de outra paciente). Fica só no seu aparelho.</p>
        ) : (
          <ul className="offer-list">
            {mine.map((o) => <OfferRow key={o.id} o={o} needed={needed} unit={unit} discounts={false} affiliate={false} links={false} own />)}
          </ul>
        )}
      </div>

      {policy.pharmacyLinks && (
        <div className="mt">
          <div className="muted small">Pesquisar esta apresentação nos sites das farmácias:</div>
          <div className="pharmacy-grid">
            {PHARMACIES.slice(0, 4).map((p) => (
              <a key={p.name} href={p.url(item.eans?.[0] ?? `${titleCase(item.produto)} ${item.apresentacao.dosagem ?? ''}`)} target="_blank" rel="noopener noreferrer" className="pharmacy">
                <span className="pharmacy-dot" style={{ background: p.color }} />{p.name}<span className="ext">↗</span>
              </a>
            ))}
          </div>
        </div>
      )}
    </Card>
  )
}

function OfferRow({ o, needed, unit, discounts, affiliate, links, own, expired }: {
  o: Offer; needed: number; unit: UnitKind; discounts: boolean; affiliate: boolean; links: boolean; own?: boolean; expired?: boolean
}) {
  // Promotions reach this row only when the policy allows them AND the full price is known (applyOfferPolicy).
  const showPromo = discounts && o.fullPrice != null && o.fullPrice > o.packagePrice
  const price = o.packagePrice
  const plan = needed > 0 ? planPurchase(o, needed) : null
  const qty = o.product.packageQuantity
  const href = links ? (affiliate && o.affiliateUrl) || o.url : undefined
  const when = o.verifiedAt ? new Date(o.verifiedAt) : null
  const fmtWhen = (d: Date) => d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
  return (
    <li className={`offer${expired ? ' expired' : ''}`}>
      <div className="offer-main">
        <div className="offer-name">{o.pharmacyName}</div>
        <div className="muted tiny">
          {o.source} · {own ? when?.toLocaleDateString('pt-BR') : when ? `preço informado pela fonte em ${fmtWhen(when)}` : 'sem data da fonte'}
          {!own && o.importedAt && ` · importado em ${fmtWhen(new Date(o.importedAt))}`}
          {!own && o.availability !== 'unknown' && ` · ${o.availability === 'in_stock' ? 'em estoque' : 'sem estoque'}`}
          {o.coverage && ` · ${o.coverage}`}
        </div>
        {o.condition && discounts && <div className="tiny cond">Condição: {o.condition.description}</div>}
        {!own && (
          <div className="tiny muted">
            Entrega: {o.deliveryFee == null ? 'valor não informado' : o.deliveryFee === 0 ? 'grátis' : fmtCents(o.deliveryFee)}
            {o.freeDeliveryFrom != null && ` (grátis acima de ${fmtCents(o.freeDeliveryFrom)})`}
            {o.deliveryDays && ` · ${o.deliveryDays.min}–${o.deliveryDays.max} dia(s)`}
          </div>
        )}
        {plan && (
          <div className="tiny plan">
            {plan.packages} emb. = {fmtNumber(plan.unitsBought)} {unitName(unit, plan.unitsBought)} ({plan.excessUnits > 0 ? `sobram ${fmtNumber(plan.excessUnits)}` : 'sem sobra'}) ·{' '}
            {plan.total != null ? <b>total {fmtCents(plan.total)}</b> : <>itens {fmtCents(plan.itemsTotal)} + entrega ?</>}
          </div>
        )}
        {href && <a className="link tiny" href={href} target="_blank" rel="noopener noreferrer">Ver no site da farmácia ↗</a>}
      </div>
      <div className="offer-price">
        <div className="offer-pkg">{fmtCents(price)}</div>
        {showPromo && <div className="tiny muted">preço integral {fmtCents(o.fullPrice!)}</div>}
        {qty ? <div className="tiny muted">{fmtNumber(qty)} {unitName(unit, qty)} · {fmtCents(perUnit(price, qty)!)}/{unitName(unit, 1)}</div> : <div className="tiny muted">quantidade não informada</div>}
        {own && <button className="link-btn tiny" onClick={() => { if (o.id.startsWith('report:') && confirm('Remover este registro?')) removeReport(o.id.slice(7)) }} hidden={!o.id.startsWith('report:')}>remover</button>}
      </div>
    </li>
  )
}

function ReportForm({ item, unit, pkg, onDone }: { item: CatalogItem; unit: UnitKind; pkg?: number; onDone: () => void }) {
  const [store, setStore] = useState('')
  const [units, setUnits] = useState(pkg ? String(pkg) : '')
  const [price, setPrice] = useState('')
  const [date, setDate] = useState(dateKey(new Date()))
  const [paid, setPaid] = useState(true)
  const [region, setRegion] = useState('')
  const [err, setErr] = useState('')
  return (
    <form className="form sheet" onSubmit={(e) => {
      e.preventDefault()
      const cents = toCents(price)
      const u = Number(units.replace(',', '.'))
      if (!store.trim()) return setErr('Informe a farmácia.')
      if (!cents) return setErr('Informe o preço total.')
      if (!(u > 0)) return setErr(`Informe quantas ${unitName(unit)} vieram.`)
      addReport({ catalogId: item.id, ean: item.eans?.[0], store: store.trim(), units: u, priceCents: cents, date, paid, region: region.trim() || undefined })
      onDone()
    }}>
      {err && <div className="form-errors">{err}</div>}
      <div className="presets">
        <button type="button" className={`chip${paid ? ' on' : ''}`} onClick={() => setPaid(true)}>Paguei</button>
        <button type="button" className={`chip${!paid ? ' on' : ''}`} onClick={() => setPaid(false)}>Vi o preço</button>
      </div>
      <label className="field"><span>Farmácia</span><input value={store} onChange={(e) => setStore(e.target.value)} placeholder="Ex: Drogasil" /></label>
      <div className="row2">
        <label className="field"><span>Quantidade ({unitName(unit)})</span><input inputMode="decimal" value={units} onChange={(e) => setUnits(e.target.value)} /></label>
        <label className="field"><span>Preço total (R$)</span><input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="Ex: 218,00" /></label>
      </div>
      <div className="row2">
        <label className="field"><span>Data</span><input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="field"><span>Cidade/UF (opcional)</span><input value={region} onChange={(e) => setRegion(e.target.value)} placeholder="Ex: Recife/PE" /></label>
      </div>
      <p className="muted tiny">Fica só neste aparelho. Não pedimos CPF, receita nem nome.</p>
      <div className="row2"><button type="button" className="btn outline" onClick={onDone}>Cancelar</button><button className="btn" type="submit">Salvar</button></div>
    </form>
  )
}

/** "Economia potencial": highest vs lowest current package price of this exact presentation. */
function SavingsLine({ offers }: { offers: Offer[] }) {
  const r = packageSpread(offers)
  if (!r || r.diff <= 0) return null
  return (
    <p className="savings mt" role="note">
      Economia potencial entre o maior e o menor preço da embalagem: <b>{fmtCents(r.diff)}</b> ({r.pct.toLocaleString('pt-BR')}%)
      <span className="muted tiny"> · {r.pharmacies} farmácias com preço atual · sem frete</span>
    </p>
  )
}

/** Price history from real published offers only. Hidden until there is any. */
function HistorySection({ catalogId }: { catalogId: string }) {
  const { data } = useAsync(() => loadHistory(catalogId), [catalogId])
  if (!data) return null
  const today = dateKey(new Date())
  const rows = Object.entries(data).map(([id, s]) => summarize(id, s, today)).filter((x) => x != null)
  if (!rows.length) return null
  const day = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('pt-BR')
  return (
    <details className="mt">
      <summary className="small">Histórico de preços (90 dias)</summary>
      <ul className="hist small">
        {rows.map((r) => (
          <li key={r.pharmacyId}>
            <span>
              {r.nome}
              <span className="muted tiny"> · menor {fmtCents(r.lowest.cents)} em {day(r.lowest.day)} · maior {fmtCents(r.highest.cents)} · listado até {day(r.visto)}</span>
            </span>
            <b>{fmtCents(r.current)}</b>
          </li>
        ))}
      </ul>
      <p className="muted tiny">Somente preços publicados pelas fontes autorizadas, nos dias em que foram consultados. Dias sem consulta não são preenchidos.</p>
    </details>
  )
}
