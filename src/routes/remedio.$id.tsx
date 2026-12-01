import type { Medication } from '@/lib/types'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { AppHeader, buyByText, Card, SafetyNote, StockPill } from '@/components/ui'
import { PriceForm } from '@/components/PriceForm'
import { addDays, dateKey, fmtMoney, fmtNumber, forecast, takesOn, unitName, unitPrice, units, WEEKDAYS } from '@/lib/calc'
import { addBarcode, deleteMed, profileOf, removeBarcode, removePrice, setStock, useAppState } from '@/lib/store'
import { barcodesOf } from '@/lib/calc'

export const Route = createFileRoute('/remedio/$id')({
  validateSearch: (s: Record<string, unknown>): { compra?: boolean } => (s.compra ? { compra: true } : {}),
  component: MedDetail,
})

function MedDetail() {
  const { id } = Route.useParams()
  const { compra } = Route.useSearch()
  const s = useAppState()
  const navigate = useNavigate()
  const med = s.meds.find((m) => m.id === id)
  const [mode, setMode] = useState<'none' | 'buy' | 'adjust'>(compra ? 'buy' : 'none')
  const [adjust, setAdjust] = useState('')
  const [newCode, setNewCode] = useState('')

  if (!med) {
    return (
      <main className="screen">
        <AppHeader back />
        <div className="empty"><p>Remédio não encontrado.</p><Link to="/" className="btn">Início</Link></div>
      </main>
    )
  }

  const now = new Date()
  const f = forecast(med, s.logs, now)
  const profile = profileOf(s, med.profileId)
  const best = [...med.prices].sort((a, b) => unitPrice(a) - unitPrice(b))[0]

  // Adherence over the last 7 days (not counting today).
  let scheduled = 0
  let taken = 0
  for (let i = 1; i <= 7; i++) {
    const day = addDays(now, -i)
    if (day < new Date(med.createdAt) && dateKey(day) !== dateKey(new Date(med.createdAt))) continue
    if (!takesOn(med, day)) continue
    scheduled += med.times.length
    taken += s.logs.filter((l) => l.medId === med.id && l.date === dateKey(day) && l.status === 'taken').length
  }

  return (
    <main className="screen">
      <AppHeader back />
      <div className="detail-head">
        <div>
          <h1 className="detail-name">{med.name}</h1>
          <div className="muted">
            {[med.activeIngredient, med.strength].filter(Boolean).join(' · ') || 'Sem princípio ativo informado'}
          </div>
          {s.profiles.length > 1 && profile && (
            <div className="small"><span className="dot" style={{ background: profile.color }} /> {profile.name}</div>
          )}
        </div>
        <StockPill f={f} />
      </div>

      <Card className="stock-card">
        <div className="stock-big">
          {fmtNumber(med.stock)} <span>{unitName(med.unit, med.stock)}</span>
        </div>
        <div className="muted">{f.coversUntilEnd ? 'O estoque cobre até o fim do tratamento.' : buyByText(f) ?? 'Defina horários para prever quando acaba.'}</div>
        {f.runOutAt && f.status !== 'out' && (
          <div className="small muted">
            Primeira dose sem estoque: {f.runOutAt.toLocaleDateString('pt-BR')} às {f.runOutAt.toTimeString().slice(0, 5)}
          </div>
        )}
        {mode === 'none' && med.catalogo && (
          <Link to="/catalogo/$id" params={{ id: med.catalogo.id }} search={{ med: med.id }} className="btn outline block mt">Comparar preços desta apresentação</Link>
        )}
        {mode === 'none' && (
          <div className="row2 mt">
            <button className="btn" onClick={() => setMode('buy')}>+ Registrar compra</button>
            <button className="btn outline" onClick={() => { setAdjust(String(med.stock).replace('.', ',')); setMode('adjust') }}>Ajustar estoque</button>
          </div>
        )}
        {mode === 'buy' && <PriceForm med={med} onDone={() => setMode('none')} />}
        {mode === 'adjust' && (
          <form className="form sheet" onSubmit={(e) => { e.preventDefault(); const n = Number(adjust.replace(',', '.')); if (n >= 0) { setStock(med.id, n); setMode('none') } }}>
            <label className="field">
              <span>Quantas {unitName(med.unit)} você tem agora?</span>
              <input inputMode="decimal" value={adjust} onChange={(e) => setAdjust(e.target.value)} autoFocus />
            </label>
            <div className="row2">
              <button type="button" className="btn outline" onClick={() => setMode('none')}>Cancelar</button>
              <button type="submit" className="btn">Salvar</button>
            </div>
          </form>
        )}
      </Card>

      <Card>
        <h2>Como tomar</h2>
        <p>
          {units(med.dosePerTake, med.unit)} às {med.times.join(', ')}
          <br />
          <span className="muted">
            {med.daysOfWeek.length ? med.daysOfWeek.map((d) => WEEKDAYS[d]).join(', ') : 'Todos os dias'}
            {med.startDate && ` · desde ${new Date(med.startDate + 'T00:00:00').toLocaleDateString('pt-BR')}`}
            {med.endDate ? ` · até ${new Date(med.endDate + 'T00:00:00').toLocaleDateString('pt-BR')}` : ' · uso contínuo'}
            {scheduled > 0 && ` · últimos 7 dias: ${taken}/${scheduled} doses registradas`}
          </span>
        </p>
        {med.notes && <p className="small">📝 {med.notes}</p>}
      </Card>

      <Card>
        <div className="card-head">
          <h2>Preços</h2>
          <Link to="/buscar" search={{ q: med.activeIngredient || med.name }} className="link">Comparar →</Link>
        </div>
        {med.prices.length === 0 ? (
          <p className="muted small">Registre quanto pagou em cada compra para saber onde sai mais barato por {unitName(med.unit, 1)}.</p>
        ) : (
          <ul className="price-list">
            {med.prices.map((p) => (
              <li key={p.id} className={p === best && med.prices.length > 1 ? 'best' : ''}>
                <div>
                  <div><strong>{p.store}</strong> {p.bought ? '' : <span className="tag">visto</span>} {p === best && med.prices.length > 1 && <span className="tag green">menor R$/un.</span>}</div>
                  <div className="muted small">{new Date(p.date).toLocaleDateString('pt-BR')} · {units(p.units, med.unit)}{p.price > 0 && ` por ${fmtMoney(p.price)}`}</div>
                </div>
                <div className="price-right">
                  {p.price > 0 && <div className="price-unit">{fmtMoney(unitPrice(p))}<span>/{unitName(med.unit, 1)}</span></div>}
                  <button className="icon-btn small" onClick={() => { if (confirm(p.bought ? 'Remover esta compra? As unidades saem do estoque.' : 'Remover este preço?')) removePrice(med.id, p.id) }} aria-label="Remover">×</button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <StockHistory medId={med.id} unit={med.unit} />

      <Card>
        <h2>Embalagem</h2>
        {med.catalogo ? (
          <p className="small">
            Catálogo oficial: <Link to="/catalogo/$id" params={{ id: med.catalogo.id }} className="link">{med.catalogo.produto} — {med.catalogo.apresentacao}</Link>
          </p>
        ) : (
          <p className="muted small">Não vinculado ao catálogo oficial. <Link to="/buscar" search={{ q: med.activeIngredient || med.name }} className="link">Encontrar no catálogo</Link></p>
        )}
        <div className="small mt"><b>Códigos de barras</b></div>
        {barcodesOf(med).length === 0 ? (
          <p className="muted small">Nenhum. Escaneie a caixa para reconhecer este remédio depois.</p>
        ) : (
          <ul className="code-list">
            {barcodesOf(med).map((c) => (
              <li key={c}>
                <span>{c}</span>
                <button className="icon-btn small" aria-label={`Remover código ${c}`} onClick={() => { if (confirm(`Remover o código ${c}?`)) removeBarcode(med.id, c) }}>×</button>
              </li>
            ))}
          </ul>
        )}
        <form className="searchbar mt" onSubmit={(e) => { e.preventDefault(); if (newCode.replace(/\D/g, '')) { addBarcode(med.id, newCode); setNewCode('') } }}>
          <input inputMode="numeric" value={newCode} onChange={(e) => setNewCode(e.target.value)} placeholder="Adicionar outro código" aria-label="Novo código de barras" />
          <button className="btn" type="submit">Adicionar</button>
        </form>
      </Card>

      <div className="row2">
        <Link to="/editar/$id" params={{ id: med.id }} className="btn outline">Editar</Link>
        <button className="btn danger" onClick={() => { if (confirm(`Excluir ${med.name} e o histórico de doses?`)) { deleteMed(med.id); navigate({ to: '/', replace: true }) } }}>Excluir</button>
      </div>
      <SafetyNote />
    </main>
  )
}

/** Purchases, adjustments and doses for this medication, newest first. */
function StockHistory({ medId, unit }: { medId: string; unit: Medication['unit'] }) {
  const s = useAppState()
  const [all, setAll] = useState(false)
  const events = [
    ...(s.stockEvents ?? []).filter((e) => e.medId === medId).map((e) => ({ at: e.at, delta: e.delta, label: e.reason === 'compra' ? 'Compra' : e.reason === 'ajuste' ? 'Ajuste de estoque' : 'Compra removida' })),
    ...s.logs.filter((l) => l.medId === medId && l.status === 'taken').map((l) => {
      const m = s.meds.find((x) => x.id === medId)
      return { at: l.at, delta: -(m?.dosePerTake ?? 0), label: `Dose das ${l.time}` }
    }),
  ].sort((a, b) => b.at.localeCompare(a.at))
  if (events.length === 0) return null
  const shown = all ? events : events.slice(0, 5)
  return (
    <Card>
      <h2>Histórico de estoque</h2>
      <ul className="hist">
        {shown.map((e, i) => (
          <li key={i}>
            <span>{e.label}<span className="muted tiny"> · {new Date(e.at).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}</span></span>
            <b className={e.delta >= 0 ? 'plus' : 'minus'}>{e.delta >= 0 ? '+' : ''}{fmtNumber(e.delta)} {unitName(unit, Math.abs(e.delta))}</b>
          </li>
        ))}
      </ul>
      {events.length > 5 && <button className="link-btn small" onClick={() => setAll(!all)}>{all ? 'Ver menos' : `Ver tudo (${events.length})`}</button>}
    </Card>
  )
}
