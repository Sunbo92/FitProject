import { addDays, daysBetween, weekday, WEEKDAYS } from './dates'
import { realSessionsPerWeek, type AdaptiveNeeds } from './energy'
import { MUSCLE_GROUPS, type Constraint, type Equipment, type Exercise, type MuscleGroup } from './exercises'
import type { Goal, SessionMinutes } from './profile'
import { SESSION_MINUTES } from './profile'
import { isAvailable, type SessionTemplate } from './program'
import { ABSENCE_DAYS } from './progression'
import { addSet, isTuned, MAX_SETS, removeSet, swapExercise, type TimeBudget } from './volume'
import { weekStart } from './tracking'
import { isAssisted, performances, usesWeight, type Workout } from './workout'

// Le coach observe ce qui se passe vraiment (rythme, durée, pauses, ressenti, progrès par muscle, pesées)
// et en tire des conseils chiffrés, propres à la personne. Fonctions pures : rien n'est stocké.

export type AdviceId =
  | 'rythme-moins' | 'rythme-jour' | 'rythme-plus' | 'duree' | 'pauses' | 'cardio' | 'fatigue' | 'retard' | 'trop-dur' | 'remplace' | 'pesee' | 'energie'
  /** Programme suivant lancé : pas un conseil, une ligne du journal (`engines/nextProgram`). */
  | 'programme'

/** Réglage que l'app peut appliquer d'un geste, avec l'accord de l'utilisateur. */
export type AdviceAction =
  | { type: 'days'; days: number[] }
  | { type: 'minutes'; minutes: SessionMinutes }
  | { type: 'rest'; adjust: -30 | 0 | 30 }
  | { type: 'lighter' }
  | { type: 'extra-set'; group: MuscleGroup }
  | { type: 'fewer-sets'; group: MuscleGroup }
  | { type: 'swap'; from: string; to: string }

export interface Advice {
  id: AdviceId
  title: string
  /** Le constat, avec les chiffres de la personne, puis ce que le coach propose. */
  text: string
  action?: AdviceAction
  /** Libellé du bouton qui applique `action`. */
  actionLabel?: string
}

export interface AdvisorContext {
  today: string
  goal: Goal
  /** 0 = lundi … 6 = dimanche. */
  trainingDays: number[]
  sessionMinutes: SessionMinutes
  /** Toutes les séances ; celles en cours sont ignorées. */
  sessions: Workout[]
  /** Dates des pesées. */
  weighIns: string[]
  library: Map<string, Exercise>
  energy?: AdaptiveNeeds
  /** Réponses déjà données aux conseils : elles les font taire un moment. */
  decisions?: Decision[]
  /** Séances types du programme en cours : un réglage n'est proposé que s'il y est faisable. */
  templates?: SessionTemplate[]
  /** Matériel de la salle et zones sensibles, pour ne proposer qu'un exercice faisable. */
  equipment?: Equipment[]
  constraints?: Constraint[]
  /** Début du programme en cours : la durée des séances d'un programme précédent ne dit rien de celui-ci. */
  programStart?: string
  /** Ce que sera la prochaine séance prévue. */
  next?: { deload: boolean; boss: boolean }
}

export type DecisionChoice = 'applied' | 'later'

/** Ce que la personne a répondu à un conseil. */
export interface Decision {
  date: string
  adviceId: AdviceId
  choice: DecisionChoice
  /** Titre du conseil, ou changement fait, tel qu'affiché dans le journal. */
  label: string
  /** Heure de la réponse : dit si une séance a été lancée depuis. */
  at?: number
  /** Réglage fait par le coach en fin de bloc (`at` = fin de la séance boss), annoncé dans le bilan. */
  auto?: boolean
}

/** « Plus tard » : le conseil revient au bout de 2 semaines. */
const LATER_DAYS = 14
/** Après un réglage, l'historique d'avant ne doit pas en réclamer un autre aussitôt. */
const APPLIED_DAYS = 28
/** Conseils qui parlent du même réglage : répondre à l'un fait taire les autres. */
const FAMILIES: AdviceId[][] = [['rythme-moins', 'rythme-jour', 'rythme-plus'], ['duree', 'pauses']]
/** Un nombre de séries qui vient de changer se laisse juger avant de changer dans l'autre sens. */
const DOSAGE: AdviceId[] = ['retard', 'trop-dur']
const family = ({ adviceId: id, choice }: Decision) =>
  choice === 'applied' && DOSAGE.includes(id) ? DOSAGE : (FAMILIES.find((ids) => ids.includes(id)) ?? [id])

export function mutedAdvice(decisions: Decision[], today: string): Set<AdviceId> {
  return new Set(
    decisions
      .filter((d) => daysBetween(d.date, today) < (d.choice === 'later' ? LATER_DAYS : APPLIED_DAYS))
      .flatMap((d) => family(d)),
  )
}

const WEEKS = 4
const MIN_WEEKS = 3
const MISSED_WEEKS = 3
const DAY_SESSIONS = 6
const OFF_PLAN_SESSIONS = 3
const DURATION_SESSIONS = 5
const MIN_DURATION_SESSIONS = 3
const OVERTIME_MINUTES = 10
/** Durée d'une série, ajoutée au repos prévu pour comparer avec l'écart entre deux validations. */
const SET_SECONDS = 40
const LONG_PAUSE_SECONDS = 45
const MIN_PAUSES = 10
/** Au-delà, ce n'est plus une pause : téléphone, discussion, machine occupée. */
const MAX_PAUSE_SECONDS = 600
const CARDIO_SESSIONS = 6
const MIN_CARDIO_SESSIONS = 4
const FATIGUE_DAYS = 10
const HARD_SHARE = 0.5
const PROGRESS_SESSIONS = 4
/** Au-delà, les gains faciles des débuts cacheraient un groupe qui ne bouge plus. */
const PROGRESS_WINDOW = 8
/** Un exercice absent des dernières séances est sorti du programme : il ne dit plus rien du groupe. */
const CURRENT_SESSIONS = 12
/** Un groupe qui gagne plus que ça progresse : dur ou non, on ne lui retire rien. */
const PROGRESSING = 0.025
const BEHIND_GAP = 0.08
const AVOIDED_TIMES = 3
export const HARD_SESSIONS = 3
const WEIGH_IN_DAYS = 10

const median = (values: number[]) => {
  const ordered = values.toSorted((a, b) => a - b)
  const middle = Math.floor(ordered.length / 2)
  return ordered.length % 2 ? ordered[middle] : (ordered[middle - 1] + ordered[middle]) / 2
}
const average = (values: number[]) => values.reduce((total, value) => total + value, 0) / values.length
const dayName = (day: number) => WEEKDAYS[day].toLowerCase()
const listDays = (days: number[]) => {
  const names = days.toSorted((a, b) => a - b).map(dayName)
  return names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names.at(-1)}` : names[0]
}
export const formatPause = (seconds: number) => {
  const rounded = Math.round(seconds / 15) * 15
  const minutes = Math.floor(rounded / 60)
  return minutes === 0 ? `${rounded} s` : rounded % 60 === 0 ? `${minutes} min` : `${minutes} min ${rounded % 60}`
}
const percent = (ratio: number) => `${ratio >= 0 ? '+' : '−'}${Math.abs(Math.round(ratio * 100))} %`

const finished = (sessions: Workout[]) => sessions.filter((s) => s.endedAt !== undefined).toSorted((a, b) => a.startedAt - b.startedAt)

/**
 * Séances faites pendant les dernières semaines entières. Ne comptent pas : la semaine en cours, la toute première
 * (commencée en route ou passée au calibrage) et les semaines vides d'une vraie coupure (vacances, maladie) :
 * une absence ne dit rien du rythme habituel.
 */
function recentWeeks(sessions: Workout[], today: string): number[] | null {
  const dates = sessions.map((s) => s.date)
  const first = dates.toSorted()[0]
  if (!first) return null
  const current = weekStart(today)
  const days = [...dates.toSorted(), today]
  const away = (start: string) =>
    days.some((day, i) => i > 0 && day > addDays(start, 6) && days[i - 1] < start && daysBetween(days[i - 1], day) > ABSENCE_DAYS)
  const starts = Array.from({ length: WEEKS }, (_, i) => addDays(current, -7 * (i + 1))).filter((start) => start > weekStart(first) && !away(start))
  if (starts.length < MIN_WEEKS) return null
  return starts.map((start) => dates.filter((date) => weekStart(date) === start).length)
}

/** Jour de repos entre deux séances, quand c'est possible. */
const spaced = (days: number[]) => !days.some((day) => days.includes((day + 1) % 7))

export function rhythm({ sessions, today, trainingDays, goal }: Pick<AdvisorContext, 'sessions' | 'today' | 'trainingDays' | 'goal'>): Advice | null {
  const done = finished(sessions)
  const target = trainingDays.length
  const recent = done.slice(-DAY_SESSIONS)

  // Le plan dit un jour, la réalité un autre : on aligne le plan.
  const offPlan = recent.filter((s) => !trainingDays.includes(weekday(s.date)))
  if (recent.length >= DAY_SESSIONS && offPlan.length >= OFF_PLAN_SESSIONS) {
    const counts = new Map<number, number>()
    for (const s of recent) counts.set(weekday(s.date), (counts.get(weekday(s.date)) ?? 0) + 1)
    const days = [...counts].toSorted((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, target).map(([day]) => day).toSorted((a, b) => a - b)
    if (days.length === target && days.join() !== [...trainingDays].sort((a, b) => a - b).join()) {
      return {
        id: 'rythme-jour',
        title: 'Ton vrai rythme',
        text: `Sur tes ${recent.length} dernières séances, ${offPlan.length} sont tombées un autre jour que prévu. Tu viens surtout le ${listDays(days)} : autant que le plan te suive.`,
        action: { type: 'days', days },
        actionLabel: `Passer au ${listDays(days)}`,
      }
    }
  }

  const weeks = recentWeeks(done, today)
  if (!weeks) return null
  const missed = weeks.filter((count) => count < target).length
  if (missed >= MISSED_WEEKS && target > 2) {
    const since = addDays(weekStart(today), -7 * WEEKS)
    const attended = (day: number) => done.filter((s) => s.date >= since && weekday(s.date) === day).length
    const dropped = trainingDays.toSorted((a, b) => attended(a) - attended(b) || b - a)[0]
    const days = trainingDays.filter((day) => day !== dropped)
    const usual = Math.round(average(weeks))
    return {
      id: 'rythme-moins',
      title: 'Un rythme qui te ressemble',
      text: `Sur tes ${weeks.length} dernières semaines d’entraînement, tu as fait ${usual} séance${usual > 1 ? 's' : ''} en moyenne pour ${target} prévues, et c’est le ${dayName(dropped)} qui saute le plus souvent. ${days.length} séances tenues valent mieux que ${target} prévues : je te propose le ${listDays(days)}, et tes semaines redeviennent gagnables.`,
      action: { type: 'days', days },
      actionLabel: `Passer à ${days.length} séances`,
    }
  }
  if (missed === 0 && weeks.length === WEEKS && target === 2 && goal !== 'forme' && done.slice(-4).every((s) => s.feeling !== 'dur')) {
    const free = [0, 1, 2, 3, 4, 5, 6].filter((day) => !trainingDays.includes(day))
    const extra = free.find((day) => spaced([...trainingDays, day])) ?? free[0]
    const days = [...trainingDays, extra].toSorted((a, b) => a - b)
    return {
      id: 'rythme-plus',
      title: 'Prêt pour une séance de plus',
      text: `Quatre semaines sans manquer une séance, et aucune des dernières ne t’a paru dure. Une troisième séance, le ${dayName(extra)}, accélérerait nettement tes résultats. À toi de voir : deux séances tenues restent un très bon rythme.`,
      action: { type: 'days', days },
      actionLabel: `Ajouter le ${dayName(extra)}`,
    }
  }
  return null
}

/** Écarts entre deux séries d'un même exercice, comparés au repos prévu (réglage du repos compris). */
function pauseOverrun(sessions: Workout[]): { real: number; planned: number } | null {
  const gaps: { real: number; planned: number }[] = []
  for (const session of sessions) {
    for (const { done, restSeconds } of session.exercises) {
      for (let i = 1; i < done.length; i++) {
        const real = (done[i].at - done[i - 1].at) / 1000
        if (real > 0 && real <= MAX_PAUSE_SECONDS) gaps.push({ real, planned: restSeconds + SET_SECONDS })
      }
    }
  }
  if (gaps.length < MIN_PAUSES) return null
  return { real: median(gaps.map((g) => g.real)) - SET_SECONDS, planned: median(gaps.map((g) => g.planned)) - SET_SECONDS }
}

/** Durée et pause habituelles sur les dernières séances complètes ; null sans assez de recul. */
export function typicalSession(sessions: Workout[]) {
  const full = finished(sessions).filter((s) => !s.express).slice(-DURATION_SESSIONS)
  if (full.length < MIN_DURATION_SESSIONS) return null
  const minutes = Math.round(median(full.map((s) => (s.endedAt! - s.startedAt) / 60_000)))
  return { sessions: full.length, minutes, pauses: pauseOverrun(full) }
}

/** Séances par semaine réellement faites ; null sans assez de recul. */
export function realRhythm(sessions: Workout[], today: string): number | null {
  const rhythm = realSessionsPerWeek(finished(sessions).map((s) => s.date), today, -1)
  return rhythm < 0 ? null : rhythm
}

function duration({ sessions, sessionMinutes, programStart = '' }: AdvisorContext): Advice | null {
  const typical = typicalSession(sessions.filter((s) => s.date >= programStart))
  if (!typical) return null
  const { minutes: real, pauses } = typical
  if (real < sessionMinutes + OVERTIME_MINUTES) return null
  const constat = `Tes ${typical.sessions} dernières séances ont duré ${real} minutes en moyenne, pour ${sessionMinutes} prévues.`
  if (pauses && pauses.real >= pauses.planned + LONG_PAUSE_SECONDS) {
    return {
      id: 'pauses',
      title: 'Où part ton temps',
      text: `${constat} Le temps part dans les pauses : ${formatPause(pauses.real)} entre deux séries, pour ${formatPause(pauses.planned)} conseillées. Repars dès que le chrono sonne et tu retrouves ta durée, sans rien retirer à la séance.`,
    }
  }
  const longer = SESSION_MINUTES.find((minutes) => minutes > sessionMinutes && minutes + OVERTIME_MINUTES > real)
  return {
    id: 'duree',
    title: 'Une durée réaliste',
    text: longer
      ? `${constat} Tes pauses sont correctes : c’est la séance qui est trop pleine pour ${sessionMinutes} minutes. Soit tu prévois ${longer} minutes pour le même contenu, soit tu choisis une durée plus courte au lancement et je retire les exercices les moins importants.`
      : `${constat} Tes pauses sont correctes : la séance est trop pleine. Choisis une durée plus courte au lancement, je retire les exercices les moins importants.`,
    ...(longer && { action: { type: 'minutes', minutes: longer } as const, actionLabel: `Prévoir ${longer} minutes` }),
  }
}

function cardio({ sessions, goal }: AdvisorContext): Advice | null {
  if (goal !== 'perte') return null
  const planned = finished(sessions).filter((s) => s.cardio).slice(-CARDIO_SESSIONS)
  if (planned.length < MIN_CARDIO_SESSIONS) return null
  const skipped = planned.filter((s) => !s.cardio!.done).length
  if (skipped <= planned.length / 2) return null
  return {
    id: 'cardio',
    title: 'Le cardio de fin saute souvent',
    text: `Sur tes ${planned.length} dernières séances, le cardio a sauté ${skipped} fois. Pour ta perte de graisse, il compte. Deux pistes : le faire en échauffement, avant la fatigue, ou le remplacer par 20 minutes de marche le lendemain.`,
  }
}

function fatigue({ sessions, today, next }: AdvisorContext): Advice | null {
  // Déjà allégée : rien à proposer de plus.
  if (next?.deload) return null
  const recent = finished(sessions).filter((s) => !s.deload && daysBetween(s.date, today) <= FATIGUE_DAYS).slice(-2)
  if (recent.length < 2) return null
  const hard = (session: Workout) => {
    const rated = session.exercises.filter((e) => e.feeling)
    return session.feeling === 'dur' || (rated.length >= 3 && rated.filter((e) => e.feeling === 'dur').length / rated.length >= HARD_SHARE)
  }
  if (!recent.every(hard)) return null
  return {
    id: 'fatigue',
    title: 'Deux séances dures d’affilée',
    text: 'Tes deux dernières séances t’ont paru dures. Ce n’est pas un manque de volonté, c’est de la fatigue qui s’accumule. Je te propose une prochaine séance allégée : une série de moins et un cran en dessous. Tu repartiras plus fort, et tu ne perds rien.' +
      (next?.boss ? ' C’est la séance du boss : il ne sera pas tenté cette fois.' : ''),
    action: { type: 'lighter' },
    actionLabel: 'Alléger la prochaine séance',
  }
}

/** Progrès de la force estimée (formule d'Epley) entre le début et la fin des 8 dernières séances d'un exercice. */
function exerciseProgress(sessions: Workout[], exercise: Exercise): number | null {
  const history = performances(sessions, exercise.id).slice(-PROGRESS_WINDOW)
  if (history.length < PROGRESS_SESSIONS) return null
  const strength = ({ sets }: (typeof history)[number]) => Math.max(...sets.map((s) => (s.weightKg ?? 0) * (1 + s.reps / 30)))
  const before = average(history.slice(0, 2).map(strength))
  const after = average(history.slice(-2).map(strength))
  return before > 0 ? after / before - 1 : null
}

export interface GroupProgress { group: MuscleGroup; progress: number; exercises: number }

/** Progrès récent moyen par groupe musculaire, sur les exercices encore pratiqués, du plus fort au plus faible. */
export function groupProgress(sessions: Workout[], library: Map<string, Exercise>): GroupProgress[] {
  const done = finished(sessions)
  const groups = new Map<MuscleGroup, number[]>()
  const ids = new Set(done.slice(-CURRENT_SESSIONS).flatMap((s) => s.exercises.map((e) => e.exerciseId)))
  for (const id of ids) {
    const exercise = library.get(id)
    if (!exercise || !usesWeight(exercise) || isAssisted(id)) continue
    const progress = exerciseProgress(done, exercise)
    if (progress !== null) groups.set(exercise.group, [...(groups.get(exercise.group) ?? []), progress])
  }
  return [...groups]
    .map(([group, values]) => ({ group, progress: Math.round(average(values) * 100) / 100, exercises: values.length }))
    .toSorted((a, b) => b.progress - a.progress)
}

/** Durée prévue et durée réelle des dernières séances : ce qui dit s'il reste de la place pour une série. */
export const timeBudget = (sessions: Workout[], planned: number): TimeBudget => ({ planned, real: typicalSession(sessions)?.minutes })

export const groupName = (group: MuscleGroup) => MUSCLE_GROUPS[group].toLowerCase()
export const formatProgress = percent

/** Le groupe qui progresse nettement moins que le meilleur ; null si l'écart est faible ou le recul insuffisant. */
export function laggingGroup(sessions: Workout[], library: Map<string, Exercise>): { best: GroupProgress; worst: GroupProgress } | null {
  const groups = groupProgress(sessions, library)
  if (groups.length < 2) return null
  const best = groups[0]
  const worst = groups.at(-1)!
  return best.progress - worst.progress < BEHIND_GAP || worst.progress > BEHIND_GAP / 2 ? null : { best, worst }
}

/**
 * Pour chaque groupe : ses exercices notés ont-ils tous été jugés durs, séance après séance ?
 * Séances allégées, express et boss écartées : elles ne disent rien du dosage normal.
 */
function hardVerdicts(sessions: Workout[], library: Map<string, Exercise>): Map<MuscleGroup, boolean[]> {
  const verdicts = new Map<MuscleGroup, boolean[]>()
  for (const session of finished(sessions).filter((s) => !s.deload && !s.express && !s.boss)) {
    const rated = session.exercises.filter((e) => e.feeling && e.done.length > 0)
    for (const group of new Set(rated.flatMap((e) => library.get(e.exerciseId)?.group ?? []))) {
      const hard = rated.filter((e) => library.get(e.exerciseId)?.group === group).every((e) => e.feeling === 'dur')
      verdicts.set(group, [...(verdicts.get(group) ?? []), hard])
    }
  }
  return verdicts
}

/**
 * Groupes jugés durs lors des 3 dernières séances où ils ont été travaillés, et qui ne progressent plus.
 * Dur mais en progrès, c'est un entraînement qui marche : on n'y touche pas.
 */
export function hardGroups(sessions: Workout[], library: Map<string, Exercise>): MuscleGroup[] {
  const progressing = new Set(groupProgress(sessions, library).filter((g) => g.progress > PROGRESSING).map((g) => g.group))
  return [...hardVerdicts(sessions, library)]
    .filter(([group, list]) => list.length >= HARD_SESSIONS && list.slice(-HARD_SESSIONS).every(Boolean) && !progressing.has(group))
    .map(([group]) => group)
}

/** Groupes bien digérés : aucune des 3 dernières séances jugée dure. */
export function easedGroups(sessions: Workout[], library: Map<string, Exercise>): MuscleGroup[] {
  return [...hardVerdicts(sessions, library)]
    .filter(([, list]) => list.length >= HARD_SESSIONS && !list.slice(-HARD_SESSIONS).some(Boolean))
    .map(([group]) => group)
}

function behind({ sessions, library, templates, sessionMinutes }: AdvisorContext): Advice | null {
  const lagging = laggingGroup(sessions, library)
  if (!lagging) return null
  const { best, worst } = lagging
  const constat = `Sur tes dernières séances : ${groupName(best.group)} ${percent(best.progress)} de force, ${groupName(worst.group)} ${percent(worst.progress)}. C’est normal, chaque muscle a son rythme.`
  const advice = { id: 'retard', title: 'Tes points forts, ton point faible' } as const
  const video = 'revois le geste en vidéo, c’est souvent là que ça se joue'
  // Un groupe déjà jugé trop dur n'a pas besoin de volume en plus.
  if (hardGroups(sessions, library).includes(worst.group)) return { ...advice, text: `${constat} Ce groupe te paraît déjà dur : pas de série en plus, ${video}.` }
  const budget = timeBudget(sessions, sessionMinutes)
  const result = templates ? addSet(templates, worst.group, library, budget) : undefined
  if (result && !isTuned(result)) {
    if (result.refused === 'none') return null
    const why =
      result.refused === 'time'
        ? `Je lui ajouterais bien une série, mais tes séances durent déjà ${budget.real ?? sessionMinutes} minutes pour ${sessionMinutes} prévues`
        : `Ce groupe est déjà à ${MAX_SETS} séries, le maximum que je donne`
    return { ...advice, text: `${constat} ${why} : ${video}.` }
  }
  return {
    ...advice,
    text: `${constat} Pour relancer ce groupe, je peux lui ajouter une série par séance ; ${video}.`,
    action: { type: 'extra-set', group: worst.group },
    actionLabel: 'Ajouter une série',
  }
}

function tooHard({ sessions, library, templates }: AdvisorContext): Advice | null {
  const group = hardGroups(sessions, library).find((g) => !templates || isTuned(removeSet(templates, g, library)))
  if (!group) return null
  return {
    id: 'trop-dur',
    title: 'Un groupe qui sature',
    text: `Tu as jugé tes exercices du groupe ${groupName(group)} durs ${HARD_SESSIONS} séances de suite, sans progrès net pour l’instant. Plutôt que de forcer, je te propose une série de moins sur ce groupe : tu récupères mieux, et tes charges repartent.`,
    action: { type: 'fewer-sets', group },
    actionLabel: 'Retirer une série',
  }
}

export interface AvoidedExercise { from: string; to: string; times: number; kind: 'replaced' | 'skipped' }

/**
 * Exercices du programme remplacés (toujours par le même) ou passés à chaque fois, sur les 8 dernières séances.
 * Pour un exercice passé, `to` est un exercice équivalent, faisable seul avec le matériel de la salle.
 */
export function avoidedExercises({ sessions, library, templates, equipment, constraints = [] }: Pick<AdvisorContext, 'sessions' | 'library' | 'templates' | 'equipment' | 'constraints'>): AvoidedExercise[] {
  const seen = new Map<string, { replacedBy: string[]; skipped: number; kept: number }>()
  for (const session of finished(sessions).slice(-8)) {
    for (const entry of session.exercises) {
      const planned = entry.replacedId ?? entry.exerciseId
      const stats = seen.get(planned) ?? { replacedBy: [], skipped: 0, kept: 0 }
      if (entry.replacedId) stats.replacedBy.push(entry.exerciseId)
      else if (entry.skipped && entry.done.length === 0) stats.skipped++
      else stats.kept++
      seen.set(planned, stats)
    }
  }
  // Un exercice déjà sorti du programme n'a plus rien à changer.
  const swappable = (from: string, to: string) => !templates || isTuned(swapExercise(templates, from, to, library))
  const usable = (exercise: Exercise) =>
    !exercise.spotter && (!equipment || isAvailable(exercise, { equipment })) && !exercise.contraindications.some((c) => constraints.includes(c))
  const found: AvoidedExercise[] = []
  for (const [from, { replacedBy, skipped, kept }] of seen) {
    const exercise = library.get(from)
    if (!exercise || kept > 0) continue
    if (replacedBy.length >= AVOIDED_TIMES) {
      const to = replacedBy.at(-1)!
      if (library.has(to) && replacedBy.every((item) => item === to) && swappable(from, to)) found.push({ from, to, times: replacedBy.length, kind: 'replaced' })
    } else if (skipped >= AVOIDED_TIMES) {
      const to = exercise.substitutes?.find((item) => library.has(item) && usable(library.get(item)!) && swappable(from, item))
      if (to) found.push({ from, to, times: skipped, kind: 'skipped' })
    }
  }
  return found
}

/** Un exercice du programme remplacé ou passé presque à chaque fois : le coach l'apprend. */
function avoided(context: AdvisorContext): Advice | null {
  const [first] = avoidedExercises(context)
  if (!first) return null
  const { from, to, times, kind } = first
  const exercise = context.library.get(from)!
  const other = context.library.get(to)!
  const action = { type: 'swap', from, to } as const
  return kind === 'replaced'
    ? {
        id: 'remplace',
        title: 'J’ai compris ta préférence',
        text: `Tu as remplacé « ${exercise.name} » par « ${other.name} » ${times} fois de suite. Inutile de le refaire à chaque séance : je peux l’inscrire à ta place dans le programme.`,
        action,
        actionLabel: 'Mettre à jour le programme',
      }
    : {
        id: 'remplace',
        title: 'Un exercice que tu évites',
        text: `Tu as passé « ${exercise.name} » ${times} fois de suite. S’il ne te convient pas, changeons-le plutôt que de laisser un trou dans ta séance : « ${other.name} » travaille les mêmes muscles.`,
        action,
        actionLabel: `Essayer « ${other.name} »`,
      }
}

function weighIn({ weighIns, today, goal, sessions }: AdvisorContext): Advice | null {
  if (goal === 'forme' || finished(sessions).length < 2) return null
  const last = weighIns.filter((date) => date <= today).toSorted().at(-1)
  const days = last ? daysBetween(last, today) : null
  if (days !== null && days < WEIGH_IN_DAYS) return null
  return {
    id: 'pesee',
    title: 'Il me manque une pesée',
    text: `${days === null ? 'Tu n’as pas encore noté de pesée' : `Ta dernière pesée date de ${days} jours`}. Sans pesée récente, je règle tes repères de repas à l’aveugle. Une fois par semaine, le même jour au réveil : dix secondes, et tes calories suivent ta vraie évolution.`,
  }
}

function energyAdvice({ energy }: AdvisorContext): Advice | null {
  if (!energy || energy.status === 'apprentissage' || energy.status === 'bon-rythme') return null
  return {
    id: 'energie',
    title: energy.status === 'repas-d-abord' ? 'Ton poids et tes repas' : 'J’ai ajusté tes calories',
    text: energy.note,
  }
}

/** Conseils du moment, du plus important au moins important. */
export function advise(context: AdvisorContext): Advice[] {
  // Fatigue et rythme passent avant tout : ils décident si la personne continue à venir.
  const muted = mutedAdvice(context.decisions ?? [], context.today)
  // Quelqu'un de fatigué n'a besoin ni d'une série, ni d'une séance de plus ; et un seul allègement à la fois.
  const tired = fatigue({ ...context, next: undefined }) !== null
  const clashes = (id: AdviceId) => tired && (id === 'retard' || id === 'rythme-plus' || (id === 'trop-dur' && !muted.has('fatigue')))
  return [fatigue, rhythm, energyAdvice, duration, tooHard, avoided, cardio, behind, weighIn]
    .flatMap((rule) => rule(context) ?? [])
    .filter((advice) => !muted.has(advice.id) && !clashes(advice.id))
}
