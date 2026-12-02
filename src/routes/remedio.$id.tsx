import type { Medication } from '@/lib/types'
import { OffersLink } from '@/components/OffersLink'
import { monthlyEstimate, ESTIMATE_DAYS } from '@/lib/gastos'
import { fmtCents } from '@/lib/prices/money'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { AppHeader, buyByText, Card, SafetyNote, StockPill } from '@/components/ui'
import { PriceForm } from '@/components/PriceForm'
import { addDays, dateKey, fmtMoney, fmtNumber, forecast, takesOn, unitName, unitPrice, units, WEEKDAYS } from '@/lib/calc'
import { addBarcode, archiveMed, deleteMed, discardStock, LIMITS, profileOf, removeBarcode, removePrice, setStock, useAppState } from '@/lib/store'
import { parseQty } from '@/lib/calc'
import type { StockReason } from '@/lib/types'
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
  const [mode, setMode] = useState<'none' | 'buy' | 'adjust' | 'discard'>(compra ? 'buy' : 'none')
  const [adjust, setAdjust] = useState('')
  const [adjustErr, setAdjustErr] = useState('')
  const [discardReason, setDiscardReason] = useState<'perda' | 'vencido'>('vencido')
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

      {med.archivedAt && (
        <div className="notice">
          Tratamento arquivado em {new Date(med.archivedAt).toLocaleDateString('pt-BR')}. Não aparece em Hoje, Alertas nem no calendário; o histórico continua aqui.{' '}
          <button className="link-btn" onClick={() => archiveMed(med.id, false)}>Reativar</button>
        </div>
      )}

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
        {mode === 'none' && <OffersLink med={med} block />}
        {mode === 'none' && <MonthlyCost med={med} />}
        {mode === 'none' && (
          <>
            <div className="row2 mt">
              <button className="btn" onClick={() => setMode('buy')}>+ Registrar compra</button>
              <button className="btn outline" onClick={() => { setAdjust(String(med.stock).replace('.', ',')); setAdjustErr(''); setMode('adjust') }}>Ajustar estoque</button>
            </div>
            {med.stock > 0 && (
              <button className="link-btn small mt" onClick={() => { setAdjust(''); setAdjustErr(''); setMode('discard') }}>Descartar unidades vencidas ou perdidas</button>
            )}
          </>
        )}
        {mode === 'buy' && <PriceForm med={med} onDone={() => setMode('none')} />}
        {mode === 'adjust' && (
          <form className="form sheet" onSubmit={(e) => {
            e.preventDefault()
            const n = parseQty(adjust)
            if (n === null || n < 0 || n > LIMITS.stock) { setAdjustErr('Informe um número entre 0 e 100.000.'); return }
            setStock(med.id, n); setMode('none')
          }}>
            <label className="field">
              <span>Quantas {unitName(med.unit)} você tem agora?</span>
              <input inputMode="decimal" value={adjust} onChange={(e) => setAdjust(e.target.value)} autoFocus />
            </label>
            {adjustErr && <div className="form-errors" role="alert">{adjustErr}</div>}
            <div className="row2">
              <button type="button" className="btn outline" onClick={() => setMode('none')}>Cancelar</button>
              <button type="submit" className="btn">Salvar</button>
            </div>
          </form>
        )}
        {mode === 'discard' && (
          <form className="form sheet" onSubmit={(e) => {
            e.preventDefault()
            const n = parseQty(adjust)
            if (n === null || n <= 0 || n > med.stock) { setAdjustErr(`Informe um número entre 0 e ${fmtNumber(med.stock)}.`); return }
            discardStock(med.id, n, discardReason); setMode('none')
          }}>
            <div className="chips">
              <button type="button" className={`chip${discardReason === 'vencido' ? ' on' : ''}`} onClick={() => setDiscardReason('vencido')}>Vencido</button>
              <button type="button" className={`chip${discardReason === 'perda' ? ' on' : ''}`} onClick={() => setDiscardReason('perda')}>Perdido ou danificado</button>
            </div>
            <label className="field">
              <span>Quantas {unitName(med.unit)} saem do estoque?</span>
              <input inputMode="decimal" value={adjust} onChange={(e) => setAdjust(e.target.value)} autoFocus />
            </label>
            {adjustErr && <div className="form-errors" role="alert">{adjustErr}</div>}
            <p className="muted small">Descarte medicamentos em pontos de coleta de farmácias, não no lixo comum.</p>
            <div className="row2">
              <button type="button" className="btn outline" onClick={() => setMode('none')}>Cancelar</button>
              <button type="submit" className="btn">Descartar</button>
            </div>
          </form>
        )}
      </Card>

      <Card>
        <div className="card-head"><h2>Como tomar</h2><Link to="/historico" search={{ med: med.id }} className="link small">Histórico de doses</Link></div>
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
        {med.archivedAt ? (
          <button className="btn danger" onClick={() => { if (confirm(`Excluir ${med.name} definitivamente? O histórico de doses, estoque e compras deste remédio também será apagado.`)) { deleteMed(med.id); navigate({ to: '/', replace: true }) } }}>Excluir</button>
        ) : (
          <button className="btn outline" onClick={() => { if (confirm(`Arquivar ${med.name}? Ele sai de Hoje, Alertas e do calendário. Histórico, compras e gastos continuam guardados.`)) archiveMed(med.id) }}>Encerrar tratamento</button>
        )}
      </div>
      <SafetyNote />
    </main>
  )
}

const REASON_LABEL: Record<StockReason, string> = {
  compra: 'Compra',
  'remocao-compra': 'Compra removida',
  ajuste: 'Ajuste de estoque',
  edicao: 'Estoque alterado na edição',
  inicial: 'Estoque inicial',
  dose: 'Dose',
  'dose-desfeita': 'Dose desfeita',
  perda: 'Perda ou dano',
  vencido: 'Vencido descartado',
}

/** The stock ledger for this medication, newest first. Doses recorded before V0.4 appear as estimates. */
function StockHistory({ medId, unit }: { medId: string; unit: Medication['unit'] }) {
  const s = useAppState()
  const [all, setAll] = useState(false)
  const med = s.meds.find((x) => x.id === medId)
  const ledgerDoseIds = new Set((s.stockEvents ?? []).filter((e) => e.doseLogId).map((e) => e.doseLogId))
  const logById = new Map(s.logs.map((l) => [l.id, l]))
  const events = [
    ...(s.stockEvents ?? []).filter((e) => e.medId === medId).map((e) => {
      const log = e.doseLogId ? logById.get(e.doseLogId) : undefined
      let label = REASON_LABEL[e.reason] ?? e.reason
      if (e.reason === 'dose' && log) label = `Dose das ${log.time} (${new Date(log.date + 'T00:00:00').toLocaleDateString('pt-BR')})`
      if (e.reason === 'dose' && log && log.dose !== undefined && log.deducted !== undefined && log.deducted < log.dose) label += ' — estoque insuficiente'
      return { at: e.at, delta: e.delta, label, estimated: false }
    }),
    // Doses recorded before V0.4 have no ledger entry; the amount is the current dose (an estimate).
    ...s.logs
      .filter((l) => l.medId === medId && l.status === 'taken' && l.deducted === undefined && !ledgerDoseIds.has(l.id))
      .map((l) => ({ at: l.at, delta: -(med?.dosePerTake ?? 0), label: `Dose das ${l.time}`, estimated: true })),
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
            <b className={e.delta >= 0 ? 'plus' : 'minus'}>{e.estimated ? '≈ ' : ''}{e.delta >= 0 ? '+' : ''}{fmtNumber(e.delta)} {unitName(unit, Math.abs(e.delta))}</b>
          </li>
        ))}
      </ul>
      {events.length > 5 && <button className="link-btn small" onClick={() => setAll(!all)}>{all ? 'Ver menos' : `Ver tudo (${events.length})`}</button>}
    </Card>
  )
}

/** Estimated cost of the next 30 days of this medicine, from the last purchase the person recorded. */
function MonthlyCost({ med }: { med: Medication }) {
  const s = useAppState()
  const line = monthlyEstimate([med], s.logs).lines[0]
  if (!line) return null
  return (
    <p className="small muted mt">
      {line.cents != null
        ? <>Custo estimado em {ESTIMATE_DAYS} dias: <b>{fmtCents(line.cents)}</b> ({fmtNumber(line.units)} {unitName(med.unit, line.units)} × último preço pago). <Link to="/gastos" className="link">Gastos</Link></>
        : <>Registre uma compra para ver o custo estimado por mês.</>}
    </p>
  )
}
