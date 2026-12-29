import { avoidedExercises, formatProgress, mutedAdvice, rhythm, typicalSession, type Decision } from './advisor'
import { WEEKDAYS } from './dates'
import type { Exercise } from './exercises'
import type { TrainingSettings } from './profile'
import { generateProgram, isFullBody, type Program, type ProgramExercise, type SessionTemplate } from './program'
import { isTuned, swapExercise } from './volume'
import { isAssisted, performances, usesWeight, type Performance, type Workout } from './workout'

// Programme suivant sur mesure : à la fin des 8 semaines, le coach relit l'historique exercice par exercice.
// Il garde ce qui progresse, change ce qui stagne ou recule, et respecte les remplacements appris,
// les jours et les durées réels. Fonctions pures : rien n'est stocké, chaque choix s'explique avec les chiffres.

/** Séances d'un exercice relues, au plus : à peu près un programme. */
export const REVIEW_SESSIONS = 8
/** En dessous, pas assez de recul pour juger : l'exercice reste. */
export const MIN_REVIEW_SESSIONS = 4
/** Entre −2,5 % et +2,5 %, l'exercice ne bouge plus. */
export const STALL = 0.025
/** Dépassement de la durée prévue à partir duquel le contenu est réduit. */
const OVERTIME_MINUTES = 5
/** La séance n'est jamais réduite de plus que ça. */
const MAX_CUT_MINUTES = 15

export type Verdict =
  /** Progrès net : on garde. */
  | 'progresse'
  | 'stagne'
  | 'baisse'
  /** Sans charge, haut de la fourchette tenu deux séances de suite : place à un exercice plus dur. */
  | 'acquis'
  /** Trop peu de séances pour juger : on garde. */
  | 'recul'

export interface Review {
  exerciseId: string
  verdict: Verdict
  /** Séances relues. */
  sessions: number
  /** Écart entre les 2 premières et les 2 dernières séances relues ; absent sans recul. */
  progress?: number
}

const average = (values: number[]) => values.reduce((total, value) => total + value, 0) / values.length

/** Progrès entre le début et la fin des séances relues : force estimée avec une charge, meilleure série sinon. */
function progressOf(history: Performance[], exercise: Exercise): number | null {
  const [before, after] = [history.slice(0, 2), history.slice(-2)]
  const mean = (list: Performance[], score: (p: Performance) => number) => average(list.map(score))
  const ratio = (score: (p: Performance) => number) => {
    const from = mean(before, score)
    return from > 0 ? mean(after, score) / from - 1 : null
  }
  const reps = (p: Performance) => Math.max(...p.sets.map((s) => s.reps))
  if (!usesWeight(exercise)) return ratio(reps)
  if (isAssisted(exercise.id)) {
    // Sur une machine d'assistance, moins d'aide, c'est mieux ; à aide égale, les répétitions tranchent.
    const aid = (p: Performance) => Math.min(...p.sets.map((s) => s.weightKg ?? 0))
    const [from, to] = [mean(before, aid), mean(after, aid)]
    return from !== to && from > 0 ? (from - to) / from : ratio(reps)
  }
  return ratio((p) => Math.max(...p.sets.map((s) => (s.weightKg ?? 0) * (1 + s.reps / 30))))
}

/** Ce que disent les dernières séances d'un exercice du programme (allégées écartées). */
export function reviewExercise(sessions: Workout[], exercise: Exercise, range: ProgramExercise['range']): Review {
  const history = performances(sessions, exercise.id).slice(-REVIEW_SESSIONS)
  const review = { exerciseId: exercise.id, sessions: history.length }
  if (history.length < MIN_REVIEW_SESSIONS) return { ...review, verdict: 'recul' }
  const progress = progressOf(history, exercise)
  if (progress === null) return { ...review, verdict: 'recul' }
  const top = history.slice(-2).every((p) => p.sets.every((s) => s.reps >= range[1]))
  if (!usesWeight(exercise) && top) return { ...review, verdict: 'acquis', progress }
  return { ...review, progress, verdict: progress > STALL ? 'progresse' : progress < -STALL ? 'baisse' : 'stagne' }
}

export interface NextProgramInput {
  /** Réponses du questionnaire en cours. */
  settings: TrainingSettings
  library: Map<string, Exercise>
  today: string
  startDate: string
  /** Machines guidées en priorité (moins de 16 séances faites). */
  guided: boolean
  /** Séances types du programme qui se termine, retouches comprises. */
  templates: SessionTemplate[]
  sessions: Workout[]
  decisions?: Decision[]
  /** Exercices déjà sortis du programme à la demande de la personne (`Tuning` de type `swap`). */
  avoided?: string[]
  /** Garder les jours du questionnaire même si les séances tombent d'autres jours. */
  keepDays?: boolean
}

export interface NextProgramPlan {
  program: Program
  /** Jours de séance du nouveau programme. */
  trainingDays: number[]
  /** Présent quand les jours réels diffèrent des jours prévus : la proposition et sa raison. */
  days?: { days: number[]; reason: string; applied: boolean }
  /** Une phrase par exercice gardé, avec ses chiffres. */
  kept: string[]
  /** Une phrase par exercice changé ou retiré. */
  changed: string[]
  /** Durée, charges des nouveaux exercices. */
  notes: string[]
  /** Résumé d'une ligne pour le journal des décisions. */
  label: string
}

const quote = (exercise: Exercise) => `« ${exercise.name} »`
const plural = (count: number, word: string) => `${count} ${word}${count > 1 ? 's' : ''}`
export const listDays = (days: number[]) => {
  const names = days.toSorted((a, b) => a - b).map((day) => WEEKDAYS[day].toLowerCase())
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names.at(-1)}` : names[0]
}

/** Le chiffre qui justifie le verdict : « +12 % de force sur tes 6 dernières séances ». */
function figure({ progress = 0, sessions }: Review, exercise: Exercise): string {
  const what = !usesWeight(exercise) ? (exercise.measure === 'time' ? 'de temps tenu' : 'de répétitions') : isAssisted(exercise.id) ? 'de progrès' : 'de force'
  return `${formatProgress(progress).replace(/^[+−](?=0 %)/, '')} ${what} sur tes ${sessions} dernières séances`
}

function whyChanged(review: Review, exercise: Exercise): string {
  if (review.verdict === 'acquis') return 'tu tiens le maximum demandé deux séances de suite, c’est acquis'
  return `${figure(review, exercise)}, ${review.verdict === 'baisse' ? 'ça recule' : 'ça ne bouge plus'}`
}

/**
 * Le programme d'après, bâti sur l'historique : même organisation (corps entier jusqu'à 3 séances), exercices faisables seul.
 * Chaque exercice du programme qui se termine est gardé, changé ou retiré, et la raison est donnée.
 */
export function planNextProgram(input: NextProgramInput): NextProgramPlan {
  const { settings, library, today, sessions, decisions = [] } = input
  const done = sessions.filter((s) => s.endedAt !== undefined)
  const kept: string[] = []
  const changed: string[] = []
  const notes: string[] = []

  // Remplacements appris : celui que la personne fait à chaque séance est inscrit, l'exercice évité ne revient pas.
  let { templates } = input
  const change = new Set<string>()
  const refused = new Set(input.avoided)
  const reasons = new Map<string, string>()
  const learned = new Map<string, string>()
  for (const { from, to, times, kind } of avoidedExercises({ sessions: done, library, templates, equipment: settings.equipment, constraints: settings.constraints })) {
    refused.add(from)
    if (kind === 'skipped') {
      change.add(from)
      reasons.set(from, `tu l’as passé ${times} fois de suite`)
      continue
    }
    const swapped = swapExercise(templates, from, to, library)
    if (!isTuned(swapped)) continue
    templates = swapped.templates
    learned.set(to, `${quote(library.get(to)!)} remplace ${quote(library.get(from)!)}, comme tu l’as fait ${times} fois de suite.`)
  }
  const planned = templates.flatMap((t) => t.exercises)
  const current = new Set(planned.map((e) => e.exerciseId))
  // Un exercice sorti du programme parce que la personne le remplaçait ne revient pas comme remplaçant.
  const avoid = new Set([...refused].filter((id) => !current.has(id) || change.has(id)))

  const reviews = new Map<string, Review>()
  for (const { exerciseId, range } of planned) {
    const exercise = library.get(exerciseId)
    if (!exercise || reviews.has(exerciseId)) continue
    const review = reviewExercise(done, exercise, range)
    reviews.set(exerciseId, review)
    if (change.has(exerciseId) || review.verdict === 'progresse' || review.verdict === 'recul') continue
    change.add(exerciseId)
    reasons.set(exerciseId, whyChanged(review, exercise))
  }

  // Jours réels : la règle du conseil de rythme, appliquée au moment où le programme change de toute façon.
  let days: NextProgramPlan['days']
  const habit = rhythm({ sessions: done, today, trainingDays: settings.trainingDays, goal: settings.goal })
  if (habit?.action?.type === 'days' && habit.id !== 'rythme-plus' && !mutedAdvice(decisions, today).has(habit.id)) {
    const proposed = habit.action.days
    // Passer de 4 à 3 séances changerait toute l'organisation : ça reste un conseil, avec son bouton.
    if (isFullBody(proposed) === isFullBody(settings.trainingDays)) days = { days: proposed, reason: habit.text, applied: !input.keepDays }
  }
  const trainingDays = days?.applied ? days.days : settings.trainingDays

  // Durée réelle : si les séances débordent, le contenu est réduit d'autant.
  const typical = typicalSession(done)
  const estimated = average(templates.map((t) => t.estimatedMinutes))
  const over = typical !== null && typical.minutes > settings.sessionMinutes + OVERTIME_MINUTES
  const slow = typical !== null && typical.minutes > estimated + OVERTIME_MINUTES
  const fitting = typical === null ? 0 : Math.max(settings.sessionMinutes - MAX_CUT_MINUTES, Math.round((settings.sessionMinutes * estimated) / typical.minutes))
  // Séances qui tiennent, mais plus lentes que l'estimation : on garde le contenu sans en rajouter, sinon il déborderait à nouveau.
  const limitMinutes = over ? fitting : slow ? Math.max(fitting, ...templates.map((t) => t.estimatedMinutes)) : undefined

  const program = generateProgram({ ...settings, trainingDays }, library, input.startDate, input.guided, {
    templates, keepSets: true, change, avoid, limitMinutes,
  })

  const next = new Set(program.templates.flatMap((t) => t.exercises.map((e) => e.exerciseId)))
  const swaps: string[] = []
  const fresh = new Set<string>()
  const told = new Set<string>()
  const unjudged: string[] = []
  let removed = 0
  for (const template of templates) {
    const after = program.templates.find(({ key }) => key === template.key)
    for (const { exerciseId, slot } of template.exercises) {
      const exercise = library.get(exerciseId)
      if (!exercise || told.has(exerciseId)) continue
      told.add(exerciseId)
      const review = reviews.get(exerciseId)!
      const reason = reasons.get(exerciseId)
      if (next.has(exerciseId)) {
        if (learned.has(exerciseId)) kept.push(learned.get(exerciseId)!)
        else if (reason) kept.push(`${quote(exercise)} : ${reason}. Ta salle n’a pas d’équivalent faisable seul, alors je le garde : revois le geste en vidéo.`)
        else if (review.verdict === 'recul') unjudged.push(quote(exercise))
        else kept.push(`${quote(exercise)} : ${figure(review, exercise)}. Je le garde.`)
        continue
      }
      const heir = after?.exercises.find((e) => e.slot === slot && e.exerciseId !== exerciseId)
      const other = heir && library.get(heir.exerciseId)
      if (other && reason) {
        if (!current.has(other.id)) fresh.add(other.id)
        swaps.push(`${exercise.name} → ${other.name}`)
        changed.push(`${quote(exercise)} : ${reason}. ${quote(other)} prend sa place, pour relancer les mêmes muscles autrement.`)
      } else if (over) {
        removed++
        changed.push(`${quote(exercise)} sort du programme : tes séances durent ${typical.minutes} minutes pour ${settings.sessionMinutes} prévues.`)
      } else {
        removed++
        changed.push(`${quote(exercise)} sort du programme : ${reason ?? 'il ne tenait plus dans ta durée de séance'}.`)
      }
    }
  }

  const keptCount = kept.length + unjudged.length
  if (unjudged.length > 0) {
    const names = unjudged.length > 1 ? `${unjudged.slice(0, -1).join(', ')} et ${unjudged.at(-1)}` : unjudged[0]
    kept.push(`Moins de ${MIN_REVIEW_SESSIONS} séances, pas assez pour juger : je garde ${names}.`)
  }
  if (over) {
    const lighter = average(program.templates.map((t) => t.estimatedMinutes)) < estimated
    notes.push(`Tes séances durent ${typical.minutes} minutes pour ${settings.sessionMinutes} prévues : ${lighter ? 'j’ai prévu un contenu qui tient vraiment dans ton temps' : 'le contenu est déjà au plus court, c’est sur les pauses que tu peux gagner du temps'}.`)
  }
  if (fresh.size > 0) {
    const weighted = [...fresh].some((id) => usesWeight(library.get(id)!))
    notes.push(`Tu repars de tes charges actuelles sur les exercices gardés.${weighted ? ' Pour un nouvel exercice, je te guide à la première série pour trouver ta charge.' : ''}`)
  } else {
    notes.push('Tu repars de tes charges actuelles, avec le même nombre de séries.')
  }

  const label = `Programme suivant : ${plural(keptCount, 'exercice')} gardé${keptCount > 1 ? 's' : ''}, ${changed.length - removed} changé${changed.length - removed > 1 ? 's' : ''}${removed > 0 ? `, ${removed} retiré${removed > 1 ? 's' : ''}` : ''}${swaps.length > 0 ? ` (${swaps.join(', ')})` : ''}${days?.applied ? `. Jours : ${listDays(days.days)}` : ''}`
  return { program, trainingDays, days, kept, changed, notes, label }
}
