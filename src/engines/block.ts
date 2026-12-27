import type { Exercise } from './exercises'
import { sessionReports } from './game'
import { BLOCK_WEEKS } from './program'
import { exercisePoints, unitOf, type BodyMeasures, type Unit } from './tracking'
import type { Workout } from './workout'

// Bilan de fin de bloc : ce qui sépare deux séances boss. Rien n'est stocké.

export interface Change { from: number; to: number }

export interface BlockReport {
  /** 1 pour le premier boss vaincu ou manqué, 2 pour le suivant… */
  number: number
  to: string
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
    sessions: block.length,
    ...(previous && { previousSessions: previous.length, previousRecords: recordsOf(previous) }),
    records: recordsOf(block),
    loads,
    steady,
    weightKg: measureChange(measures, 'weightKg', after, to),
    waistCm: measureChange(measures, 'waistCm', after, to),
  }
}

/** Ce que l'app fait ensuite. N'annonce que des réglages réellement appliqués. */
export function nextBlockSettings({ report, programOver, weeklyGoal, freeWeights }: {
  report: BlockReport
  /** Le boss fermait la dernière semaine du programme. */
  programOver: boolean
  weeklyGoal: number
  /** Assez de séances pour que le prochain programme propose les poids libres. */
  freeWeights: boolean
}): string[] {
  const lines = programOver
    ? [
        'Ton programme est terminé. Crée la suite dans l’onglet Programme.',
        freeWeights
          ? 'Tu as assez de séances derrière toi : le nouveau programme ajoute des exercices aux poids libres.'
          : 'Le nouveau programme reste sur des mouvements guidés, le temps d’engranger encore quelques séances.',
      ]
    : [`Même programme pour ${BLOCK_WEEKS} semaines de plus : tu repars de tes charges actuelles.`]
  lines.push('Les charges continuent de monter quand tu atteins le haut de la fourchette.')
  if (!programOver) lines.push(`La ${BLOCK_WEEKS}e semaine sera allégée et se termine par un nouveau boss.`)
  if (report.sessions < weeklyGoal * BLOCK_WEEKS * 0.75) {
    lines.push('Priorité du bloc : venir. Les jours chargés, la version express de 20 minutes compte.')
  }
  lines.push('Tes repères dans Repas suivent ta dernière pesée.')
  return lines
}
