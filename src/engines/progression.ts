import { daysBetween } from './dates'
import type { Exercise } from './exercises'
import type { ProgramExercise } from './program'
import { easier, harder, startingLoad, stepOf, type Load } from './loads'
import { isAssisted, performances, usesWeight, type ExerciseLog, type Performance, type Workout } from './workout'

// Moteur de progression : décide la charge et les répétitions du jour à partir des séances faites.
// Rien n'est stocké : mêmes séances, même objectif.

/** Répétitions gardées à la reprise d'un exercice sans charge. */
const LIGHTER = 0.9
const STALL_SESSIONS = 3
export const ABSENCE_DAYS = 14
/** Répétitions manquantes sous la fourchette à partir desquelles la charge est jugée trop lourde. */
const TOO_HEAVY_MARGIN = 2
/** Premières séances après le calibrage : si c'est facile, on monte sans attendre le haut de la fourchette. */
const REFINE_SESSIONS = 3
const REFINE_JUMP = 0.1
/** Répétitions demandées au plus en attendant un cran trop haut. */
const EXTRA_REPS = 5
/** Sans charge, on dépasse la fourchette jusqu'à une fois et demie son maximum. */
const BODYWEIGHT_CEILING = 1.5
/** « calibration » : charge inconnue ; « start » : première séance à la charge trouvée. */
export type TargetKind = 'calibration' | 'start' | 'increase' | 'hold' | 'lighter' | 'comeback' | 'deload'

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
  /** Charges de départ et crans des machines. */
  loads?: Load[]
}

export const formatKg = (value: number) => `${String(value).replace('.', ',')} kg`

/** Hausse voulue d'une séance à l'autre : 2,5 kg en haut, 5 kg en bas, moins avec des haltères. */
function usualIncrement(exercise: Exercise, weightKg: number): number {
  if (exercise.equipment === 'halteres') return exercise.group === 'jambes' || weightKg >= 10 ? 2 : 1
  return exercise.group === 'jambes' ? 5 : 2.5
}

/** Hausse réelle : la hausse voulue, en crans entiers de la machine (au moins un). */
export function increment(exercise: Exercise, weightKg: number, step?: number): number {
  const usual = usualIncrement(exercise, weightKg)
  return step ? Math.max(1, Math.round(usual / step)) * step : usual
}

/** Répétitions à atteindre avant de monter : plus que la fourchette quand le cran suivant est loin. */
function topReps(exercise: Exercise, weightKg: number, [min, max]: [number, number], step?: number): number {
  const jump = increment(exercise, weightKg, step)
  if (isAssisted(exercise.id) || weightKg === 0 || jump <= usualIncrement(exercise, weightKg)) return max
  // Formule d'Epley : assez de force ici pour tenir le bas de la fourchette au cran suivant.
  const needed = Math.ceil(30 * ((1 + jump / weightKg) * (1 + min / 30) - 1))
  return Math.min(max + EXTRA_REPS, Math.max(max, needed))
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
  const load = context.loads?.find(({ id }) => id === exercise.id)
  // Une charge de départ fixée après des séances les remplace.
  const start = load?.weightKg !== undefined && load.date! <= context.date ? { weightKg: load.weightKg, date: load.date!, at: load.at! } : undefined
  const history = performances(context.sessions, exercise.id).filter(({ endedAt }) => !start || endedAt > start.at)
  const last = history.at(-1)
  const step = stepOf(exercise, load)
  const amount = (kg: number) => (assisted ? `${formatKg(kg)} d’aide` : formatKg(kg))

  if (!last && start) {
    const light = context.deload || wasAbsent(start.date, context)
    const weightKg = light ? easier(exercise, start.weightKg, step) : start.weightKg
    return {
      kind: light ? (context.deload ? 'deload' : 'comeback') : 'start',
      weightKg,
      reps: each(() => min),
      message: light
        ? `On démarre en douceur à ${amount(weightKg)}, un peu sous ta charge de départ.`
        : `Ta charge de départ : ${amount(weightKg)}. Vise ${min} répétitions bien faites à chaque série.`,
    }
  }

  if (!last) {
    return {
      kind: 'calibration',
      ...(loaded && { weightKg: load?.guessKg ?? startingLoad(exercise, context.bodyWeightKg, step) }),
      reps: each(() => min),
      message: !loaded
        ? `Première fois : le but est de bien faire le geste, sans forcer.`
        : assisted
          ? `Première fois : on cherche ton niveau en partant avec beaucoup d’aide.`
          : `Première fois : on cherche ta charge en partant très léger.`,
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
    const more = timed ? 5 : 1
    const ceiling = Math.round(max * BODYWEIGHT_CEILING)
    const done = work.reps.every((reps) => reps >= ceiling)
    return {
      kind: 'hold',
      reps: each((i) => Math.max(lastReps(i), Math.min(ceiling, lastReps(i) + more))),
      message: done
        ? 'Tu as largement atteint l’objectif : garde ce niveau et soigne le geste.'
        : timed
          ? 'Vise 5 secondes de plus que la dernière fois.'
          : 'Vise une répétition de plus par série que la dernière fois.',
    }
  }

  const { weightKg } = work
  const lighter = easier(exercise, weightKg, step)
  const top = topReps(exercise, weightKg, range, load?.step)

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

  // Reprise bien tenue : on retrouve la charge d'avant l'absence, sans remonter toute la fourchette.
  const before = history.at(-2)
  const beforeWork = works.at(-2)
  if (
    before && beforeWork && last.feeling !== 'dur' &&
    wasAbsent(before.date, { ...context, date: last.date }) &&
    weightKg !== beforeWork.weightKg && weightKg === easier(exercise, beforeWork.weightKg, step) &&
    [...work.reps, ...beforeWork.reps].every((reps) => reps >= min)
  ) {
    return {
      kind: 'increase',
      weightKg: beforeWork.weightKg,
      reps: each(() => min),
      message: `Reprise réussie : on retrouve ${amount(beforeWork.weightKg)}, vise au moins ${min} répétitions.`,
    }
  }

  if (history.length <= REFINE_SESSIONS && last.feeling === 'facile' && work.reps.length >= last.planned && work.reps.every((reps) => reps >= min)) {
    const jump = Math.max(increment(exercise, weightKg, load?.step), Math.round((weightKg * REFINE_JUMP) / step) * step)
    const next = harder(exercise, weightKg, jump)
    if (next !== weightKg) {
      return { kind: 'increase', weightKg: next, reps: each(() => min), message: `C’était facile : on passe à ${amount(next)}, vise au moins ${min} répétitions.` }
    }
  }

  const atTop = (index: number) => works[index].reps.length >= history[index].planned && works[index].reps.every((reps) => reps >= top)
  const index = works.length - 1
  if (atTop(index)) {
    // Deux fois de suite au maximum : on monte même si c'était dur, sinon on resterait bloqué là.
    const confirmed = index > 0 && works[index - 1].weightKg === weightKg && atTop(index - 1)
    const next = harder(exercise, weightKg, increment(exercise, weightKg, load?.step))
    if (next === weightKg) {
      return { kind: 'hold', weightKg, reps: each(() => max), message: 'Tu n’as plus besoin d’aide : garde ce niveau et soigne le geste.' }
    }
    if (last.feeling !== 'dur' || confirmed) {
      return {
        kind: 'increase',
        weightKg: next,
        reps: each(() => min),
        message: assisted
          ? `Tu as atteint ${top} répétitions partout : on passe à ${amount(next)}, vise au moins ${min} répétitions.`
          : `Tu as atteint ${top} répétitions partout : on monte à ${amount(next)}${load?.step ? '' : ' (ou au cran suivant)'}, vise au moins ${min} répétitions.`,
      }
    }
    return {
      kind: 'hold',
      weightKg,
      reps: each(() => top),
      message: `Même charge : refais ${top} répétitions partout, et on monte la prochaine fois.`,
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
    reps: each((i) => Math.min(top, Math.max(min, lastReps(i) + 1))),
    message:
      top > max
        ? `Le cran suivant est loin : gagne d’abord des répétitions. À ${top} partout, on monte.`
        : `Même charge, une répétition de plus par série si tu peux. À ${max} partout, on monte.`,
  }
}

/** Valeurs préremplies de la prochaine série : l'objectif, ou ce qui vient d'être fait si on s'en est écarté. */
export function suggestSet(entry: ExerciseLog, target: Target): { weightKg?: number; reps: number } {
  const position = entry.done.length
  const planned = target.reps[Math.min(position, target.reps.length - 1)]
  const previous = entry.done.at(-1)
  if (!previous) return { weightKg: target.weightKg, reps: planned }
  const onTarget = previous.weightKg === target.weightKg && previous.reps === target.reps[position - 1]
  return { weightKg: previous.weightKg, reps: onTarget ? planned : previous.reps }
}

/** Répétitions au-delà de la fourchette, dès la première série, qui montrent que la charge est trop légère. */
const TOO_EASY_MARGIN = 3

/**
 * Comme `suggestSet`, mais corrige la charge en cours d'exercice, comme le ferait un coach à côté :
 * une série très en dessous de la fourchette allège la suivante, une première série très au-dessus la charge.
 */
export function adaptSet(exercise: Exercise, entry: ExerciseLog, target: Target, step?: number): { weightKg?: number; reps: number; note?: string } {
  const base = suggestSet(entry, target)
  const previous = entry.done.at(-1)
  if (!previous || previous.weightKg === undefined || !usesWeight(exercise) || target.kind === 'calibration' || entry.done.length >= entry.sets) return base
  const [min, max] = entry.range
  const amount = (kg: number) => (isAssisted(exercise.id) ? `${formatKg(kg)} d’aide` : formatKg(kg))
  if (previous.reps < min - TOO_HEAVY_MARGIN) {
    const lighter = easier(exercise, previous.weightKg, step ?? stepOf(exercise))
    if (lighter !== previous.weightKg) {
      return { weightKg: lighter, reps: min, note: `Série trop dure : je baisse à ${amount(lighter)} pour que tu finisses avec un geste propre.` }
    }
  }
  const pushing = target.kind !== 'deload' && target.kind !== 'comeback'
  if (pushing && entry.done.length === 1 && previous.weightKg === target.weightKg && previous.reps >= max + TOO_EASY_MARGIN) {
    const heavier = harder(exercise, previous.weightKg, increment(exercise, previous.weightKg, step))
    if (heavier !== previous.weightKg) {
      return { weightKg: heavier, reps: min, note: `Bien au-dessus de l’objectif : je monte à ${amount(heavier)} dès cette série.` }
    }
  }
  return base
}

/** Exercices dont la charge montera la prochaine fois, une fois cette séance terminée. */
export function nextIncreases(
  workout: Workout,
  previous: Workout[],
  library: Map<string, Exercise>,
  loads: Load[] = [],
): { exerciseId: string; target: Target }[] {
  if (workout.deload) return []
  const sessions = [...previous, { ...workout, endedAt: workout.endedAt ?? Infinity }]
  return workout.exercises
    .filter((entry) => entry.done.length > 0)
    .map((entry) => ({
      exerciseId: entry.exerciseId,
      target: prescribe(library.get(entry.exerciseId)!, entry, { sessions, date: workout.date, loads }),
    }))
    .filter(({ target }) => target.kind === 'increase')
}
