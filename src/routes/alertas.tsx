import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { AppHeader, buyByText, Card, ProfileChips, StockPill } from '@/components/ui'
import { addDays, fmtDay, forecast, scheduleFor, units } from '@/lib/calc'
import { buildIcs, download } from '@/lib/ics'
import { notificationsSupported, notify, requestPermission } from '@/lib/reminders'
import { logDose, profileOf, setNotify, useAppState, visibleMeds } from '@/lib/store'

export const Route = createFileRoute('/alertas')({
  component: Alertas,
})

function Alertas() {
  const s = useAppState()
  const meds = visibleMeds(s)
  const now = new Date()
  const showWho = s.activeProfileId === 'all' && s.profiles.length > 1
  const who = (id: string) => (showWho ? ` · ${profileOf(s, id)?.name}` : '')

  const stock = meds
    .map((m) => ({ m, f: forecast(m, s.logs, now) }))
    .filter(({ f }) => f.status !== 'ok')
    .sort((a, b) => a.f.daysLeft - b.f.daysLeft)
  const today = scheduleFor(meds, s.logs, now, now)
  const late = today.filter((x) => x.status === 'late')
  const upcoming = [...today.filter((x) => x.status === 'now' || x.status === 'upcoming'), ...scheduleFor(meds, s.logs, addDays(now, 1), now)].slice(0, 5)

  return (
    <main className="screen">
      <AppHeader title="Alertas" />
      <ProfileChips />
      <NotificationSettings />

      {meds.length === 0 && (
        <Card className="empty"><p className="muted">Adicione um remédio para receber alertas.</p><Link to="/novo" className="btn">Adicionar remédio</Link></Card>
      )}

      {late.length > 0 && (
        <Card>
          <h2>Doses atrasadas</h2>
          <ul className="slot-list">
            {late.map((x) => (
              <li key={x.med.id + x.time} className="slot late">
                <div className="slot-time">{x.time}</div>
                <div className="slot-main"><div className="slot-name">{x.med.name}</div><div className="muted small">{units(x.med.dosePerTake, x.med.unit)}{who(x.med.profileId)}</div></div>
                <button className="slot-take" onClick={() => logDose(x.med.id, x.date, x.time, 'taken')}>Tomei</button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {meds.length > 0 && (
        <Card>
          <h2>Comprar em breve</h2>
          {stock.length === 0 ? (
            <p className="muted small">Tudo em dia. Avisamos quando algum remédio estiver perto de acabar.</p>
          ) : (
            <ul className="med-rows">
              {stock.map(({ m, f }) => (
                <li key={m.id}>
                  <Link to="/remedio/$id" params={{ id: m.id }} className="med-row">
                    <div className="med-row-main">
                      <div className="med-row-name">{m.name}<span className="muted small">{who(m.profileId)}</span></div>
                      <div className="muted small">{buyByText(f)}</div>
                    </div>
                    <StockPill f={f} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {upcoming.length > 0 && (
        <Card>
          <h2>Próximas doses</h2>
          <ul className="slot-list">
            {upcoming.map((x) => (
              <li key={x.date + x.med.id + x.time} className="slot upcoming">
                <div className="slot-time">{x.time}</div>
                <div className="slot-main"><div className="slot-name">{x.med.name}</div><div className="muted small">{fmtDay(x.when, now)} · {units(x.med.dosePerTake, x.med.unit)}{who(x.med.profileId)}</div></div>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </main>
  )
}

function NotificationSettings() {
  const s = useAppState()
  const [perm, setPerm] = useState<string>(notificationsSupported() ? Notification.permission : 'unsupported')
  const on = s.settings.notify && perm === 'granted'

  async function toggle() {
    if (on) return setNotify(false)
    const p = await requestPermission()
    setPerm(p)
    if (p === 'granted') {
      setNotify(true)
      notify('DoseCerta', 'Lembretes ativados ✅', 'test')
    }
  }

  return (
    <Card className="soft">
      <div className="card-head">
        <h2>Lembretes</h2>
        {perm !== 'unsupported' && (
          <button className={`switch${on ? ' on' : ''}`} role="switch" aria-checked={on} onClick={toggle} aria-label="Notificações">
            <span />
          </button>
        )}
      </div>
      <p className="muted small">
        {perm === 'unsupported'
          ? 'Este navegador não mostra notificações. No iPhone, instale o app na tela de início (Compartilhar → Adicionar à Tela de Início).'
          : perm === 'denied'
            ? 'As notificações estão bloqueadas nas configurações do navegador.'
            : 'Notificações na hora da dose e quando o estoque estiver acabando, enquanto o app estiver aberto ou em segundo plano.'}
      </p>
      <button
        className="btn outline block mt"
        onClick={() => download('dosecerta-lembretes.ics', buildIcs(s.meds, s.logs, s.profiles), 'text/calendar')}
        disabled={s.meds.length === 0}
      >
        📅 Adicionar lembretes ao calendário
      </button>
      <p className="muted small">
        Mais confiável com o app fechado: cria um alarme no calendário do celular para cada dose e um lembrete de compra.
        Baixe de novo quando mudar horários ou registrar uma compra.
      </p>
    </Card>
  )
}
