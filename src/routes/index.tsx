import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { AppHeader, buyByText, Card, ProfileChips, StockPill } from '@/components/ui'
import { forecast, scheduleFor, units, type Slot } from '@/lib/calc'
import { backupDue, logDose, profileOf, snoozeBackupReminder, undoDose, useAppState, visibleMeds } from '@/lib/store'

export const Route = createFileRoute('/')({
  component: Home,
})

/** Re-render every minute so "agora / atrasada" stays current. */
function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 60_000)
    return () => clearInterval(id)
  }, [])
  return now
}

function greeting(d: Date) {
  const h = d.getHours()
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
}

function Home() {
  const s = useAppState()
  const now = useNow()
  const meds = visibleMeds(s)
  const slots = scheduleFor(meds, s.logs, now, now)
  const next = slots.find((x) => x.status === 'now' || x.status === 'late') ?? slots.find((x) => x.status === 'upcoming')
  const active = s.activeProfileId === 'all' ? null : profileOf(s, s.activeProfileId)
  const showWho = s.activeProfileId === 'all' && s.profiles.length > 1
  const done = slots.filter((x) => x.status === 'taken').length

  return (
    <main className="screen">
      <AppHeader />
      <div className="hello">
        <div className="hello-small">{greeting(now)},</div>
        <div className="hello-name">{active && active.name !== 'Eu' ? active.name : 'seu tratamento'}</div>
      </div>
      <ProfileChips />

      {meds.length === 0 ? (
        <EmptyState />
      ) : (
        <>
          {next && (
            <div className="next-card">
              <div className="next-label">{next.status === 'late' ? 'Dose atrasada' : next.status === 'now' ? 'Agora' : 'Próxima dose'}</div>
              <div className="next-name">{next.med.name}</div>
              <div className="next-time">
                ⏰ {next.time} · {units(next.med.dosePerTake, next.med.unit)}
                {showWho && ` · ${profileOf(s, next.med.profileId)?.name}`}
              </div>
              <div className="next-actions">
                <button className="btn" onClick={() => logDose(next.med.id, next.date, next.time, 'taken')}>✓ Tomei</button>
                <button className="btn ghost-light" onClick={() => logDose(next.med.id, next.date, next.time, 'skipped')}>Pular</button>
              </div>
            </div>
          )}

          <Card>
            <div className="card-head">
              <h2>Hoje</h2>
              <span className="muted">{done}/{slots.length} doses</span>
            </div>
            {slots.length === 0 ? (
              <p className="muted">Nenhuma dose programada para hoje.</p>
            ) : (
              <ul className="slot-list">
                {slots.map((x) => (
                  <SlotRow key={x.med.id + x.time} slot={x} who={showWho ? profileOf(s, x.med.profileId)?.name : undefined} />
                ))}
              </ul>
            )}
          </Card>

          <Card>
            <div className="card-head">
              <h2>Estoque</h2>
              <span>
                <Link to="/gastos" className="link">Gastos</Link>
                <span className="muted"> · </span>
                <Link to="/novo" className="link">+ Adicionar</Link>
              </span>
            </div>
            <ul className="med-rows">
              {meds
                .map((m) => ({ m, f: forecast(m, s.logs, now) }))
                .sort((a, b) => a.f.daysLeft - b.f.daysLeft)
                .map(({ m, f }) => (
                  <li key={m.id}>
                    <Link to="/remedio/$id" params={{ id: m.id }} className="med-row">
                      <div className="med-row-main">
                        <div className="med-row-name">
                          {showWho && <span className="dot" style={{ background: profileOf(s, m.profileId)?.color }} />}
                          {m.name}
                        </div>
                        <div className="muted small">
                          {units(m.stock, m.unit)} · {buyByText(f) ?? 'sem horários definidos'}
                        </div>
                      </div>
                      <StockPill f={f} />
                    </Link>
                  </li>
                ))}
            </ul>
          </Card>
        </>
      )}

      {backupDue(s, now) && (
        <div className="notice info" role="status">
          {s.settings.lastBackupAt ? 'Faz mais de 30 dias desde o último backup.' : 'Você ainda não tem backup.'} Se o celular for trocado ou o navegador apagar os dados, só um backup recupera seus registros.
          <div className="presets mt">
            <Link to="/dados" className="chip on">Fazer backup</Link>
            <button className="chip" onClick={() => snoozeBackupReminder(7)}>Lembrar depois</button>
          </div>
        </div>
      )}

      <ArchivedList />

      <Link to="/novo" className="fab" aria-label="Adicionar remédio">+</Link>
    </main>
  )
}

function SlotRow({ slot, who }: { slot: Slot; who?: string }) {
  const { med, time, date, status } = slot
  const doneish = status === 'taken' || status === 'skipped'
  return (
    <li className={`slot ${status}`}>
      <div className="slot-time">{time}</div>
      <div className="slot-main">
        <div className="slot-name">{med.name}</div>
        <div className="muted small">
          {units(med.dosePerTake, med.unit)}
          {who && ` · ${who}`}
          {status === 'late' && ' · atrasada'}
          {status === 'skipped' && ' · pulada'}
        </div>
      </div>
      {doneish ? (
        <button className="slot-undo" onClick={() => undoDose(med.id, date, time)} aria-label={`Desfazer ${med.name} ${time}`}>
          {status === 'taken' ? '✓' : '–'}
        </button>
      ) : (
        <button className="slot-take" onClick={() => logDose(med.id, date, time, 'taken')} aria-label={`Marcar ${med.name} ${time} como tomado`}>
          Tomei
        </button>
      )}
    </li>
  )
}

function EmptyState() {
  return (
    <Card className="empty">
      <div className="empty-emoji">💊</div>
      <h2>Comece pelo seu primeiro remédio</h2>
      <p className="muted">
        Informe a dose, os horários e quanto você tem em casa. O DoseCerta calcula quando vai acabar e avisa
        antes.
      </p>
      <div className="stack">
        <Link to="/novo" className="btn">Adicionar remédio</Link>
        <Link to="/escanear" className="btn outline">Escanear a caixa</Link>
      </div>
      <Link to="/sobre" className="link small">Conheça o DoseCerta →</Link>
    </Card>
  )
}

/** Ended treatments: out of today's list, history kept. */
function ArchivedList() {
  const s = useAppState()
  const archived = s.meds.filter((m) => m.archivedAt && (s.activeProfileId === 'all' || m.profileId === s.activeProfileId))
  if (archived.length === 0) return null
  return (
    <details className="card archived">
      <summary>Tratamentos encerrados ({archived.length})</summary>
      <ul className="med-rows">
        {archived.map((m) => (
          <li key={m.id}>
            <Link to="/remedio/$id" params={{ id: m.id }} className="med-row">
              <div className="med-row-main">
                <div className="med-row-name">{m.name}</div>
                <div className="muted small">Encerrado em {new Date(m.archivedAt!).toLocaleDateString('pt-BR')} · histórico guardado</div>
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </details>
  )
}
