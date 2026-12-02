import { createFileRoute, Link } from '@tanstack/react-router'
import { AppHeader, Card } from '@/components/ui'
import { toCents, fmtCents } from '@/lib/prices/money'
import { profileOf, useAppState } from '@/lib/store'
import { ESTIMATE_DAYS, monthlyEstimate } from '@/lib/gastos'
import { fmtNumber, unitName } from '@/lib/calc'
import { OffersLink } from '@/components/OffersLink'

export const Route = createFileRoute('/gastos')({
  component: Gastos,
})

interface Expense {
  month: string // YYYY-MM
  date: string
  label: string
  store: string
  cents: number
  profileId?: string
}

/** Monthly spending from what the person recorded as bought (purchases and "paguei" price records). */
function Gastos() {
  const s = useAppState()
  const items: Expense[] = []
  for (const m of s.meds) {
    for (const p of m.prices) {
      const c = toCents(p.price)
      if (p.bought && c) items.push({ month: p.date.slice(0, 7), date: p.date, label: m.name, store: p.store, cents: c, profileId: m.profileId })
    }
  }
  for (const r of s.reports ?? []) {
    if (r.paid) items.push({ month: r.date.slice(0, 7), date: r.date, label: 'Preço registrado no catálogo', store: r.store, cents: r.priceCents })
  }
  items.sort((a, b) => b.date.localeCompare(a.date))
  const months = [...new Set(items.map((i) => i.month))]
  const total = (m: string) => items.filter((i) => i.month === m).reduce((a, i) => a + i.cents, 0)
  const max = Math.max(1, ...months.map(total))
  const label = (m: string) => new Date(m + '-01T00:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  const est = monthlyEstimate(s.meds, s.logs)
  const fmtDate = (d: string) => new Date(d.length > 10 ? d : d + 'T12:00:00').toLocaleDateString('pt-BR')

  return (
    <main className="screen">
      <AppHeader title="Gastos" back />
      {est.lines.length > 0 && (
        <Card>
          <div className="card-head">
            <h2>Próximos {ESTIMATE_DAYS} dias (estimativa)</h2>
            {est.totalCents > 0 && <b>{est.withoutPrice ? 'pelo menos ' : ''}{fmtCents(est.totalCents)}</b>}
          </div>
          <ul className="hist">
            {est.lines.map((l) => (
              <li key={l.med.id}>
                <span>
                  {l.med.name}
                  <span className="muted tiny">
                    {' · '}{fmtNumber(l.units)} {unitName(l.med.unit, l.units)}
                    {l.basis ? ` × ${fmtCents(Math.round(l.basis.unitCents))} (último preço pago, ${fmtDate(l.basis.date)} · ${l.basis.store})` : ''}
                    {s.profiles.length > 1 ? ` · ${profileOf(s, l.med.profileId)?.name}` : ''}
                  </span>
                </span>
                {l.cents != null ? <b>{fmtCents(l.cents)}</b> : (
                  <span className="right-col">
                    <span className="muted tiny">sem preço registrado</span>
                    <OffersLink med={l.med} compact />
                  </span>
                )}
              </li>
            ))}
          </ul>
          <p className="muted tiny mt">
            Calculado com a dose prescrita e o último preço que <b>você registrou como pago</b>. Não é uma cotação: os preços nas farmácias podem ser diferentes.
            {est.withoutPrice > 0 && ` ${est.withoutPrice === 1 ? '1 remédio sem compra registrada não entra' : `${est.withoutPrice} remédios sem compra registrada não entram`} no total.`}
          </p>
        </Card>
      )}
      {items.length === 0 ? (
        <Card className="empty">
          <p className="muted">Registre suas compras na página de cada remédio para ver quanto gasta por mês.</p>
          <Link to="/" className="btn">Ver meus remédios</Link>
        </Card>
      ) : (
        <>
          <Card>
            <h2>Por mês</h2>
            <ul className="bars">
              {months.slice(0, 12).map((m) => (
                <li key={m}>
                  <span className="bar-label">{label(m)}</span>
                  <span className="bar"><span style={{ width: `${(total(m) / max) * 100}%` }} /></span>
                  <b>{fmtCents(total(m))}</b>
                </li>
              ))}
            </ul>
          </Card>
          {months.map((m) => (
            <Card key={m}>
              <div className="card-head"><h2 className="cap">{label(m)}</h2><b>{fmtCents(total(m))}</b></div>
              <ul className="hist">
                {items.filter((i) => i.month === m).map((i, k) => (
                  <li key={k}>
                    <span>{i.label}<span className="muted tiny"> · {i.store} · {new Date(i.date.length > 10 ? i.date : i.date + 'T12:00:00').toLocaleDateString('pt-BR')}{s.profiles.length > 1 && i.profileId ? ` · ${profileOf(s, i.profileId)?.name}` : ''}</span></span>
                    <b>{fmtCents(i.cents)}</b>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
          <p className="muted tiny center">Somente o que você registrou como comprado. Fica no seu aparelho e vai junto no backup.</p>
        </>
      )}
    </main>
  )
}
