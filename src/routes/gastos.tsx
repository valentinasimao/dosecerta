import { createFileRoute, Link } from '@tanstack/react-router'
import { AppHeader, Card } from '@/components/ui'
import { toCents, fmtCents } from '@/lib/prices/money'
import { profileOf, useAppState } from '@/lib/store'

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

  return (
    <main className="screen">
      <AppHeader title="Gastos" back />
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
