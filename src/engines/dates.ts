// Dates au format AAAA-MM-JJ, sans heure : aucun décalage de fuseau ni de changement d'heure.
export const WEEKDAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'] as const

const DAY_MS = 86_400_000

/** Date du téléphone (heure locale). */
export function toIsoDate(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function addDays(isoDate: string, days: number): string {
  return new Date(Date.parse(isoDate) + days * DAY_MS).toISOString().slice(0, 10)
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS)
}

/** 0 = lundi … 6 = dimanche. */
export function weekday(isoDate: string): number {
  return (new Date(isoDate).getUTCDay() + 6) % 7
}

/** « lundi 3 janvier » */
export function formatDate(isoDate: string): string {
  return new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
    .format(new Date(isoDate))
    .replace(' 1 ', ' 1er ')
}
