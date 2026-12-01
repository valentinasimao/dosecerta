import { LEGACY_UNDO_NOTICE, showNotice } from '@/lib/aviso'
import { createFileRoute, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { AppHeader, NoticeBar, Card, ProfileChips } from '@/components/ui'
import { addDays, doseHistory, historySummary, type HistoryEntry } from '@/lib/calc'
import { logDose, profileOf, undoDose, useAppState, visibleMeds } from '@/lib/store'

export const Route = createFileRoute('/historico')({
  validateSearch: (s: Record<string, unknown>): { med?: string } => (typeof s.med === 'string' ? { med: s.med } : {}),
  component: Historico,
})

const PERIODS = [7, 30, 90] as const
const STATUS: Record<HistoryEntry['status'], string> = { taken: 'Tomada', skipped: 'Pulada', missed: 'Sem registro' }

function Historico() {
  const s = useAppState()
  const { med: medId } = Route.useSearch()
  const [days, setDays] = useState<(typeof PERIODS)[number]>(7)
  const now = new Date()
  // Archived treatments keep their history.
  const pool = medId ? s.meds.filter((m) => m.id === medId) : visibleMeds(s)
  const entries = doseHistory(pool, s.logs, addDays(now, -(days - 1)), now)
  const sum = historySummary(entries)
  const showWho = s.activeProfileId === 'all' && s.profiles.length > 1
  const byDay = new Map<string, HistoryEntry[]>()
  for (const e of entries) byDay.set(e.date, [...(byDay.get(e.date) ?? []), e])

  return (
    <main className="screen">
      <AppHeader title={medId && pool[0] ? `Histórico · ${pool[0].name}` : 'Histórico de doses'} back />
      <NoticeBar />
      {!medId && <ProfileChips />}
      <div className="chips pad">
        {PERIODS.map((d) => (
          <button key={d} className={`chip${days === d ? ' on' : ''}`} onClick={() => setDays(d)}>{d} dias</button>
        ))}
      </div>

      {pool.length === 0 ? (
        <Card className="empty"><p className="muted">Nenhum remédio cadastrado ainda.</p><Link to="/novo" className="btn">Adicionar remédio</Link></Card>
      ) : (
        <>
          <Card>
            <h2>Resumo dos últimos {days} dias</h2>
            {sum.total === 0 ? (
              <p className="muted small">Nenhuma dose programada no período (as doses contam a partir do dia em que o remédio foi cadastrado).</p>
            ) : (
              <ul className="kv small">
                <li><span>Marcadas como tomadas</span><b>{sum.taken} de {sum.total}</b></li>
                <li><span>Puladas</span><b>{sum.skipped}</b></li>
                <li><span>Sem registro</span><b>{sum.missed}</b></li>
              </ul>
            )}
            <p className="muted tiny mt">
              “Sem registro” quer dizer que a dose não foi marcada no app — pode ter sido tomada e não anotada. O que fazer quando
              uma dose é esquecida depende do remédio: siga a orientação do seu médico ou farmacêutico ou a bula. O DoseCerta não
              orienta compensar doses.
            </p>
          </Card>

          {[...byDay.entries()].map(([day, list]) => (
            <Card key={day}>
              <div className="hist-day">{new Date(day + 'T12:00:00').toLocaleDateString('pt-BR', { weekday: 'long', day: '2-digit', month: '2-digit' })}</div>
              <ul>
                {list.map((e) => (
                  <li key={e.med.id + e.time} className="hist-entry">
                    <div>
                      <div className="small"><b>{e.time}</b> · {e.med.name}{showWho && ` · ${profileOf(s, e.med.profileId)?.name}`}</div>
                      <div className={`tiny st-${e.status}`}>
                        {STATUS[e.status]}
                        {e.at && e.status !== 'missed' && ` · marcada às ${new Date(e.at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}${e.at.slice(0, 10) !== e.date ? ` de ${new Date(e.at).toLocaleDateString('pt-BR')}` : ''}`}
                      </div>
                    </div>
                    <div className="presets">
                      {e.status === 'missed' ? (
                        <>
                          <button className="chip" title="Registrar que foi tomada (desconta do estoque agora)" onClick={() => logDose(e.med.id, e.date, e.time, 'taken')}>Tomei</button>
                          <button className="chip" onClick={() => logDose(e.med.id, e.date, e.time, 'skipped')}>Não tomei</button>
                        </>
                      ) : (
                        <button className="chip" onClick={() => undoWithNotice(e.med.id, e.date, e.time)}>Desfazer</button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </Card>
          ))}
          {entries.length > 0 && <p className="muted tiny pad">Marcar “Tomei” numa dose antiga desconta do estoque no momento em que você registra.</p>}
        </>
      )}
    </main>
  )
}

function undoWithNotice(medId: string, date: string, time: string) {
  if (undoDose(medId, date, time) === 'estoque-nao-alterado') showNotice(LEGACY_UNDO_NOTICE)
}
