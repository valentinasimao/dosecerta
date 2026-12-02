import { LEGACY_UNDO_NOTICE, showNotice } from '@/lib/aviso'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { getNativeStatus, isNative, onNativeStatus, reminderNotice } from '@/lib/native/notifications'
import { OffersLink } from '@/components/OffersLink'
import { AppHeader, NoticeBar, buyByText, Card, ProfileChips, StockPill } from '@/components/ui'
import { addDays, dateKey, doseHistory, forecast, scheduleFor, units, type Slot } from '@/lib/calc'
import { backupDue, logDose, profileOf, setOnboarded, snoozeBackupReminder, undoDose, useAppState, visibleMeds } from '@/lib/store'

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
      <NoticeBar />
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

          <UnregisteredDoses now={now} />

          <Card>
            <div className="card-head">
              <h2>Hoje</h2>
              <span><Link to="/historico" className="link">Histórico</Link> <span className="muted">· {done}/{slots.length} doses</span></span>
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
                    {f.status !== 'ok' && <OffersLink med={m} />}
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

      <NativeReminderWarning hasMeds={meds.length > 0} />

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
        <button className="slot-undo" onClick={() => undoWithNotice(med.id, date, time)} aria-label={`Desfazer ${med.name} ${time}`}>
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

/** First run: a short guided path to the first medication. */
function EmptyState() {
  const s = useAppState()
  const hasArchived = s.meds.some((m) => m.archivedAt)
  if (s.settings.onboarded || hasArchived) {
    return (
      <Card className="empty">
        <div className="empty-emoji">💊</div>
        <h2>Nenhum remédio em uso</h2>
        <p className="muted">Adicione um remédio para ver as doses de hoje e quando o estoque vai acabar.</p>
        <div className="stack">
          <Link to="/escanear" className="btn">Escanear a caixa</Link>
          <Link to="/novo" className="btn outline">Cadastrar sem a caixa</Link>
        </div>
      </Card>
    )
  }
  return (
    <Card className="onboarding">
      <h2>Vamos cadastrar seu primeiro remédio</h2>
      <p className="muted small">Leva cerca de 2 minutos. Tenha em mãos a caixa e a receita.</p>
      <ol className="steps">
        <li>
          <b>Identifique o remédio.</b> Escaneie o código de barras da caixa ou busque pelo nome — o DoseCerta mostra a apresentação oficial (ANVISA/CMED) para você confirmar.
        </li>
        <li>
          <b>Copie a dose e os horários da receita.</b> O app nunca sugere nem altera doses: você digita exatamente o que o médico prescreveu.
        </li>
        <li>
          <b>Diga quanto tem em casa.</b> Com isso o app calcula até quando o remédio dura e avisa antes de acabar.
        </li>
      </ol>
      <div className="stack mt">
        <Link to="/escanear" className="btn">Escanear a caixa</Link>
        <Link to="/buscar" className="btn outline">Buscar pelo nome</Link>
        <Link to="/novo" className="btn outline">Cadastrar sem a caixa</Link>
      </div>
      <p className="muted tiny mt">
        Seus dados ficam só neste aparelho. <Link to="/privacidade" className="link">Privacidade</Link> ·{' '}
        <button className="link-btn tiny" onClick={() => setOnboarded()}>Pular introdução</button>
      </p>
    </Card>
  )
}

/** Past doses (before today) that were never marked — a record only, no advice. */
function UnregisteredDoses({ now }: { now: Date }) {
  const s = useAppState()
  const meds = visibleMeds(s)
  const today = dateKey(now)
  const missed = doseHistory(meds, s.logs, addDays(now, -7), now).filter((x) => x.status === 'missed' && x.date < today)
  if (missed.length === 0) return null
  return (
    <Link to="/historico" className="notice info" style={{ display: 'block', textDecoration: 'none' }}>
      {missed.length === 1 ? '1 dose dos últimos 7 dias ficou sem registro.' : `${missed.length} doses dos últimos 7 dias ficaram sem registro.`} Toque para revisar o histórico.
    </Link>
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

/** Native app: reminder status on the home screen — problems, and how far ahead reminders are scheduled. */
function NativeReminderWarning({ hasMeds }: { hasMeds: boolean }) {
  const st = useSyncExternalStore(onNativeStatus, getNativeStatus)
  if (!isNative()) return null
  const n = reminderNotice(st, hasMeds)
  if (!n) return null
  return (
    <Link to="/alertas" className={n.level === 'info' ? 'muted small pad' : 'notice'} style={{ display: 'block', textDecoration: 'none' }}>
      {n.text}{n.level !== 'info' && ' Toque para ver detalhes.'}
    </Link>
  )
}

function undoWithNotice(medId: string, date: string, time: string) {
  if (undoDose(medId, date, time) === 'estoque-nao-alterado') showNotice(LEGACY_UNDO_NOTICE)
}
