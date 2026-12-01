import { addDays, dateKey, forecast, units } from './calc'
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

export function buildIcs(meds: Medication[], logs: DoseLog[], profiles: Profile[], now = new Date()): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//DoseCerta//PT-BR', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:DoseCerta']
  const today = compact(dateKey(now))
  const dtstamp = stamp(now)
  const many = profiles.length > 1

  for (const med of meds) {
    const who = many ? ` (${profiles.find((p) => p.id === med.profileId)?.name ?? ''})` : ''
    for (const time of med.times) {
      const hhmm = time.replace(':', '') + '00'
      const rule = med.daysOfWeek.length
        ? `RRULE:FREQ=WEEKLY;BYDAY=${med.daysOfWeek.map((d) => WD[d]).join(',')}`
        : 'RRULE:FREQ=DAILY'
      lines.push(
        'BEGIN:VEVENT',
        `UID:dose-${med.id}-${time}@dosecerta`,
        `DTSTAMP:${dtstamp}`,
        `DTSTART:${today}T${hhmm}`,
        'DURATION:PT10M',
        rule,
        `SUMMARY:${esc(`💊 ${med.name}${who}`)}`,
        `DESCRIPTION:${esc(`Tomar ${units(med.dosePerTake, med.unit)}.${med.notes ? ' ' + med.notes : ''}`)}`,
        'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(med.name)}`, 'TRIGGER:PT0M', 'END:VALARM',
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
        `SUMMARY:${esc(`🛒 Comprar ${med.name}${who}`)}`,
        `DESCRIPTION:${esc(`Pela previsão do DoseCerta, o estoque acaba em ${f.runOutAt!.toLocaleDateString('pt-BR')}.`)}`,
        'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc('Comprar ' + med.name)}`, 'TRIGGER:PT9H', 'END:VALARM',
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
