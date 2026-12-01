import { clearNotice, useNotice } from '@/lib/aviso'
import { Link, useRouter } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { fmtDay, type StockForecast } from '@/lib/calc'
import { dismissStorageIssue, profileOf, readRecoveryCopy, setActiveProfile, useAppState, useStorageIssue } from '@/lib/store'
import { saveFile } from '@/lib/files'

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

/** Shown on every screen when local data couldn't be read or saved. */
export function StorageBanner() {
  const issue = useStorageIssue()
  if (!issue) return null
  const text =
    issue.kind === 'corrupt'
      ? 'Não conseguimos ler os dados salvos neste aparelho. Guardamos uma cópia intacta — veja em Seus dados → Cópias de recuperação, ou restaure um backup.'
      : issue.kind === 'unavailable'
        ? 'Este navegador não permite salvar dados (modo privado?). O que você registrar agora pode se perder ao fechar o app.'
        : issue.kind === 'cofre'
          ? 'Os dados criptografados deste aparelho não puderam ser abertos (a chave de segurança não está disponível). Nada foi apagado. Veja Seus dados para restaurar um backup.'
          : issue.kind === 'conflict'
          ? 'Encontramos duas versões diferentes dos seus dados. Usamos a mais recente; a outra ficou guardada em Seus dados → Cópias de recuperação.'
          : 'Não foi possível salvar a última alteração (armazenamento cheio ou bloqueado). Faça um backup em Seus dados.'
  return (
    <div className="storage-banner" role="alert">
      <p>⚠️ {text}</p>
      <div className="presets">
        {issue.backupKey && (
          <button className="chip" onClick={() => {
            const raw = readRecoveryCopy(issue.backupKey!)
            if (raw) void saveFile('dosecerta-dados-recuperados.json', raw, 'application/json')
          }}>Baixar cópia</button>
        )}
        <Link to="/dados" className="chip">Seus dados</Link>
        <button className="chip" onClick={dismissStorageIssue}>Entendi</button>
      </div>
    </div>
  )
}

/** Shows the current short notice (src/lib/aviso.ts), if any. */
export function NoticeBar() {
  const msg = useNotice()
  if (!msg) return null
  return (
    <div className="notice" role="status">
      {msg}{' '}
      <button className="chip" onClick={clearNotice}>Entendi</button>
    </div>
  )
}
