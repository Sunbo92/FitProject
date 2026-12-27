import { addDays, weekday } from './dates'

/**
 * Nouvelles dates des séances restantes (données dans l'ordre) pour que la première ne tombe pas
 * avant `from`. Chacune prend le premier jour choisi libre à partir de sa date actuelle : seules
 * celles qui se chevauchent bougent, et il n'y a jamais deux séances le même jour.
 */
export function shiftDates(dates: string[], trainingDays: number[], from: string): string[] {
  let earliest = from
  return dates.map((current) => {
    let date = current > earliest ? current : earliest
    if (date !== current) while (!trainingDays.includes(weekday(date))) date = addDays(date, 1)
    earliest = addDays(date, 1)
    return date
  })
}

/**
 * Séance à annoncer quand on termine `done` : la prochaine à faire, à la date qu'elle aura une fois
 * la séance enregistrée (celle prévue le même jour passe au jour choisi suivant).
 */
export function sessionAfter<T extends { id: number; date: string }>(
  pending: T[],
  done: { date: string; plannedSessionId?: number },
  trainingDays: number[],
): T | undefined {
  const next = pending.find((session) => session.id !== done.plannedSessionId)
  if (next?.date !== done.date || done.plannedSessionId === undefined) return next
  return { ...next, date: shiftDates([next.date], trainingDays, addDays(done.date, 1))[0] }
}

/** Le mois « AAAA-MM » en semaines du lundi au dimanche ; `null` pour les cases hors du mois. */
export function monthGrid(month: string): (string | null)[] {
  const first = `${month}-01`
  const cells: (string | null)[] = Array.from({ length: weekday(first) }, () => null)
  for (let date = first; date.startsWith(month); date = addDays(date, 1)) cells.push(date)
  while (cells.length % 7) cells.push(null)
  return cells
}

export function addMonths(month: string, count: number): string {
  const [year, index] = month.split('-').map(Number)
  return new Date(Date.UTC(year, index - 1 + count, 1)).toISOString().slice(0, 7)
}

export interface CalendarEvent {
  uid: string
  date: string
  title: string
  minutes: number
}

/** Minutes entre l'alerte et le début de la séance. */
export const ALERT_MINUTES = 60

const escapeText = (text: string) => text.replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n')
const stamp = (value: Date) => value.toISOString().replace(/[-:]/g, '').slice(0, 15)

/** Fichier agenda (iCalendar). Heures sans fuseau : celles du téléphone. */
export function buildIcs(events: CalendarEvent[], time: string, now: Date): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//FitCoach//FR', 'CALSCALE:GREGORIAN']
  for (const event of events) {
    const start = new Date(`${event.date}T${time}:00Z`)
    const end = new Date(start.getTime() + event.minutes * 60_000)
    lines.push(
      'BEGIN:VEVENT',
      `UID:${event.uid}@fitcoach`,
      `DTSTAMP:${stamp(now)}Z`,
      `DTSTART:${stamp(start)}`,
      `DTEND:${stamp(end)}`,
      `SUMMARY:${escapeText(event.title)}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeText(event.title)}`,
      `TRIGGER:-PT${ALERT_MINUTES}M`,
      'END:VALARM',
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return `${lines.join('\r\n')}\r\n`
}
