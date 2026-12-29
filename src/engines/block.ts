import {
  avoidedExercises, easedGroups, formatProgress, groupName, groupProgress, HARD_SESSIONS, hardGroups, laggingGroup, mutedAdvice, timeBudget,
  type AdviceId, type AdvisorContext,
} from './advisor'
import { daysBetween } from './dates'
import type { Exercise } from './exercises'
import { sessionReports } from './game'
import { BLOCK_WEEKS, type SessionTemplate, type Tuning } from './program'
import { isTuned, joinChanges, tune } from './volume'
import { exercisePoints, unitOf, type BodyMeasures, type Unit } from './tracking'
import type { Workout } from './workout'

// Bilan de fin de bloc : ce qui sépare deux séances boss. Rien n'est stocké.

export interface Change { from: number; to: number }

export interface BlockReport {
  /** 1 pour le premier boss vaincu ou manqué, 2 pour le suivant… */
  number: number
  to: string
  /** Semaines que le bloc a vraiment prises. */
  weeks: number
  sessions: number
  /** Séances du bloc précédent ; absent au premier. */
  previousSessions?: number
  records: number
  previousRecords?: number
  /** Exercices chargés dont la meilleure charge a progressé. */
  loads: (Change & { exerciseId: string; unit: Unit })[]
  steady: number
  weightKg?: Change
  waistCm?: Change
}

type Measures = ({ date: string } & BodyMeasures)[]

function measureChange(measures: Measures, key: 'weightKg' | 'waistCm', after: string | undefined, to: string): Change | undefined {
  const points = measures.filter((m) => m[key] !== undefined && m.date <= to).toSorted((a, b) => a.date.localeCompare(b.date))
  const end = points.at(-1)
  // Référence : la dernière mesure avant le bloc, sinon la première du bloc.
  const start = (after && points.findLast((m) => m.date <= after)) || points[0]
  return start && end && start !== end ? { from: start[key]!, to: end[key]! } : undefined
}

/** Bilan du bloc fermé par la séance boss commencée à `bossAt` ; null si ce n'est pas une séance boss terminée. */
export function blockReport(sessions: Workout[], measures: Measures, bossAt: number, library: Map<string, Exercise>): BlockReport | null {
  const reports = sessionReports(sessions, library)
  const bosses = reports.filter((r) => r.session.boss).map((r) => r.session.startedAt)
  const number = bosses.indexOf(bossAt) + 1
  if (number === 0) return null
  const between = (after = -Infinity, until = bossAt) => reports.filter(({ session }) => session.startedAt > after && session.startedAt <= until)
  const block = between(bosses[number - 2])
  const previous = number > 1 ? between(bosses[number - 3], bosses[number - 2]) : undefined
  const recordsOf = (list: typeof reports) => list.reduce((total, r) => total + r.records.length, 0)

  const loads: BlockReport['loads'] = []
  let steady = 0
  for (const exercise of library.values()) {
    const unit = unitOf(exercise)
    if (unit !== 'kg' && unit !== 'aide') continue
    const now = exercisePoints(block.map((r) => r.session), exercise)
    if (now.length === 0) continue
    const before = exercisePoints((previous ?? []).map((r) => r.session), exercise)
    const better = unit === 'aide' ? Math.min : Math.max
    const from = before.length > 0 ? better(...before.map((p) => p.value)) : now[0].value
    const to = better(...now.map((p) => p.value))
    if (from !== to && better(from, to) === to) loads.push({ exerciseId: exercise.id, unit, from, to })
    else steady++
  }

  const to = block.at(-1)!.session.date
  const after = previous?.at(-1)?.session.date
  return {
    number,
    to,
    weeks: Math.max(1, Math.round((daysBetween(after ?? block[0].session.date, to) + (after ? 0 : 1)) / 7)),
    sessions: block.length,
    ...(previous && { previousSessions: previous.length, previousRecords: recordsOf(previous) }),
    records: recordsOf(block),
    loads,
    steady,
    weightKg: measureChange(measures, 'weightKg', after, to),
    waistCm: measureChange(measures, 'waistCm', after, to),
  }
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** Séries par exercice d'un programme neuf (2 seulement pour des séances de 30 minutes). */
const USUAL_SETS = 3

export interface BlockTuning {
  /** Conseil auquel ce réglage répond : il se tait ensuite un moment. */
  adviceId: AdviceId
  tuning: Tuning
  /** La raison, avec les chiffres de la personne, puis ce qui change. */
  label: string
}

/**
 * Dosage réévalué en fin de bloc, sur les séances types : une série de moins pour un groupe jugé dur 3 séances de suite,
 * une série de plus pour le groupe en retard si la durée réelle le permet, et un remplacement fait à chaque séance inscrit
 * au programme. Un conseil remis à plus tard ou déjà appliqué récemment n'est pas rejoué.
 */
export function blockTunings(
  context: Pick<AdvisorContext, 'today' | 'sessions' | 'library' | 'sessionMinutes' | 'decisions' | 'equipment' | 'constraints'> & { templates: SessionTemplate[] },
): { templates: SessionTemplate[]; applied: BlockTuning[] } {
  const { sessions, library, sessionMinutes, today, decisions = [] } = context
  const muted = mutedAdvice(decisions, today)
  const budget = timeBudget(sessions, sessionMinutes)
  const applied: BlockTuning[] = []
  let { templates } = context
  const attempt = (adviceId: AdviceId, tuning: Tuning, label: (changes: string) => string) => {
    if (muted.has(adviceId)) return
    const result = tune(templates, tuning, library, budget)
    if (!isTuned(result)) return
    templates = result.templates
    applied.push({ adviceId, tuning, label: label(joinChanges(result.changes)) })
  }

  const hard = hardGroups(sessions, library)
  for (const group of hard) {
    attempt('trop-dur', { type: 'sets', group, delta: -1 }, (changes) =>
      `${capital(groupName(group))} : exercices jugés durs ${HARD_SESSIONS} séances de suite. ${changes}, pour mieux récupérer.`)
  }
  // Une série retirée n'est pas perdue pour toujours : elle revient quand le groupe est bien digéré.
  if (sessionMinutes > 30) {
    for (const group of easedGroups(sessions, library)) {
      const reduced = templates.some((t) => t.exercises.some((e) => e.sets < USUAL_SETS && library.get(e.exerciseId)?.group === group))
      if (!reduced) continue
      attempt('trop-dur', { type: 'sets', group, delta: 1 }, (changes) =>
        `${capital(groupName(group))} : plus rien de dur sur tes ${HARD_SESSIONS} dernières séances. ${changes}.`)
    }
  }
  const lagging = laggingGroup(sessions, library)
  if (lagging && !hard.includes(lagging.worst.group)) {
    const { best, worst } = lagging
    attempt('retard', { type: 'sets', group: worst.group, delta: 1 }, (changes) =>
      `${capital(groupName(worst.group))} en retard : ${formatProgress(worst.progress)} de force, contre ${formatProgress(best.progress)} pour ${groupName(best.group)}. ${changes}.`)
  }
  for (const { from, to, times, kind } of avoidedExercises({ ...context, templates })) {
    // Un exercice seulement passé se change avec l'accord de la personne : le conseil le propose.
    if (kind !== 'replaced') continue
    attempt('remplace', { type: 'swap', from, to }, () =>
      `Tu as remplacé « ${library.get(from)!.name} » par « ${library.get(to)!.name} » ${times} fois de suite : il est maintenant inscrit dans ton programme.`)
  }
  return { templates, applied }
}

/** Ce que l'app fait ensuite : uniquement des réglages réellement appliqués, expliqués avec les chiffres du bloc. */
export function nextBlockSettings({ report, programOver, weeklyGoal, freeWeights, tunings, sessions, library }: {
  report: BlockReport
  /** Le boss fermait la dernière semaine du programme. */
  programOver: boolean
  weeklyGoal: number
  /** Assez de séances pour que le prochain programme propose les poids libres. */
  freeWeights: boolean
  /** Réglages faits à la fin de ce bloc (`BlockTuning.label`). */
  tunings: string[]
  /** Séances terminées jusqu'au boss de ce bloc. */
  sessions: Workout[]
  library: Map<string, Exercise>
}): string[] {
  const lines = programOver
    ? [
        'Ton programme est terminé. Ta suite sur mesure t’attend dans l’onglet Programme : je garde les exercices qui progressent, je change ceux qui stagnent.',
        freeWeights
          ? 'Tu as assez de séances derrière toi : là où un exercice change, les poids libres entrent en jeu.'
          : 'Les nouveaux exercices restent guidés, le temps d’engranger encore quelques séances.',
      ]
    : [`Même programme pour ${BLOCK_WEEKS} semaines de plus : tu repars de tes charges actuelles.`]

  lines.push(...tunings)
  const groups = groupProgress(sessions, library)
  const lagging = laggingGroup(sessions, library)
  if (tunings.length > 0) {
    // Les réglages parlent d'eux-mêmes.
  } else if (groups.length < 2) {
    lines.push('Pas encore assez de recul pour doser tes séries muscle par muscle : il me faut 4 séances sur un même exercice, dans deux groupes.')
  } else if (lagging) {
    const { best, worst } = lagging
    lines.push(`${capital(groupName(worst.group))} en retard (${formatProgress(worst.progress)} de force, contre ${formatProgress(best.progress)} pour ${groupName(best.group)}), mais pas de série en plus cette fois. Revois le geste en vidéo, c’est souvent là que ça se joue.`)
  } else {
    lines.push(`Tes groupes progressent à un rythme proche (de ${formatProgress(groups.at(-1)!.progress)} à ${formatProgress(groups[0].progress)} de force) : je garde le même nombre de séries partout.`)
  }

  // Le boss vient toujours après toutes les séances du bloc : le rythme se lit sur le temps qu'elles ont pris.
  const expected = weeklyGoal * report.weeks
  const count = `${report.sessions} séance${report.sessions > 1 ? 's' : ''} en ${report.weeks} semaine${report.weeks > 1 ? 's' : ''}, pour ${weeklyGoal} par semaine prévues`
  lines.push(
    report.sessions < expected * 0.75
      ? `${count} : la priorité du prochain bloc, c’est de venir. Les jours chargés, la version express de 20 minutes compte.`
      : `${count} : le rythme est tenu, on garde le même.`,
  )
  return lines
}
