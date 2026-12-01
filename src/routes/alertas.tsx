import { createFileRoute, Link } from '@tanstack/react-router'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { AppHeader, buyByText, Card, ProfileChips, StockPill } from '@/components/ui'
import { addDays, fmtDay, forecast, scheduleFor, units } from '@/lib/calc'
import { buildIcs } from '@/lib/ics'
import { saveFile } from '@/lib/files'
import { notificationsSupported, notify, requestPermission } from '@/lib/reminders'
import { getNativeStatus, isNative, onNativeStatus, openExactAlarmSettings, requestNativePermission } from '@/lib/native/notifications'
import { lockAvailable, unlock } from '@/lib/native/lock'
import { activeMeds, logDose, profileOf, setAppLock, setIcsPrivate, setNotify, setNotifyPrivate, useAppState, visibleMeds } from '@/lib/store'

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
      {isNative() ? <NativeReminderSettings /> : <NotificationSettings />}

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
                  {m.catalogo ? (
                    <Link to="/catalogo/$id" params={{ id: m.catalogo.id }} search={{ med: m.id }} className="chip compare-chip">Comparar preços</Link>
                  ) : (
                    <Link to="/buscar" search={{ q: m.activeIngredient || m.name }} className="chip compare-chip">Encontrar no catálogo</Link>
                  )}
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

/** Android/iPhone app: the phone holds the reminders, even with the app closed. */
function NativeReminderSettings() {
  const s = useAppState()
  const st = useSyncExternalStore(onNativeStatus, getNativeStatus)
  const [lock, setLock] = useState<{ available: boolean; reason?: string } | null>(null)
  useEffect(() => { lockAvailable().then(setLock) }, [])
  return (
    <Card className="soft">
      <h2>Lembretes no aparelho</h2>
      {st.permission === 'granted' ? (
        <p className="small">
          {st.scheduled > 0
            ? <>{st.missing ? '⚠️' : '✅'} {st.scheduled} horário(s) de lembrete programado(s) no aparelho (conferido){st.coveredUntil ? `, até ${new Date(st.coveredUntil).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}` : ''}. Eles podem aparecer com o app fechado; ao confirmar uma dose, o lembrete dela é retirado.</>
            : 'Nenhum lembrete programado no momento.'}
        </p>
      ) : st.permission === 'denied' ? (
        <p className="small">As notificações do DoseCerta estão desativadas nas configurações do aparelho. Ative em Configurações → Apps → DoseCerta → Notificações.</p>
      ) : (
        <>
          <p className="small">Permita notificações para receber os lembretes na hora de cada dose.</p>
          <button className="btn block mt" onClick={() => requestNativePermission()}>Permitir notificações</button>
        </>
      )}
      {st.exactAlarms === 'denied' && (
        <div className="notice" style={{ margin: '8px 0' }}>
          O Android pode atrasar os lembretes alguns minutos. Para tocarem no horário exato, permita “Alarmes e lembretes”.
          <button className="link-btn" onClick={() => openExactAlarmSettings()}>Abrir configuração</button>
        </div>
      )}
      {st.permission === 'granted' && st.coveredUntil && (
        <div className="notice info" style={{ margin: '8px 0' }}>
          O aparelho guarda uma quantidade limitada de lembretes. Os próximos são programados sempre que você abre o DoseCerta.
          Se o app não for aberto até {new Date(st.coveredUntil).toLocaleDateString('pt-BR')}, os lembretes param — antes disso, um aviso pede para abrir o app.
          {st.deferred > 0 && ` (${st.deferred} horário(s) aguardando a próxima atualização.)`}
        </div>
      )}
      {st.staleRisk && (
        <div className="notice" style={{ margin: '8px 0' }} role="alert">
          Não foi possível atualizar os lembretes do aparelho. Um lembrete de dose já registrada pode aparecer — confira seu registro antes de tomar. O app tenta de novo sempre que é aberto.
        </div>
      )}
      {!!st.missing && st.firstGap && !st.staleRisk && (
        <p className="form-errors small" role="alert">
          {st.missing} lembrete(s) não estão programados no aparelho (conferido agora). A partir de{' '}
          {new Date(st.firstGap).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })} pode não aparecer aviso. Abra o DoseCerta mais tarde para tentar de novo.
        </p>
      )}
      {st.error && !st.staleRisk && <p className="form-errors small">Não foi possível programar os lembretes: {st.error}</p>}
      <p className="muted tiny">
        Os lembretes não têm entrega garantida: modo Foco, “Não perturbe”, economia de bateria ou o próprio sistema podem atrasá-los ou silenciá-los. Mudanças de fuso horário são aplicadas quando você abre o app. Antes de tomar um remédio, confira o registro no DoseCerta.
      </p>
      <label className="check mt">
        <input type="checkbox" checked={s.settings.notifyPrivate !== false} onChange={(e) => setNotifyPrivate(e.target.checked)} />
        <span className="small">Não mostrar o nome do remédio na notificação</span>
      </label>
      <label className="check">
        <input type="checkbox" disabled={!lock?.available} checked={!!s.settings.appLock} onChange={async (e) => {
          const on = e.target.checked
          // Confirm the person can unlock before turning the lock on.
          if (on && !(await unlock())) return
          setAppLock(on)
        }} />
        <span className="small">Pedir digital, rosto ou senha do aparelho para abrir o DoseCerta{lock && !lock.available ? ` (${lock.reason})` : ''}</span>
      </label>
    </Card>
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
        onClick={() => void saveFile('dosecerta-lembretes.ics', buildIcs(activeMeds(s), s.logs, s.profiles, new Date(), { private: s.settings.icsPrivate !== false }), 'text/calendar')}
        disabled={activeMeds(s).length === 0}
      >
        📅 Adicionar lembretes ao calendário
      </button>
      <label className="check mt">
        <input type="checkbox" checked={s.settings.icsPrivate !== false} onChange={(e) => setIcsPrivate(e.target.checked)} />
        <span className="small">Esconder nomes dos remédios no calendário (título genérico “Lembrete de tratamento”)</span>
      </label>
      <p className="muted small">
        Funciona com o app fechado: um alarme no calendário para cada dose (respeitando início e fim do tratamento) e um
        lembrete de compra. <b>O calendário não acompanha mudanças feitas depois no app</b> — ao mudar horários, baixe e
        importe o arquivo de novo (os eventos são atualizados, não duplicados, no iPhone e no Google Agenda). Para
        remover, apague o calendário/os eventos “DoseCerta” no app de calendário.
      </p>
    </Card>
  )
}
