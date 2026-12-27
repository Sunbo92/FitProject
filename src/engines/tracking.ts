import { addDays, weekday } from './dates'
import type { Exercise } from './exercises'
import { formatKg } from './progression'
import { isAssisted, usesWeight, type SetLog, type Workout } from './workout'

// Suivi : tout se recalcule depuis les séances terminées et les mesures saisies.

const finished = (sessions: Workout[]) =>
  sessions.filter((s) => s.endedAt !== undefined).toSorted((a, b) => a.startedAt - b.startedAt)

export const formatNumber = (value: number) => String(value).replace('.', ',')

export const weekStart = (date: string) => addDays(date, -weekday(date))

/** Séances faites par semaine (lundi), de la première semaine suivie à celle en cours. */
export function attendance(sessions: Workout[], today: string, weeks = 8): { start: string; done: number }[] {
  const starts = finished(sessions).map((s) => weekStart(s.date))
  const current = weekStart(today)
  const first = starts.toSorted()[0] ?? current
  return Array.from({ length: weeks }, (_, i) => addDays(current, -7 * (weeks - 1 - i)))
    .filter((start) => start >= first)
    .map((start) => ({ start, done: starts.filter((s) => s === start).length }))
}

export type Unit = 'kg' | 'aide' | 'reps' | 'secondes'

export function unitOf(exercise: Exercise): Unit {
  if (exercise.measure === 'time') return 'secondes'
  if (!usesWeight(exercise)) return 'reps'
  return isAssisted(exercise.id) ? 'aide' : 'kg'
}

export function formatValue(value: number, unit: Unit): string {
  if (unit === 'kg') return formatKg(value)
  if (unit === 'aide') return `${formatKg(value)} d’aide`
  return unit === 'reps' ? `${value} rép.` : `${value} s`
}

export function formatSet({ weightKg, reps }: Pick<SetLog, 'weightKg' | 'reps'>, unit: Unit): string {
  if (unit === 'reps' || unit === 'secondes') return formatValue(reps, unit)
  return `${formatValue(weightKg ?? 0, unit)} × ${reps}`
}

export interface Point {
  date: string
  /** Valeur de la courbe : la meilleure série de la séance. */
  value: number
  best: SetLog
  sets: SetLog[]
}

/** La charge d'abord (une aide plus faible vaut mieux), puis les répétitions. */
function better(a: SetLog, b: SetLog, unit: Unit): boolean {
  if (unit === 'reps' || unit === 'secondes') return a.reps > b.reps
  const weight = ((a.weightKg ?? 0) - (b.weightKg ?? 0)) * (unit === 'aide' ? -1 : 1)
  return weight > 0 || (weight === 0 && a.reps > b.reps)
}

const bestOf = (sets: SetLog[], unit: Unit) => sets.reduce((best, set) => (better(set, best, unit) ? set : best))

/** Une valeur par séance où l'exercice a été fait, de la plus ancienne à la plus récente. */
export function exercisePoints(sessions: Workout[], exercise: Exercise): Point[] {
  const unit = unitOf(exercise)
  return finished(sessions).flatMap((session) => {
    const sets = session.exercises.filter((e) => e.exerciseId === exercise.id).flatMap((e) => e.done)
    if (sets.length === 0) return []
    const best = bestOf(sets, unit)
    const value = unit === 'reps' || unit === 'secondes' ? best.reps : (best.weightKg ?? 0)
    return [{ date: session.date, value, best, sets }]
  })
}

/** Meilleure série jamais faite ; à égalité, la première fois qu'elle a été atteinte. */
export function record(points: Point[], unit: Unit): Point | undefined {
  return points.reduce<Point | undefined>((top, p) => (!top || better(p.best, top.best, unit) ? p : top), undefined)
}

/** Exercices déjà pratiqués, le plus récent d'abord. */
export function trainedExercises(sessions: Workout[]): string[] {
  const ids = finished(sessions)
    .toReversed()
    .flatMap((s) => s.exercises.filter((e) => e.done.length > 0).map((e) => e.exerciseId))
  return [...new Set(ids)]
}

export const BODY_FIELDS = [
  { key: 'weightKg', label: 'Poids', unit: 'kg', min: 35, max: 250 },
  { key: 'waistCm', label: 'Tour de taille', unit: 'cm', min: 40, max: 200, hint: 'Facultatif, une fois par mois : mètre ruban autour du ventre, au niveau du nombril.' },
  { key: 'hipsCm', label: 'Hanches', unit: 'cm', min: 50, max: 200 },
  { key: 'chestCm', label: 'Poitrine', unit: 'cm', min: 50, max: 200 },
  { key: 'armCm', label: 'Bras', unit: 'cm', min: 15, max: 70 },
  { key: 'thighCm', label: 'Cuisse', unit: 'cm', min: 25, max: 100 },
] as const

export type BodyKey = (typeof BODY_FIELDS)[number]['key']
/** `steps` : pas du jour, notés depuis Aujourd'hui. */
export type BodyMeasures = Partial<Record<BodyKey, number>> & { steps?: number }

/** Lit la saisie (virgule acceptée) : les champs vides sont ignorés. */
export function readMeasures(typed: Partial<Record<BodyKey, string>>): {
  values: BodyMeasures
  errors: Partial<Record<BodyKey, string>>
} {
  const values: BodyMeasures = {}
  const errors: Partial<Record<BodyKey, string>> = {}
  for (const { key, unit, min, max } of BODY_FIELDS) {
    const text = typed[key]?.trim()
    if (!text) continue
    const number = Number(text.replace(',', '.'))
    if (Number.isFinite(number) && number >= min && number <= max) values[key] = Math.round(number * 10) / 10
    else errors[key] = `Entre ${min} et ${max} ${unit}`
  }
  return { values, errors }
}

export function measurePoints(measures: ({ date: string } & BodyMeasures)[], key: BodyKey): { date: string; value: number }[] {
  return measures
    .flatMap((m) => (m[key] === undefined ? [] : [{ date: m.date, value: m[key] }]))
    .toSorted((a, b) => a.date.localeCompare(b.date))
}
