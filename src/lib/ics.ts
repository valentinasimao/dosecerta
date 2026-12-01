import { addDays, dateKey, forecast, isFinished, units } from './calc'
import type { DoseLog, Medication, Profile } from './types'

/*
 * Calendar reminders (.ics). A web app can't reliably notify when it is closed,
 * but the phone's calendar can: importing this file adds a repeating alarm for
 * every dose and an all-day "buy more" event on each medication's buy-by date.
 */

const WD = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']

function esc(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n')
}
const compact = (d: string) => d.replace(/-/g, '')
function stamp(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
}

/**
 * Times are "floating" (no time zone): the phone shows each dose at the same local clock time
 * wherever it is, which is what a medication schedule needs. Each event has a stable UID, so
 * importing a new file updates events in calendars that honour UIDs (Apple/Google) instead of
 * duplicating them — but imported events never sync on their own with later changes in the app.
 */
export function buildIcs(
  meds: Medication[],
  logs: DoseLog[],
  profiles: Profile[],
  now = new Date(),
  opts: { private?: boolean } = {},
): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DoseCerta//PT-BR', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:DoseCerta']
  const today = compact(dateKey(now))
  const dtstamp = stamp(now)
  const many = profiles.length > 1

  for (const med of meds) {
    if (isFinished(med, now)) continue
    const who = many && !opts.private ? ` (${profiles.find((p) => p.id === med.profileId)?.name ?? ''})` : ''
    const start = med.startDate && compact(med.startDate) > today ? compact(med.startDate) : today
    const until = med.endDate ? `;UNTIL=${compact(med.endDate)}T235959` : ''
    for (const time of med.times) {
      const hhmm = time.replace(':', '') + '00'
      const rule = med.daysOfWeek.length
        ? `RRULE:FREQ=WEEKLY;BYDAY=${med.daysOfWeek.map((d) => WD[d]).join(',')}${until}`
        : `RRULE:FREQ=DAILY${until}`
      // Calendar alarms can't be withdrawn when a dose is confirmed: neutral wording that points to the record.
      const title = opts.private ? 'Lembrete de tratamento (DoseCerta)' : `Lembrete: ${med.name}${who}`
      const desc = opts.private
        ? 'Você tem um lembrete de tratamento. Confira seu registro no DoseCerta.'
        : `Cadastrado conforme a receita: ${units(med.dosePerTake, med.unit)}. Confira no DoseCerta se esta dose já foi registrada.${med.notes ? ' ' + med.notes : ''}`
      lines.push(
        'BEGIN:VEVENT',
        `UID:dose-${med.id}-${time}@dosecerta`,
        `DTSTAMP:${dtstamp}`,
        `DTSTART:${start}T${hhmm}`,
        'DURATION:PT10M',
        rule,
        `SUMMARY:${esc(title)}`,
        `DESCRIPTION:${esc(desc)}`,
        'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(opts.private ? 'DoseCerta' : med.name)}`, 'TRIGGER:PT0M', 'END:VALARM',
        'END:VEVENT',
      )
    }
    const f = forecast(med, logs, now)
    if (f.buyBy) {
      lines.push(
        'BEGIN:VEVENT',
        `UID:refill-${med.id}-${dateKey(f.buyBy)}@dosecerta`,
        `DTSTAMP:${dtstamp}`,
        `DTSTART;VALUE=DATE:${compact(dateKey(f.buyBy))}`,
        `DTEND;VALUE=DATE:${compact(dateKey(addDays(f.buyBy, 1)))}`,
        `SUMMARY:${esc(opts.private ? '🛒 Lembrete de compra (DoseCerta)' : `🛒 Comprar ${med.name}${who}`)}`,
        `DESCRIPTION:${esc(opts.private ? 'Abra o DoseCerta para ver qual remédio está acabando.' : `Pela previsão do DoseCerta, o estoque acaba em ${f.runOutAt!.toLocaleDateString('pt-BR')}.`)}`,
        'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(opts.private ? 'DoseCerta' : 'Comprar ' + med.name)}`, 'TRIGGER:PT9H', 'END:VALARM',
        'END:VEVENT',
      )
    }
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n')
}

export function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
