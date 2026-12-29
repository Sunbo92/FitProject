import type { Decision } from './advisor'
import { daysBetween } from './dates'
import { BLOCK_WEEKS, endsBlock, isBossSession } from './program'
import { ABSENCE_DAYS } from './progression'
import type { Form } from './workout'

// Récupération : une séance est-elle allégée, et pourquoi ? Une seule porte d'entrée (`sessionLoad`, `weekRecovery`),
// qui regarde ce qui s'est vraiment passé : séances du bloc, absences, conseil accepté, forme du jour.
// Fonctions pures : rien n'est stocké.

/** Séance prévue, telle que rangée dans la base : une séance faite porte la date où elle a été faite. */
export interface PlannedLike {
  week: number
  date: string
  status: 'planned' | 'done' | 'moved'
  calibration?: unknown
  /** Séance type : dit de quand date la dernière séance au même contenu. */
  templateKey?: string
}

export interface RecoveryHistory<P extends PlannedLike = PlannedLike> {
  today: string
  /** Toutes les séances prévues du programme en cours, faites ou non. */
  planned: P[]
  /** Séances enregistrées, en cours comprise. */
  sessions?: { startedAt: number; date?: string; templateKey?: string; deload?: boolean }[]
  /** Réponses aux conseils du coach. */
  decisions?: Decision[]
}

/** En dessous de cette part des séances prévues, le bloc n'a pas assez fatigué pour mériter une semaine allégée. */
export const BLOCK_SHARE = 0.75
const WORK_WEEKS = BLOCK_WEEKS - 1

export interface WeekRecovery {
  /** Les séances de la semaine sont allégées (sauf le boss). */
  light: boolean
  /** La semaine allégée prévue est sautée : la raison, avec les chiffres de la personne. */
  skipped?: string
}

/**
 * Semaine allégée ou non. Elle est prévue en fin de bloc, mais elle saute si le bloc a été trop clairsemé
 * pour fatiguer : moins de 75 % du rythme prévu, ou plus de 14 jours sans séance. Le boss reste.
 */
export function weekRecovery(week: number, { planned, today }: Pick<RecoveryHistory, 'planned' | 'today'>): WeekRecovery {
  if (!endsBlock(week)) return { light: false }
  const real = planned.filter((s) => !s.calibration)
  const block = real.filter((s) => s.week > week - BLOCK_WEEKS && s.week < week)
  const done = block.filter((s) => s.status === 'done').map((s) => s.date).sort()
  // Bloc pas encore fini : on ne sait pas, la semaine reste allégée comme prévu.
  if (block.length === 0 || done.length < block.length) return { light: true }

  // Le jour où la semaine commence vraiment : la décision ne change plus une fois la semaine entamée.
  const own = real.filter((s) => s.week === week)
  const started = own.filter((s) => s.status === 'done').map((s) => s.date).sort()[0]
  const next = own.filter((s) => s.status !== 'done').map((s) => s.date).sort()[0]
  const start = started ?? (next === undefined || next < today ? today : next)

  const dates = [...done, start]
  const gap = Math.max(...dates.slice(1).map((date, i) => daysBetween(dates[i], date)))
  if (gap > ABSENCE_DAYS) {
    return { light: false, skipped: `Pas de semaine allégée cette fois : tu as eu ${gap} jours sans séance, tu as déjà récupéré.` }
  }
  const days = daysBetween(done[0], start)
  const expected = Math.round((block.length * days) / (WORK_WEEKS * 7))
  if (done.length < expected * BLOCK_SHARE) {
    return {
      light: false,
      skipped: `Pas de semaine allégée cette fois : ${done.length} séances en ${days} jours, là où le plan en prévoyait ${expected}. Tu as déjà récupéré.`,
    }
  }
  return { light: true }
}

/** Conseil « alléger la prochaine séance » accepté et pas encore servi. Il s'éteint après 14 jours : la reprise allège déjà. */
export function lighterPending({ decisions = [], sessions = [], today }: Omit<RecoveryHistory, 'planned'>): boolean {
  const asked = decisions.filter((d) => d.choice === 'applied' && d.adviceId === 'fatigue').at(-1)
  if (!asked || daysBetween(asked.date, today) > ABSENCE_DAYS) return false
  const { at = 0 } = asked
  return !sessions.some((s) => s.startedAt > at)
}

/**
 * Plus long arrêt (plus de 14 jours) depuis la dernière séance au même contenu ; null sinon. Les charges de cette
 * séance reprennent alors en douceur (`prescribe`) : ce n'est pas le jour de tenter un record.
 */
function comebackGap({ templateKey }: PlannedLike, { sessions = [], today }: RecoveryHistory): number | null {
  if (templateKey === undefined) return null
  const dates = sessions.filter((s) => s.date !== undefined && s.date < today).toSorted((a, b) => a.startedAt - b.startedAt)
  const last = dates.findLastIndex((s) => s.templateKey === templateKey && !s.deload)
  if (last < 0) return null
  const since = [...dates.slice(last).map((s) => s.date!), today]
  const gap = Math.max(...since.slice(1).map((date, i) => daysBetween(since[i], date)))
  return gap > ABSENCE_DAYS ? gap : null
}

export type LightReason = 'week' | 'advice' | 'form'

export interface SessionLoad {
  boss: boolean
  /** Séance allégée : une série de moins, charges un cran en dessous, hors progression. */
  deload: boolean
  reason?: LightReason
  /** Semaine allégée prévue mais sautée, ou boss remis : la raison à afficher. */
  skipped?: string
}

/**
 * Ce que sera la séance prévue `session` si elle est lancée maintenant. La forme du jour (« à plat ») et le conseil
 * accepté allègent n'importe quelle séance, boss compris : on ne tente pas un record fatigué.
 */
export function sessionLoad(
  session: PlannedLike | undefined,
  history: RecoveryHistory,
  { express = false, form }: { express?: boolean; form?: Form } = {},
): SessionLoad {
  const calibration = Boolean(session?.calibration)
  if (!calibration && form === 'plat') return { boss: false, deload: true, reason: 'form' }
  if (!calibration && lighterPending(history)) return { boss: false, deload: true, reason: 'advice' }
  if (!session || calibration) return { boss: false, deload: false }
  const pending = history.planned.filter((s) => s.status === 'planned')
  const boss = !express && isBossSession(session, pending)
  const { light, skipped } = weekRecovery(session.week, history)
  const gap = boss ? comebackGap(session, history) : null
  if (gap !== null) {
    return { boss: false, deload: false, skipped: `Pas de boss aujourd’hui : après ${gap} jours sans séance, tes charges reprennent en douceur. Il t’attend au prochain bloc.` }
  }
  if (boss) return { boss, deload: false, ...(skipped && { skipped }) }
  return light ? { boss, deload: true, reason: 'week' } : { boss, deload: false, ...(skipped && { skipped }) }
}

const LIGHT = 'une série de moins et des charges un cran en dessous'

/** La phrase qui explique une séance allégée. */
export function lightReason(reason: LightReason): string {
  if (reason === 'week') return `Semaine allégée : ${LIGHT}, pour récupérer.`
  if (reason === 'advice') return `Séance allégée, comme convenu après tes deux séances dures : ${LIGHT}.`
  return `Tu te sens à plat : séance allégée, ${LIGHT}. Elle compte quand même, et tes prochaines charges n’en souffrent pas.`
}
