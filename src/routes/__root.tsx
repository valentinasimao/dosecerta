import { createRootRoute, Link, Outlet, useRouterState } from '@tanstack/react-router'
import { useAppState, visibleMeds } from '@/lib/store'
import { forecast, scheduleFor } from '@/lib/calc'
import { useReminderLoop } from '@/lib/reminders'
import { StorageBanner } from '@/components/ui'
import { useEffect, useState } from 'react'
import { isNative } from '@/lib/native/notifications'
import { unlock, watchBackground } from '@/lib/native/lock'

// Page <head> (title, description, fonts, manifest) lives in index.html — this is a client-side app.
export const Route = createRootRoute({
  component: Root,
  errorComponent: ({ error }) => (
    <main className="screen">
      <div className="empty" role="alert">
        <h2>Algo deu errado nesta tela</h2>
        <p className="muted">Seus dados continuam salvos neste aparelho — este erro não apaga nada.</p>
        <div className="stack">
          <button className="btn" onClick={() => location.reload()}>Recarregar o app</button>
          <a href="#/" className="btn outline">Voltar ao início</a>
          <a href="#/dados" className="btn outline">Fazer backup dos dados</a>
        </div>
        <details className="mt"><summary className="small">Detalhes técnicos</summary><pre className="tiny" style={{ whiteSpace: 'pre-wrap' }}>{String((error as Error)?.message ?? error)}</pre></details>
      </div>
    </main>
  ),
  notFoundComponent: () => (
    <main className="screen">
      <div className="empty">
        <p>Página não encontrada.</p>
        <Link to="/" className="btn">Voltar ao início</Link>
      </div>
    </main>
  ),
})

function Root() {
  const path = useRouterState({ select: (s) => s.location.pathname })
  useReminderLoop()
  const lockOn = useAppState().settings.appLock === true && isNative()
  const [locked, setLocked] = useState(lockOn)
  useEffect(() => (lockOn ? watchBackground(() => setLocked(true)) : undefined), [lockOn])
  useEffect(() => {
    if (lockOn && locked) unlock().then((ok) => ok && setLocked(false))
  }, [lockOn, locked])

  if (lockOn && locked) {
    return (
      <div className="boot" role="dialog" aria-label="DoseCerta bloqueado">
        <div className="boot-mark">DoseCerta</div>
        <div className="boot-text">Bloqueado</div>
        <button className="btn mt" onClick={() => unlock().then((ok) => ok && setLocked(false))}>Desbloquear</button>
      </div>
    )
  }

  // The marketing page keeps its own full-width layout.
  if (path === '/sobre') return <Outlet />

  return (
    <div className="app">
      <StorageBanner />
      <Outlet />
      <TabBar path={path} />
    </div>
  )
}

function useAlertCount(): number {
  const s = useAppState()
  const meds = visibleMeds(s)
  const now = new Date()
  const stock = meds.filter((m) => forecast(m, s.logs, now).status !== 'ok').length
  const late = scheduleFor(meds, s.logs, now, now).filter((x) => x.status === 'late').length
  return stock + late
}

const TABS = [
  { to: '/', label: 'Início', icon: IconHome },
  { to: '/buscar', label: 'Buscar', icon: IconSearch },
  { to: '/escanear', label: 'Escanear', icon: IconScan },
  { to: '/alertas', label: 'Alertas', icon: IconBell },
] as const

function TabBar({ path }: { path: string }) {
  const alerts = useAlertCount()
  return (
    <div className="tabbar" role="navigation" aria-label="Navegação principal">
      {TABS.map(({ to, label, icon: Icon }) => {
        const active = to === '/' ? path === '/' || path.startsWith('/remedio') || path.startsWith('/novo') || path.startsWith('/editar') || path === '/perfis' : path.startsWith(to)
        return (
          <Link key={to} to={to} className={`tab${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined}>
            <span className="tab-icon">
              <Icon />
              {to === '/alertas' && alerts > 0 && <span className="tab-badge">{alerts}</span>}
            </span>
            {label}
          </Link>
        )
      })}
    </div>
  )
}

/* Simple line icons (no icon library needed) */
const svg = { width: 24, height: 24, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const
function IconHome() {
  return <svg {...svg}><path d="M3 10.5 12 3l9 7.5" /><path d="M5 9.5V21h14V9.5" /><path d="M10 21v-6h4v6" /></svg>
}
function IconSearch() {
  return <svg {...svg}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
}
function IconScan() {
  return <svg {...svg}><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" /><path d="M8 8v8M11 8v8M14 8v8M17 8v8" /></svg>
}
function IconBell() {
  return <svg {...svg}><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></svg>
}
