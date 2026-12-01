import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { AppHeader, buyByText, Card, SafetyNote, StockPill } from '@/components/ui'
import { PriceForm } from '@/components/PriceForm'
import { addDays, dateKey, fmtMoney, fmtNumber, forecast, takesOn, unitName, unitPrice, units, WEEKDAYS } from '@/lib/calc'
import { deleteMed, profileOf, removePrice, setStock, useAppState } from '@/lib/store'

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
        <div className="muted">{buyByText(f) ?? 'Defina horários para prever quando acaba.'}</div>
        {f.runOutAt && f.status !== 'out' && (
          <div className="small muted">
            Primeira dose sem estoque: {f.runOutAt.toLocaleDateString('pt-BR')} às {f.runOutAt.toTimeString().slice(0, 5)}
          </div>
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
                  <div><strong>{p.store}</strong> {p.bought ? '' : <span className="tag">visto</span>} {p === best && med.prices.length > 1 && <span className="tag green">melhor</span>}</div>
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

      <div className="row2">
        <Link to="/editar/$id" params={{ id: med.id }} className="btn outline">Editar</Link>
        <button className="btn danger" onClick={() => { if (confirm(`Excluir ${med.name} e o histórico de doses?`)) { deleteMed(med.id); navigate({ to: '/', replace: true }) } }}>Excluir</button>
      </div>
      {med.barcode && <p className="muted small center">Código de barras: {med.barcode}</p>}
      <SafetyNote />
    </main>
  )
}
