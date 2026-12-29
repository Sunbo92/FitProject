import { elapsedSeconds } from './clock'
import type { Exercise } from './exercises'
import type { ProgramExercise, SessionTemplate } from './program'

// Règles de la séance en cours : fonctions pures, sans base ni interface.

export type Feeling = 'facile' | 'correct' | 'dur'
/** Forme annoncée au lancement de la séance. */
export type Form = 'forme' | 'moyen' | 'plat'
export const FORMS: readonly (readonly [Form, string])[] = [
  ['forme', 'En forme'],
  ['moyen', 'Moyen'],
  ['plat', 'À plat'],
]
export const FEELINGS: readonly (readonly [Feeling, string])[] = [
  ['facile', 'Facile'],
  ['correct', 'Correct'],
  ['dur', 'Dur'],
]

export interface SetLog {
  /** Kg ; absent au poids du corps. Sur une machine d'assistance, c'est l'aide. */
  weightKg?: number
  /** Répétitions, ou secondes si l'exercice se mesure en durée. */
  reps: number
  /** Heure de validation (ms). */
  at: number
  /** Réponse donnée pendant la recherche de la charge de départ. */
  feeling?: Feeling
}

export interface ExerciseLog extends Pick<ProgramExercise, 'exerciseId' | 'slot' | 'sets' | 'range' | 'restSeconds'> {
  done: SetLog[]
  feeling?: Feeling
  skipped?: boolean
  /** Réglages de la machine notés par l'utilisateur (« siège 4 »). */
  settings?: string
  /** Exercice prévu, quand on l'a remplacé en séance. */
  replacedId?: string
}

export interface Workout {
  date: string
  name: string
  templateKey: string
  plannedSessionId?: number
  express: boolean
  /** Séance allégée (semaine allégée, conseil accepté ou jour sans) : ne compte pas dans la progression des charges. */
  deload?: boolean
  /** Forme annoncée au lancement ; « à plat » lance la séance allégée. */
  form?: Form
  /** Séance test de fin de bloc : on tente de battre ses records. */
  boss?: boolean
  startedAt: number
  /** Absent tant que la séance est en cours. */
  endedAt?: number
  warmupDone?: boolean
  /** Séries d'approche faites sur un exercice : ni XP, ni records, ni progression. */
  approach?: { exerciseId: string; done: number }
  /** Nombre de retours en arrière : l'écran se recharge avec les valeurs rétablies. */
  undos?: number
  exercises: ExerciseLog[]
  cardio?: { exerciseId: string; minutes: number; done?: boolean }
  /** Repos en cours : heure de fin, pour rester juste après une mise en veille. */
  rest?: { endsAt: number; seconds: number }
  feeling?: Feeling
  /** Lues sur une montre, pour qui en porte une. */
  calories?: number
}

const EXPRESS_EXERCISES = 3
const EXPRESS_SETS = 2
const DELOAD_MIN_SETS = 2
/** Fourchettes utilisées si un remplacement change de mesure. */
export const DEFAULT_RANGE: Record<Exercise['measure'], [number, number]> = { reps: [10, 15], time: [20, 40] }
/** Au-delà de ce délai sans série, la séance est considérée comme finie. */
const IDLE_LIMIT_MS = 10 * 60_000
/** Sur ces machines, le poids affiché aide : moins, c'est mieux. */
const ASSISTED = new Set(['traction-assistee', 'dips-assistes'])

export const isAssisted = (exerciseId: string) => ASSISTED.has(exerciseId)
export const usesWeight = (exercise: Exercise) => exercise.equipment !== 'poids-du-corps' && exercise.measure === 'reps'
export const weightStep = (exercise: Exercise) => (exercise.equipment === 'halteres' ? 1 : 2.5)

/** En semaine allégée, une série de moins par exercice. */
export const deloadSets = (sets: number) => Math.min(sets, Math.max(DELOAD_MIN_SETS, sets - 1))

/** Version express : les 3 premiers exercices, 2 séries, sans cardio. */
export function startWorkout(template: SessionTemplate, date: string, now: number, express: boolean, deload = false): Workout {
  const planned = express ? template.exercises.slice(0, EXPRESS_EXERCISES) : template.exercises
  return {
    date,
    name: template.name,
    templateKey: template.key,
    express,
    ...(deload && { deload }),
    startedAt: now,
    exercises: planned.map(({ exerciseId, slot, sets, range, restSeconds }) => ({
      exerciseId,
      slot,
      sets: express ? Math.min(sets, EXPRESS_SETS) : deload ? deloadSets(sets) : sets,
      range,
      restSeconds,
      done: [],
    })),
    ...(!express && template.cardio && { cardio: { ...template.cardio } }),
  }
}

export const isExerciseOver = (entry: ExerciseLog) => Boolean(entry.skipped) || entry.done.length >= entry.sets

/** Prochain exercice à faire après `from`, en revenant au début ; null si tout est fait ou passé. */
export function nextExercise(exercises: ExerciseLog[], from = -1): number | null {
  for (let step = 1; step <= exercises.length; step++) {
    const index = (from + step) % exercises.length
    if (!isExerciseOver(exercises[index])) return index
  }
  return null
}

export function logSet(workout: Workout, index: number, set: SetLog): Workout {
  const exercises = workout.exercises.map((entry, i) =>
    i === index ? { ...entry, skipped: false, done: [...entry.done, set] } : entry,
  )
  const { restSeconds } = workout.exercises[index]
  const next: Workout = { ...workout, warmupDone: true, exercises }
  // Pas de repos après la toute dernière série.
  if (nextExercise(exercises) === null) delete next.rest
  else next.rest = { endsAt: set.at + restSeconds * 1000, seconds: restSeconds }
  return next
}

/** Annule la dernière série d'un exercice (appui par erreur). */
export function undoSet(workout: Workout, index: number): Workout {
  const next = {
    ...workout,
    exercises: workout.exercises.map((entry, i) =>
      i === index ? { ...entry, done: entry.done.slice(0, -1), feeling: undefined } : entry,
    ),
  }
  delete next.rest
  return next
}

/** Repos court entre deux séries d'approche. */
export const APPROACH_REST_SECONDS = 60

/**
 * Numéro (à partir de 0) de la série d'approche à faire sur cet exercice, ou null.
 * Seul le premier exercice chargé de la séance en a : plus aucune après une série notée avec une charge.
 */
export function approachStep({ approach, exercises }: Workout, index: number, total: number): number | null {
  if (exercises.some((e) => e.done.some((s) => s.weightKg !== undefined))) return null
  const done = approach?.exerciseId === exercises[index].exerciseId ? approach.done : 0
  return done < total ? done : null
}

/** Note une série d'approche faite (ou toutes, si on les passe) et lance le repos court. */
export function logApproach(workout: Workout, index: number, done: number, now: number, rest = true): Workout {
  const next: Workout = { ...workout, warmupDone: true, approach: { exerciseId: workout.exercises[index].exerciseId, done } }
  if (rest) next.rest = { endsAt: now + APPROACH_REST_SECONDS * 1000, seconds: APPROACH_REST_SECONDS }
  else delete next.rest
  return next
}

/** Exercice qui porte la dernière série validée, ou null s'il n'y en a aucune. */
export function lastSetIndex({ exercises }: Workout): number | null {
  let found: number | null = null
  let latest = -Infinity
  exercises.forEach((entry, i) => {
    const at = entry.done.at(-1)?.at
    if (at !== undefined && at >= latest) [found, latest] = [i, at]
  })
  return found
}

const setCount = (workout: Workout) => workout.exercises.reduce((total, e) => total + e.done.length, 0)

/** Revient à l'état d'avant le dernier geste. Le repos en cours reste si aucune série n'est retirée. */
export function stepBack(current: Workout, before: Workout): Workout {
  const next: Workout = { ...before, undos: (current.undos ?? 0) + 1 }
  delete next.rest
  const sameSets = setCount(current) === setCount(before) && current.approach?.done === before.approach?.done
  if (current.rest && sameSets) next.rest = current.rest
  return next
}

/**
 * Remplace un exercice. Les séries déjà faites restent sur l'ancien,
 * et le nouveau reprend les séries restantes juste après.
 */
export function replaceExercise(workout: Workout, index: number, exercise: Exercise, measureBefore: Exercise['measure']): Workout {
  const entry = workout.exercises[index]
  const replacement: ExerciseLog = {
    exerciseId: exercise.id,
    slot: entry.slot,
    sets: Math.max(1, entry.sets - entry.done.length),
    range: exercise.measure === measureBefore ? entry.range : DEFAULT_RANGE[exercise.measure],
    restSeconds: entry.restSeconds,
    replacedId: entry.replacedId ?? entry.exerciseId,
    done: [],
  }
  const kept = entry.done.length > 0 ? [{ ...entry, sets: entry.done.length }] : []
  return { ...workout, exercises: workout.exercises.toSpliced(index, 1, ...kept, replacement) }
}

/** Ce qui a été fait sur un exercice lors d'une séance terminée. */
export interface Performance {
  date: string
  endedAt: number
  sets: SetLog[]
  /** Nombre de séries prévues. */
  planned: number
  feeling?: Feeling
}

/**
 * Séances terminées contenant l'exercice, de la plus ancienne à la plus récente.
 * Les semaines allégées sont écartées, sauf si l'exercice n'a été fait que là.
 */
export function performances(sessions: Workout[], exerciseId: string): Performance[] {
  const all = sessions
    .filter((session) => session.endedAt !== undefined)
    .toSorted((a, b) => a.startedAt - b.startedAt)
    .map((session) => {
      const entries = session.exercises.filter((e) => e.exerciseId === exerciseId && e.done.length > 0)
      return {
        date: session.date,
        endedAt: session.endedAt!,
        deload: session.deload,
        sets: entries.flatMap((e) => e.done),
        planned: entries.reduce((total, e) => total + e.sets, 0),
        feeling: entries.at(-1)?.feeling,
      }
    })
    .filter(({ sets }) => sets.length > 0)
  const normal = all.filter(({ deload }) => !deload)
  return (normal.length > 0 ? normal : all).map(({ deload: _, ...performance }) => performance)
}

export const exerciseHistory = (sessions: Workout[], exerciseId: string): SetLog[][] =>
  performances(sessions, exerciseId).map(({ sets }) => sets)

/** Derniers réglages notés pour un exercice, séance en cours comprise. */
export function lastSettings(sessions: Workout[], exerciseId: string): string {
  const noted = sessions
    .toSorted((a, b) => b.startedAt - a.startedAt)
    .flatMap((session) => session.exercises)
    .find((entry) => entry.exerciseId === exerciseId && entry.settings !== undefined)
  return noted?.settings ?? ''
}

type Effort = Pick<SetLog, 'weightKg' | 'reps'>

/** Positif si `a` est meilleure que `b` : la charge d'abord, puis les répétitions. */
function compare(a: Effort, b: Effort, assisted: boolean): number {
  const weight = ((a.weightKg ?? 0) - (b.weightKg ?? 0)) * (assisted ? -1 : 1)
  return weight || a.reps - b.reps
}

export type Victory = 'record' | 'progress'

/**
 * Victoire de la série `position` : record (mieux que tout ce qui précède) ou
 * mieux que la même série la dernière fois. Rien la toute première fois.
 */
export function victory(sets: SetLog[], position: number, history: SetLog[][], assisted = false): Victory | null {
  const last = history.at(-1)
  if (!last) return null
  const set = sets[position]
  const before = [...history.flat(), ...sets.slice(0, position)]
  if (before.every((other) => compare(set, other, assisted) > 0)) return 'record'
  const same = last[position]
  return same && compare(set, same, assisted) > 0 ? 'progress' : null
}

export interface Summary {
  seconds: number
  sets: number
  /** Kg × répétitions, hors assistance. */
  volumeKg: number
  records: { exerciseId: string; set: SetLog }[]
}

export function durationSeconds(workout: Workout, now: number): number {
  const lastSet = Math.max(0, ...workout.exercises.flatMap((e) => e.done.map((s) => s.at)))
  const end = workout.endedAt ?? now
  return elapsedSeconds(workout.startedAt, lastSet ? Math.min(end, lastSet + IDLE_LIMIT_MS) : end)
}

export function summarize(workout: Workout, previous: Workout[], now: number): Summary {
  const records: Summary['records'] = []
  let volumeKg = 0
  for (const exerciseId of new Set(workout.exercises.map((e) => e.exerciseId))) {
    const sets = workout.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.done)
    const history = exerciseHistory(previous, exerciseId)
    const assisted = isAssisted(exerciseId)
    // Un seul record par exercice : le meilleur de la séance.
    const best = sets.filter((_, i) => victory(sets, i, history, assisted) === 'record').at(-1)
    if (best) records.push({ exerciseId, set: best })
    if (!assisted) volumeKg += sets.reduce((total, s) => total + (s.weightKg ?? 0) * s.reps, 0)
  }
  return {
    seconds: durationSeconds(workout, now),
    sets: workout.exercises.reduce((total, e) => total + e.done.length, 0),
    volumeKg: Math.round(volumeKg),
    records,
  }
}
