import { daysBetween } from './dates'
import type { Exercise } from './exercises'
import type { ProgramExercise } from './program'
import { isAssisted, performances, usesWeight, weightStep, type ExerciseLog, type Feeling, type Performance, type SetLog, type Workout } from './workout'

// Moteur de progression : décide la charge et les répétitions du jour à partir des séances faites.
// Rien n'est stocké : mêmes séances, même objectif.

/** Baisse après stagnation, à la reprise et en semaine allégée. */
const LIGHTER = 0.9
const STALL_SESSIONS = 3
const ABSENCE_DAYS = 14
/** Répétitions manquantes sous la fourchette à partir desquelles la charge est jugée trop lourde. */
const TOO_HEAVY_MARGIN = 2
/** Pendant le calibrage, une série facile fait monter d'au moins 25 %. */
const CALIBRATION_JUMP = 0.25
const EMPTY_BAR_KG = 20
/** Sans charge, on dépasse la fourchette jusqu'à une fois et demie son maximum. */
const BODYWEIGHT_CEILING = 1.5
/** Poids de corps supposé si le profil manque (aide des machines assistées). */
const DEFAULT_BODY_KG = 70

export type TargetKind = 'calibration' | 'increase' | 'hold' | 'lighter' | 'comeback' | 'deload'

export interface Target {
  kind: TargetKind
  /** Kg ; absent au poids du corps. */
  weightKg?: number
  /** Objectif de chaque série : répétitions, ou secondes. */
  reps: number[]
  /** Phrase du coach qui explique l'objectif. */
  message: string
}

export interface Context {
  /** Séances terminées, dans n'importe quel ordre. */
  sessions: Workout[]
  /** Date de la séance à préparer. */
  date: string
  deload?: boolean
  bodyWeightKg?: number
}

export const formatKg = (value: number) => `${String(value).replace('.', ',')} kg`

const round = (value: number, step: number) => Math.round(value / step) * step

/** Hausse d'une séance à l'autre : 2,5 kg en haut, 5 kg en bas, moins avec des haltères. */
export function increment(exercise: Exercise, weightKg: number): number {
  if (exercise.equipment === 'halteres') return exercise.group === 'jambes' || weightKg >= 10 ? 2 : 1
  return exercise.group === 'jambes' ? 5 : 2.5
}

/** Première charge proposée, volontairement très légère. */
export function startingLoad(exercise: Exercise, bodyWeightKg = DEFAULT_BODY_KG): number {
  if (isAssisted(exercise.id)) return round(bodyWeightKg * 0.6, 5)
  if (exercise.equipment === 'barre') return EMPTY_BAR_KG
  if (exercise.equipment === 'halteres') return exercise.compound ? 4 : 2
  return (exercise.compound ? 10 : 5) * (exercise.group === 'jambes' ? 2 : 1)
}

/** Rend l'exercice plus dur de `delta` kg ; une machine assistée aide alors moins. */
function harder(exercise: Exercise, weightKg: number, delta: number): number {
  return Math.max(0, isAssisted(exercise.id) ? weightKg - delta : weightKg + delta)
}

/** Environ 10 % plus facile, arrondi au cran ; inchangé si le cran suivant serait une trop grosse baisse. */
function easier(exercise: Exercise, weightKg: number): number {
  const step = weightStep(exercise)
  if (isAssisted(exercise.id)) return Math.max(weightKg + step, round(weightKg * (2 - LIGHTER), step))
  const lighter = round(weightKg * LIGHTER, step)
  const next = lighter < weightKg ? lighter : step <= weightKg / 4 ? weightKg - step : weightKg
  return Math.min(weightKg, Math.max(next, exercise.equipment === 'barre' ? EMPTY_BAR_KG : 0))
}

/** Charge de la série suivante pendant la recherche de la charge de départ. */
export function calibrate(exercise: Exercise, range: [number, number], set: SetLog, feeling = set.feeling): number {
  const weightKg = set.weightKg ?? 0
  const step = increment(exercise, weightKg)
  if (set.reps < range[0]) return easier(exercise, weightKg)
  if (feeling === 'facile') return harder(exercise, weightKg, Math.max(2 * step, round(weightKg * CALIBRATION_JUMP, weightStep(exercise))))
  if (feeling === undefined && set.reps >= range[1]) return harder(exercise, weightKg, step)
  return weightKg
}

interface Work {
  weightKg: number
  reps: number[]
}

/** Charge de travail d'une séance : la plus dure réellement tenue, et ses séries. */
function workOf(exercise: Exercise, range: [number, number], { sets }: Performance): Work {
  const sign = isAssisted(exercise.id) ? -1 : 1
  const loads = sets.map((s) => s.weightKg ?? 0).toSorted((a, b) => (b - a) * sign)
  const held = sets.filter((s) => s.reps >= range[0] - TOO_HEAVY_MARGIN)
  const weightKg = loads.find((load) => held.some((s) => (s.weightKg ?? 0) === load)) ?? loads.at(-1)!
  return { weightKg, reps: sets.filter((s) => (s.weightKg ?? 0) === weightKg).map((s) => s.reps) }
}

/** Nombre de séances d'affilée sans mieux faire, depuis le dernier progrès ou la dernière baisse. */
function stalledSessions(works: Work[], assisted: boolean): number {
  let best = works[0]
  let stalled = 0
  for (const work of works.slice(1)) {
    const weight = (work.weightKg - best.weightKg) * (assisted ? -1 : 1)
    // Une séance express compte moins de séries : on compare les premières seulement.
    const common = Math.min(work.reps.length, best.reps.length)
    const total = ({ reps }: Work) => reps.slice(0, common).reduce((sum, r) => sum + r, 0)
    if (weight !== 0 || total(work) > total(best)) {
      best = work
      stalled = 0
    } else stalled++
  }
  return stalled
}

/** Vrai si plus de 2 semaines sans aucune séance se sont écoulées depuis la dernière fois sur cet exercice. */
function wasAbsent(since: string, { sessions, date }: Context): boolean {
  const dates = [...sessions.map((s) => s.date).filter((d) => d > since && d < date).sort(), date]
  return dates.some((day, i) => daysBetween(i === 0 ? since : dates[i - 1], day) > ABSENCE_DAYS)
}

/** Objectif du jour pour un exercice du programme. */
export function prescribe(
  exercise: Exercise,
  { sets, range }: Pick<ProgramExercise, 'sets' | 'range'>,
  context: Context,
): Target {
  const [min, max] = range
  const loaded = usesWeight(exercise)
  const assisted = isAssisted(exercise.id)
  const timed = exercise.measure === 'time'
  const unit = timed ? 'secondes' : 'répétitions'
  const each = (value: (i: number) => number) => Array.from({ length: sets }, (_, i) => value(i))
  const history = performances(context.sessions, exercise.id)
  const last = history.at(-1)

  if (!last) {
    return {
      kind: 'calibration',
      ...(loaded && { weightKg: startingLoad(exercise, context.bodyWeightKg) }),
      reps: each(() => min),
      message: !loaded
        ? `Première fois : vise ${min} ${unit} bien faites, sans forcer.`
        : assisted
          ? `Première fois : on cherche ton niveau. Commence avec beaucoup d’aide, fais ${min} répétitions, puis dis-moi comment c’était.`
          : `Première fois : on cherche ta charge. Commence très léger (ou au premier cran), fais ${min} répétitions, puis dis-moi comment c’était.`,
    }
  }

  const works = history.map((performance) => workOf(exercise, range, performance))
  const work = works.at(-1)!
  const lastReps = (i: number) => work.reps[i] ?? work.reps.at(-1)!
  const absent = wasAbsent(last.date, context)

  if (!loaded) {
    if (context.deload) return { kind: 'deload', reps: each(() => min), message: `Semaine allégée : ${min} ${unit} suffisent, garde de la marge.` }
    if (absent) {
      return {
        kind: 'comeback',
        reps: each((i) => Math.max(1, Math.round(lastReps(i) * LIGHTER))),
        message: 'Te revoilà, bravo. On reprend un peu en dessous, le niveau revient vite.',
      }
    }
    const step = timed ? 5 : 1
    const ceiling = Math.round(max * BODYWEIGHT_CEILING)
    const done = work.reps.every((reps) => reps >= ceiling)
    return {
      kind: 'hold',
      reps: each((i) => Math.max(lastReps(i), Math.min(ceiling, lastReps(i) + step))),
      message: done
        ? 'Tu as largement atteint l’objectif : garde ce niveau et soigne le geste.'
        : timed
          ? 'Vise 5 secondes de plus que la dernière fois.'
          : 'Vise une répétition de plus par série que la dernière fois.',
    }
  }

  const { weightKg } = work
  const lighter = easier(exercise, weightKg)
  const amount = (kg: number) => (assisted ? `${formatKg(kg)} d’aide` : formatKg(kg))

  if (context.deload) {
    return {
      kind: 'deload',
      weightKg: lighter,
      reps: each(() => min),
      message: `Semaine allégée : ${amount(lighter)}, moins de séries. Tu récupères pour repartir plus fort.`,
    }
  }
  if (absent) {
    return {
      kind: 'comeback',
      weightKg: lighter,
      reps: each((i) => Math.min(max, Math.max(min, lastReps(i)))),
      message: `Te revoilà, bravo. On reprend en douceur à ${amount(lighter)}, le niveau revient vite.`,
    }
  }

  const finalSet = last.sets.at(-1)!
  if (history.length === 1 && last.feeling === 'facile' && finalSet.reps >= min) {
    const next = calibrate(exercise, range, finalSet, 'facile')
    return {
      kind: 'calibration',
      weightKg: next,
      reps: each(() => min),
      message: `C’était facile : on continue à chercher ta charge, à partir de ${amount(next)}.`,
    }
  }

  const atTop = (index: number) => works[index].reps.length >= history[index].planned && works[index].reps.every((reps) => reps >= max)
  const index = works.length - 1
  if (atTop(index)) {
    // Deux fois de suite au maximum : on monte même si c'était dur, sinon on resterait bloqué là.
    const confirmed = index > 0 && works[index - 1].weightKg === weightKg && atTop(index - 1)
    const next = harder(exercise, weightKg, increment(exercise, weightKg))
    if (next === weightKg) {
      return { kind: 'hold', weightKg, reps: each(() => max), message: 'Tu n’as plus besoin d’aide : garde ce niveau et soigne le geste.' }
    }
    if (last.feeling !== 'dur' || confirmed) {
      return {
        kind: 'increase',
        weightKg: next,
        reps: each(() => min),
        message: assisted
          ? `Tu as atteint ${max} répétitions partout : on passe à ${amount(next)}, vise au moins ${min} répétitions.`
          : `Tu as atteint ${max} répétitions partout : on monte à ${amount(next)} (ou au cran suivant), vise au moins ${min} répétitions.`,
      }
    }
    return {
      kind: 'hold',
      weightKg,
      reps: each(() => max),
      message: `Même charge : refais ${max} répétitions partout, et on monte la prochaine fois.`,
    }
  }

  const tooHeavy = Math.max(...work.reps) < min - TOO_HEAVY_MARGIN
  if (lighter !== weightKg && (tooHeavy || stalledSessions(works, assisted) >= STALL_SESSIONS)) {
    return {
      kind: 'lighter',
      weightKg: lighter,
      reps: each((i) => Math.min(max, Math.max(min, lastReps(i)))),
      message: tooHeavy
        ? `C’était trop lourd la dernière fois : on passe à ${amount(lighter)} pour faire le geste proprement.`
        : `Ça bloque depuis ${STALL_SESSIONS} séances, c’est normal : on passe à ${amount(lighter)} pour reprendre de l’élan.`,
    }
  }
  return {
    kind: 'hold',
    weightKg,
    reps: each((i) => Math.min(max, Math.max(min, lastReps(i) + 1))),
    message: `Même charge, une répétition de plus par série si tu peux. À ${max} partout, on monte.`,
  }
}

/** Valeurs préremplies de la prochaine série : l'objectif, ou ce qui vient d'être fait si on s'en est écarté. */
export function suggestSet(exercise: Exercise, entry: ExerciseLog, target: Target): { weightKg?: number; reps: number } {
  const position = entry.done.length
  const planned = target.reps[Math.min(position, target.reps.length - 1)]
  const previous = entry.done.at(-1)
  if (!previous) return { weightKg: target.weightKg, reps: planned }
  if (target.kind === 'calibration' && usesWeight(exercise)) {
    return { weightKg: calibrate(exercise, entry.range, previous), reps: entry.range[0] }
  }
  const onTarget = previous.weightKg === target.weightKg && previous.reps === target.reps[position - 1]
  return { weightKg: previous.weightKg, reps: onTarget ? planned : previous.reps }
}

/** Note le ressenti de la dernière série, pendant le calibrage. */
export function rateLastSet(workout: Workout, index: number, feeling: Feeling): Workout {
  return {
    ...workout,
    exercises: workout.exercises.map((entry, i) =>
      i === index ? { ...entry, done: entry.done.map((set, j) => (j === entry.done.length - 1 ? { ...set, feeling } : set)) } : entry,
    ),
  }
}

/** Exercices dont la charge montera la prochaine fois, une fois cette séance terminée. */
export function nextIncreases(
  workout: Workout,
  previous: Workout[],
  library: Map<string, Exercise>,
): { exerciseId: string; target: Target }[] {
  if (workout.deload) return []
  const sessions = [...previous, { ...workout, endedAt: workout.startedAt }]
  return workout.exercises
    .filter((entry) => entry.done.length > 0)
    .map((entry) => ({
      exerciseId: entry.exerciseId,
      target: prescribe(library.get(entry.exerciseId)!, entry, { sessions, date: workout.date }),
    }))
    .filter(({ target }) => target.kind === 'increase')
}
