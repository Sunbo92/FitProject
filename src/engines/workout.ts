import { elapsedSeconds } from './clock'
import type { Exercise } from './exercises'
import type { ProgramExercise, SessionTemplate } from './program'

// Règles de la séance en cours : fonctions pures, sans base ni interface.

export type Feeling = 'facile' | 'correct' | 'dur'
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
}

export interface ExerciseLog extends Pick<ProgramExercise, 'exerciseId' | 'slot' | 'sets' | 'range' | 'restSeconds'> {
  done: SetLog[]
  feeling?: Feeling
  skipped?: boolean
  /** Exercice prévu, quand on l'a remplacé en séance. */
  replacedId?: string
}

export interface Workout {
  date: string
  name: string
  templateKey: string
  plannedSessionId?: number
  express: boolean
  startedAt: number
  /** Absent tant que la séance est en cours. */
  endedAt?: number
  warmupDone?: boolean
  exercises: ExerciseLog[]
  cardio?: { exerciseId: string; minutes: number; done?: boolean }
  /** Repos en cours : heure de fin, pour rester juste après une mise en veille. */
  rest?: { endsAt: number; seconds: number }
  feeling?: Feeling
  /** Lues sur la montre, facultatif. */
  calories?: number
}

const EXPRESS_EXERCISES = 3
const EXPRESS_SETS = 2
/** Fourchettes utilisées si un remplacement change de mesure. */
const DEFAULT_RANGE: Record<Exercise['measure'], [number, number]> = { reps: [10, 15], time: [20, 40] }
/** Au-delà de ce délai sans série, la séance est considérée comme finie. */
const IDLE_LIMIT_MS = 10 * 60_000
/** Sur ces machines, le poids affiché aide : moins, c'est mieux. */
const ASSISTED = new Set(['traction-assistee'])

export const isAssisted = (exerciseId: string) => ASSISTED.has(exerciseId)
export const usesWeight = (exercise: Exercise) => exercise.equipment !== 'poids-du-corps' && exercise.measure === 'reps'
export const weightStep = (exercise: Exercise) => (exercise.equipment === 'halteres' ? 1 : 2.5)

/** Version express : les 3 premiers exercices, 2 séries, sans cardio. */
export function startWorkout(template: SessionTemplate, date: string, now: number, express: boolean): Workout {
  const planned = express ? template.exercises.slice(0, EXPRESS_EXERCISES) : template.exercises
  return {
    date,
    name: template.name,
    templateKey: template.key,
    express,
    startedAt: now,
    exercises: planned.map(({ exerciseId, slot, sets, range, restSeconds }) => ({
      exerciseId,
      slot,
      sets: express ? Math.min(sets, EXPRESS_SETS) : sets,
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

/** Séries des séances terminées pour un exercice, de la plus ancienne à la plus récente. */
export function exerciseHistory(sessions: Workout[], exerciseId: string): SetLog[][] {
  return sessions
    .filter((session) => session.endedAt !== undefined)
    .toSorted((a, b) => a.startedAt - b.startedAt)
    .map((session) => session.exercises.filter((e) => e.exerciseId === exerciseId).flatMap((e) => e.done))
    .filter((sets) => sets.length > 0)
}

/**
 * Valeurs préremplies : la série précédente du jour, sinon la première de la dernière fois.
 * Sans historique, la charge reste à choisir. Le lot 4 (progression) viendra ici.
 */
export function suggestSet(entry: ExerciseLog, history: SetLog[][]): { weightKg?: number; reps: number } {
  const model = entry.done.at(-1) ?? history.at(-1)?.[0]
  return model ? { weightKg: model.weightKg, reps: model.reps } : { reps: entry.range[0] }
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
