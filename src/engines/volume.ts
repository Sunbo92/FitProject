import type { Exercise, MuscleGroup } from './exercises'
import { estimateMinutes, SECONDS_PER_SET, type ProgramExercise, type SessionTemplate, type Tuning } from './program'
import { DEFAULT_RANGE } from './workout'

// Volume par muscle : le coach retouche les séances types du programme (une série de plus ou de moins pour un groupe,
// un exercice remplacé). Fonctions pures : elles rendent les séances retouchées et ce qui a changé, en clair.

/** Au-delà, une série de plus fatigue sans faire progresser un débutant. */
export const MAX_SETS = 4
export const MIN_SETS = 2
/** Dépassement toléré de la durée prévue quand on ajoute une série. */
const TOLERANCE_MINUTES = 5

/** Temps disponible : la durée prévue et, quand on la connaît, la durée réelle des dernières séances. */
export interface TimeBudget {
  planned: number
  real?: number
}

export interface Tuned {
  templates: SessionTemplate[]
  /** Une phrase par exercice touché, à afficher telle quelle. */
  changes: string[]
}

/** Pourquoi rien n'a changé : pas le temps, déjà au maximum (ou au minimum), ou rien à retoucher. */
export type Refusal = 'time' | 'limit' | 'none'
export type TuneResult = Tuned | { refused: Refusal }

export const isTuned = (result: TuneResult): result is Tuned => 'templates' in result

const withExercises = (template: SessionTemplate, exercises: ProgramExercise[]): SessionTemplate => ({
  ...template,
  exercises,
  estimatedMinutes: estimateMinutes(exercises, template.cardio?.minutes ?? 0),
})

const setsChange = (exercise: Exercise, from: number, to: number) => `${exercise.name} passe de ${from} à ${to} séries`

/** Retouche une séance type sur un exercice du groupe, choisi par `pick` ; null si la séance n'en a pas. */
function retouch(
  templates: SessionTemplate[],
  group: MuscleGroup,
  library: Map<string, Exercise>,
  delta: 1 | -1,
  pick: (candidates: ProgramExercise[], template: SessionTemplate) => ProgramExercise | 'time' | undefined,
): TuneResult {
  const changes: string[] = []
  let inGroup = false
  let late = false
  const next = templates.map((template) => {
    const candidates = template.exercises.filter((e) => library.get(e.exerciseId)?.group === group)
    inGroup ||= candidates.length > 0
    const chosen = pick(candidates, template)
    if (chosen === 'time') late = true
    if (!chosen || chosen === 'time') return template
    changes.push(setsChange(library.get(chosen.exerciseId)!, chosen.sets, chosen.sets + delta))
    return withExercises(template, template.exercises.map((e) => (e === chosen ? { ...e, sets: e.sets + delta } : e)))
  })
  if (changes.length > 0) return { templates: next, changes }
  return { refused: late ? 'time' : inGroup ? 'limit' : 'none' }
}

/**
 * Une série de plus par séance pour le groupe : sur son exercice le moins fourni (le plus complet en cas d'égalité), 4 séries au plus,
 * et seulement si la séance garde une durée tenable.
 */
export function addSet(templates: SessionTemplate[], group: MuscleGroup, library: Map<string, Exercise>, budget: TimeBudget): TuneResult {
  return retouch(templates, group, library, 1, (candidates, template) => {
    // Le moins fourni d'abord : une série retirée plus tôt revient là où elle manque.
    const chosen = candidates.filter((e) => e.sets < MAX_SETS).toSorted((a, b) => a.sets - b.sets)[0]
    if (!chosen) return undefined
    const extra = (SECONDS_PER_SET + chosen.restSeconds) / 60
    return (budget.real ?? template.estimatedMinutes) + extra <= budget.planned + TOLERANCE_MINUTES ? chosen : 'time'
  })
}

/** Une série de moins par séance pour le groupe : sur son exercice le plus chargé en séries, le moins important en cas d'égalité. */
export function removeSet(templates: SessionTemplate[], group: MuscleGroup, library: Map<string, Exercise>): TuneResult {
  return retouch(templates, group, library, -1, (candidates) =>
    candidates.filter((e) => e.sets > MIN_SETS).reduce<ProgramExercise | undefined>((most, e) => (most && most.sets > e.sets ? most : e), undefined),
  )
}

/** Remplace un exercice dans toutes les séances types où il figure. Séries et repos restent. */
export function swapExercise(templates: SessionTemplate[], from: string, to: string, library: Map<string, Exercise>): TuneResult {
  const before = library.get(from)
  const after = library.get(to)
  if (!before || !after || after.spotter) return { refused: 'none' }
  let swapped = false
  const next = templates.map((template) => {
    if (!template.exercises.some((e) => e.exerciseId === from) || template.exercises.some((e) => e.exerciseId === to)) return template
    swapped = true
    return withExercises(
      template,
      template.exercises.map((e) => {
        if (e.exerciseId !== from) return e
        const { replaces: _, ...rest } = e
        return { ...rest, exerciseId: to, range: after.measure === before.measure ? e.range : DEFAULT_RANGE[after.measure] }
      }),
    )
  })
  return swapped ? { templates: next, changes: [`« ${after.name} » remplace « ${before.name} »`] } : { refused: 'none' }
}

export function tune(templates: SessionTemplate[], tuning: Tuning, library: Map<string, Exercise>, budget: TimeBudget): TuneResult {
  if (tuning.type === 'swap') return swapExercise(templates, tuning.from, tuning.to, library)
  return tuning.delta > 0 ? addSet(templates, tuning.group, library, budget) : removeSet(templates, tuning.group, library)
}

/** Rejoue des réglages sur un programme recalculé (jours ou durée changés) : ceux qui n'ont plus de sens sont abandonnés. */
export function retune(
  templates: SessionTemplate[],
  tunings: Tuning[],
  library: Map<string, Exercise>,
  plannedMinutes: number,
): { templates: SessionTemplate[]; tuning: Tuning[] } {
  const kept: Tuning[] = []
  for (const tuning of tunings) {
    const result = tune(templates, tuning, library, { planned: plannedMinutes })
    if (!isTuned(result)) continue
    templates = result.templates
    kept.push(tuning)
  }
  return { templates, tuning: kept }
}

export const joinChanges = (changes: string[]) => (changes.length > 1 ? `${changes.slice(0, -1).join(', ')} et ${changes.at(-1)}` : (changes[0] ?? ''))
