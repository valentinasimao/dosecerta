import { Link, useRouter } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { fmtDay, type StockForecast } from '@/lib/calc'
import { profileOf, setActiveProfile, useAppState } from '@/lib/store'

export function AppHeader({ title, back }: { title?: string; back?: boolean }) {
  const s = useAppState()
  const router = useRouter()
  const active = s.activeProfileId === 'all' ? null : profileOf(s, s.activeProfileId)
  return (
    <header className="app-header">
      {back && <button className="icon-btn" onClick={() => router.history.back()} aria-label="Voltar">←</button>}
      {title ? (
        <h1 className="app-title">{title}</h1>
      ) : (
        <Link to="/" className="app-logo">Dose<span>Certa</span></Link>
      )}
      <Link to="/perfis" className="profile-pill" aria-label="Perfis e dados">
        <span className="dot" style={{ background: active?.color ?? '#fff' }} />
        {active?.name ?? 'Família'}
      </Link>
    </header>
  )
}

export function ProfileChips() {
  const s = useAppState()
  if (s.profiles.length < 2) return null
  return (
    <div className="chips" role="tablist" aria-label="Perfil">
      <button className={`chip${s.activeProfileId === 'all' ? ' on' : ''}`} onClick={() => setActiveProfile('all')}>Todos</button>
      {s.profiles.map((p) => (
        <button key={p.id} className={`chip${s.activeProfileId === p.id ? ' on' : ''}`} onClick={() => setActiveProfile(p.id)}>
          <span className="dot" style={{ background: p.color }} />
          {p.name}
        </button>
      ))}
    </div>
  )
}

export function StockPill({ f }: { f: StockForecast }) {
  if (f.status === 'out') return <span className="pill out">Acabou</span>
  if (f.daysLeft === Infinity) return <span className="pill ok">Sem previsão</span>
  const label = f.daysLeft === 0 ? 'Acaba hoje' : f.daysLeft === 1 ? '1 dia' : `${f.daysLeft} dias`
  return <span className={`pill ${f.status}`}>{label}</span>
}

export function buyByText(f: StockForecast): string | null {
  if (f.status === 'out') return 'Sem estoque para a próxima dose'
  if (!f.runOutAt || !f.buyBy) return null
  return f.status === 'low'
    ? `Comprar ${fmtDay(f.buyBy)} · acaba ${fmtDay(f.runOutAt)}`
    : `Acaba ${fmtDay(f.runOutAt)} · comprar até ${fmtDay(f.buyBy)}`
}

export function Card({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`card ${className}`}>{children}</section>
}

export function SafetyNote() {
  return (
    <p className="safety">
      O DoseCerta registra o tratamento exatamente como prescrito. Ele não altera doses nem sugere
      substituições — para isso, fale com seu médico ou farmacêutico.
    </p>
  )
}
