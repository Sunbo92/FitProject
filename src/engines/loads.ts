import type { Exercise } from './exercises'
import type { Program } from './program'
import { isAssisted, performances, usesWeight, weightStep, type Feeling, type Workout } from './workout'

// Charges de départ et crans des machines : fonctions pures.
// Aucun vrai maximum n'est testé : il s'estime depuis une série de 10 répétitions.

export const TRIAL_REPS = 10
export const MAX_TRIALS = 4
export const TRIAL_REST_SECONDS = 60
/** Une série facile fait monter d'environ 25 %. */
const TRIAL_JUMP = 0.25
const LIGHTER = 0.1
export const EMPTY_BAR_KG = 20
/** Poids de corps supposé si le profil manque. */
const DEFAULT_BODY_KG = 70
/** Répétitions en réserve estimées selon la réponse. */
const RESERVE: Record<Feeling, number> = { facile: 5, correct: 3, dur: 0 }
/** Une charge de travail se tient 10 fois avec environ 3 répétitions en réserve. */
const WORK_REPS = TRIAL_REPS + RESERVE.correct
/** Au-delà, la formule du maximum surestime. */
const RELIABLE_REPS = 15

export interface Trial {
  weightKg: number
  feeling: Feeling
}

/** Ce que l'on sait d'un exercice à la salle. */
export interface Load {
  /** Identifiant de l'exercice. */
  id: string
  /** Écart entre deux charges possibles sur la machine, en kg. */
  step?: number
  /** Réglages de la machine (« siège 4 »). */
  settings?: string
  /** Séries d'essai déjà faites, tant que la charge n'est pas retenue. */
  trials?: Trial[]
  /** Charge de départ ; sur une machine d'assistance, l'aide. */
  weightKg?: number
  /** Maximum estimé, en kg réellement soulevés. Repère seulement, jamais une consigne. */
  maxKg?: number
  /** Jour et heure (ms) où la charge de départ a été fixée : les séances d'avant ne comptent plus. */
  date?: string
  at?: number
}

export type FoundLoad = Required<Pick<Load, 'weightKg' | 'maxKg'>>

const tidy = (kg: number) => Math.round(kg * 100) / 100

export const stepOf = (exercise: Exercise, load?: Load) => load?.step ?? weightStep(exercise)

/** Plus dur de `delta` kg ; une machine assistée aide alors moins. */
export const harder = (exercise: Exercise, weightKg: number, delta: number) =>
  Math.max(0, tidy(isAssisted(exercise.id) ? weightKg - delta : weightKg + delta))

/** Plus facile de `delta` kg, sans descendre sous la plus petite charge possible. */
function lighterBy(exercise: Exercise, weightKg: number, delta: number): number {
  if (isAssisted(exercise.id)) return tidy(weightKg + delta)
  const next = tidy(weightKg - delta)
  return next > 0 && (exercise.equipment !== 'barre' || next >= EMPTY_BAR_KG) ? next : weightKg
}

/** `share` de la charge, en nombre entier de crans (au moins un, et le plus petit écart en cas d'égalité) : on reste sur des charges qui existent. */
const notches = (weightKg: number, share: number, step: number) => Math.max(1, Math.ceil((weightKg * share) / step - 0.5)) * step

/** Environ 10 % plus facile ; inchangé si un seul cran serait déjà une trop grosse baisse. */
export function easier(exercise: Exercise, weightKg: number, step: number): number {
  const delta = notches(weightKg, LIGHTER, step)
  return delta > weightKg / 4 && !isAssisted(exercise.id) ? weightKg : lighterBy(exercise, weightKg, delta)
}

/** Première charge d'essai, volontairement très légère. */
export function startingLoad(exercise: Exercise, bodyWeightKg = DEFAULT_BODY_KG, step = weightStep(exercise)): number {
  if (exercise.equipment === 'barre') return EMPTY_BAR_KG
  const legs = exercise.group === 'jambes'
  const share = isAssisted(exercise.id)
    ? 0.6
    : exercise.equipment === 'halteres'
      ? exercise.compound ? 0.06 : 0.03
      : exercise.id === 'presse-cuisses' ? 0.4 : exercise.compound ? 0.2 : legs ? 0.15 : 0.08
  return tidy(Math.max(1, Math.round((bodyWeightKg * share) / step)) * step)
}

/** Formule d'Epley. */
const estimateMax = (weightKg: number, reps: number) => weightKg * (1 + Math.min(reps, RELIABLE_REPS) / 30)

/** Poids réellement soulevé : sur une machine d'assistance, le corps moins l'aide. */
const lifted = (exercise: Exercise, weightKg: number, bodyWeightKg: number) =>
  isAssisted(exercise.id) ? Math.max(0, bodyWeightKg - weightKg) : weightKg

export type TrialResult = { next: number } | { found: FoundLoad }

/** Suite du calibrage après les séries d'essai déjà faites. */
export function nextTrial(exercise: Exercise, trials: Trial[], step: number, bodyWeightKg = DEFAULT_BODY_KG): TrialResult {
  const last = trials.at(-1)
  if (!last) return { next: startingLoad(exercise, bodyWeightKg, step) }
  const found = (weightKg: number): TrialResult => ({
    found: {
      weightKg,
      maxKg: Math.round(lifted(exercise, last.weightKg, bodyWeightKg) * (1 + (TRIAL_REPS + RESERVE[last.feeling]) / 30)),
    },
  })
  if (last.feeling === 'dur') return found(lighterBy(exercise, last.weightKg, step))
  if (last.feeling === 'correct' || trials.length >= MAX_TRIALS) return found(last.weightKg)
  const next = harder(exercise, last.weightKg, notches(last.weightKg, TRIAL_JUMP, step))
  return next === last.weightKg ? found(next) : { next }
}

/** Charge de travail déduite de « tel poids pour tant de répétitions » ; un maximum connu se donne pour 1 répétition. */
export function loadFromKnown(
  exercise: Exercise,
  { weightKg, reps }: { weightKg: number; reps: number },
  step: number,
  bodyWeightKg = DEFAULT_BODY_KG,
): FoundLoad {
  const weight = lifted(exercise, weightKg, bodyWeightKg)
  const max = reps <= 1 ? weight : estimateMax(weight, reps)
  // On descend par crans depuis la charge donnée, qui existe forcément.
  const drop = Math.max(0, Math.ceil((weight - max / (1 + WORK_REPS / 30)) / step - 1e-9)) * step
  const work = isAssisted(exercise.id) ? weightKg + drop : Math.max(weightKg - drop, Math.min(weightKg, step))
  return {
    weightKg: tidy(exercise.equipment === 'barre' ? Math.max(EMPTY_BAR_KG, work) : work),
    maxKg: Math.round(max),
  }
}

/** Exercices avec charge du programme, sans doublon, dans l'ordre des séances. */
export function loadedExercises(program: Program, library: Map<string, Exercise>): Exercise[] {
  const ids = new Set(program.templates.flatMap((template) => template.exercises.map((e) => e.exerciseId)))
  return [...ids].map((id) => library.get(id)!).filter(usesWeight)
}

/** Charge déjà connue : fixée au calibrage, ou tirée d'une séance faite. */
export const isKnown = (exerciseId: string, loads: Load[], sessions: Workout[]) =>
  loads.some((load) => load.id === exerciseId && load.weightKg !== undefined) || performances(sessions, exerciseId).length > 0

/** La séance de calibrage est proposée tant que plus de la moitié des charges sont inconnues. */
export function needsCalibration(program: Program, library: Map<string, Exercise>, loads: Load[], sessions: Workout[]): boolean {
  const exercises = loadedExercises(program, library)
  return exercises.filter(({ id }) => !isKnown(id, loads, sessions)).length > exercises.length / 2
}
