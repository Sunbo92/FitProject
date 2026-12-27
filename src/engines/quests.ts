import type { SessionTemplate } from './program'
import { STEP_GOAL, STEP_QUEST_DAYS } from './steps'

// Quêtes de la semaine : une principale (les séances prévues) et deux secondaires selon la situation.

export type QuestType = 'semaine' | 'mieux' | 'cardio' | 'mensurations' | 'courses' | 'menu' | 'pas' | 'bilan' | 'calibrage'

export interface QuestInfo {
  type: QuestType
  /** Figé à la création : un changement de rythme ne modifie pas les semaines passées. */
  target: number
  /** Lundi de la semaine. */
  period: string
  /**
   * « done » n'est écrit que pour ce qui ne se retrouve pas dans les séances (courses, menu, bilan, calibrage).
   * Le reste se recalcule.
   */
  status: 'active' | 'done'
  /** Exercice visé par la quête « mieux ». */
  exerciseId?: string
  /** Programme d'où vient l'objectif de la quête principale. */
  programId?: number
}

export const QUEST_XP: Record<QuestType, number> = {
  semaine: 150,
  mieux: 40,
  cardio: 40,
  mensurations: 40,
  courses: 40,
  menu: 40,
  pas: 40,
  bilan: 20,
  calibrage: 100,
}

export function questTitle(quest: Pick<QuestInfo, 'type' | 'target' | 'exerciseId'>, nameOf: (exerciseId: string) => string): string {
  switch (quest.type) {
    case 'semaine':
      return quest.target > 1 ? `Faire tes ${quest.target} séances de la semaine` : 'Faire ta séance de la semaine'
    case 'mieux':
      return `Faire mieux que la dernière fois : ${nameOf(quest.exerciseId!)}`
    case 'cardio':
      return `Faire ${quest.target} minutes de cardio`
    case 'mensurations':
      return 'Mesurer ton tour de taille au mètre ruban'
    case 'courses':
      return 'Terminer la liste de courses'
    case 'menu':
      return 'Préparer un menu de la semaine'
    case 'pas':
      return `Faire ${STEP_GOAL.toLocaleString('fr-FR')} pas sur ${quest.target} jours`
    case 'bilan':
      return 'Lire le bilan de la semaine'
    case 'calibrage':
      return 'Trouver tes charges de départ'
  }
}

export interface QuestSituation {
  period: string
  /** Séances prévues cette semaine qui restent à faire, dans l'ordre. */
  remaining: SessionTemplate[]
  /** Charges volontairement plus légères : semaine allégée ou reprise après une absence. */
  lighter: boolean
  /** Exercices déjà pratiqués. */
  trained: ReadonlySet<string>
  menu: 'none' | 'shopping' | 'ready'
  /** Tour de taille non noté depuis 4 semaines. */
  waistDue: boolean
  /** Des pas ont déjà été notés : sans cela la quête ne veut rien dire. */
  stepsTracked: boolean
}

const WEEK_MS = 7 * 86_400_000

/** Deux quêtes secondaires, toujours les mêmes pour une situation et une semaine données. */
export function secondaryQuests({ period, remaining, lighter, trained, menu, waistDue, stepsTracked }: QuestSituation): QuestInfo[] {
  const week = Math.floor(Date.parse(period) / WEEK_MS)
  const base = { target: 1, period, status: 'active' } as const
  const known = [...new Set(remaining.flatMap((t) => t.exercises.map((e) => e.exerciseId)))].filter((id) => trained.has(id))
  const cardio = remaining.reduce((total, t) => total + (t.cardio?.minutes ?? 0), 0)

  // Quand les charges baissent exprès, on ne demande pas de faire mieux.
  const first: QuestInfo[] = known.length > 0 && !lighter ? [{ ...base, type: 'mieux', exerciseId: known[week % known.length] }] : []
  const others: QuestInfo[] = [
    ...(menu === 'none' ? [{ ...base, type: 'menu' as const }] : []),
    ...(menu === 'shopping' ? [{ ...base, type: 'courses' as const }] : []),
    ...(waistDue ? [{ ...base, type: 'mensurations' as const }] : []),
    ...(stepsTracked ? [{ ...base, type: 'pas' as const, target: STEP_QUEST_DAYS }] : []),
    ...(cardio > 0 ? [{ ...base, type: 'cardio' as const, target: cardio }] : []),
  ]
  const turn = others.length > 0 ? week % others.length : 0
  return [...first, ...others.slice(turn), ...others.slice(0, turn)].slice(0, 2)
}
