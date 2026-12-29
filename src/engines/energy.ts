import { addDays, daysBetween } from './dates'
import { basalMetabolism, GOAL_ADJUSTMENT, PROTEIN_PER_KG, type Needs } from './nutrition'
import type { Goal, Sex } from './profile'
import { weekStart } from './tracking'

// Besoins ajustés à la personne : activité réelle (séances faites, pas notés) et évolution du poids.
// Rien n'est stocké : mêmes pesées, mêmes repères.

export interface Dated { date: string; value: number }

export interface EnergyContext {
  today: string
  sex: Sex
  age: number
  heightCm: number
  weightKg: number
  goal: Goal
  /** Séances prévues par semaine : sert tant que l'historique est trop court. */
  plannedSessions: number
  /** Dates des séances terminées. */
  sessionDates: string[]
  weights: Dated[]
  steps: Dated[]
  /** Lundis des semaines où les repas notés dépassaient nettement le repère. */
  overeatingWeeks?: string[]
  /** Date du dernier changement d'objectif : les pesées d'avant visaient autre chose. */
  goalSince?: string
}

export type EnergyStatus = 'apprentissage' | 'bon-rythme' | 'baisse' | 'hausse' | 'repas-d-abord'

export interface AdaptiveNeeds extends Needs {
  /** Kcal ajoutées ou retirées d'après l'évolution du poids. */
  offset: number
  activityFactor: number
  sessionsPerWeek: number
  stepsPerDay?: number
  /** Kg par semaine sur les 4 dernières semaines ; absent sans assez de pesées. */
  trendKgPerWeek?: number
  status: EnergyStatus
  /** Ce que le coach a décidé, et pourquoi. */
  note: string
}

const SEDENTARY = 1.2
const PER_SESSION = 0.03
const MAX_SESSIONS = 5
/** Pas inconnus : on suppose une journée moyennement active. */
const UNKNOWN_STEPS_BONUS = 0.1
const STEP_BONUS: [number, number][] = [[10_000, 0.18], [7000, 0.13], [4000, 0.08], [0, 0.03]]
const HISTORY_DAYS = 28
const MIN_HISTORY_DAYS = 21
const STEP_DAYS = 14
const MIN_STEP_ENTRIES = 5
const TREND_DAYS = 28
const MIN_TREND_SPAN = 14
const MIN_WEIGH_INS = 3
/** Premier ajustement possible 3 semaines après la première pesée, puis tous les 15 jours. */
const FIRST_CHECK_DAYS = 21
const CHECK_EVERY_DAYS = 14
const STEP_KCAL = 100
/** Une perte trop rapide se corrige plus franchement, pour protéger le muscle. */
const TOO_FAST_KCAL = 150
const MAX_OFFSET = 300
/** Part du poids du corps par semaine : [au plus vite, au plus lent]. */
const RATE_BAND: Record<Goal, [number, number]> = {
  perte: [-0.01, -0.0025],
  forme: [-0.0025, 0.0025],
  muscle: [0.0005, 0.005],
}
/** Au-delà de cet indice de masse corporelle, les protéines se calculent sur un poids de référence. */
const PROTEIN_BMI = 27

const round = (value: number, step: number) => Math.round(value / step) * step
const sorted = (points: Dated[]) => points.toSorted((a, b) => a.date.localeCompare(b.date))
const formatKg = (value: number) => String(Math.round(Math.abs(value) * 10) / 10).replace('.', ',')

/** Séances par semaine réellement faites sur 4 semaines ; le rythme prévu tant qu'on manque de recul. */
export function realSessionsPerWeek(sessionDates: string[], today: string, planned: number): number {
  const first = sessionDates.toSorted()[0]
  if (!first || daysBetween(first, today) < MIN_HISTORY_DAYS) return planned
  const since = addDays(today, -HISTORY_DAYS)
  const done = sessionDates.filter((date) => date > since && date <= today).length
  // Entre 3 et 4 semaines d'historique, on divise par le temps réellement écoulé.
  return Math.round((done / (Math.min(HISTORY_DAYS, daysBetween(first, today) + 1) / 7)) * 10) / 10
}

/** Moyenne des pas notés sur 2 semaines ; absente avec moins de 5 jours notés. */
export function averageSteps(steps: Dated[], today: string): number | undefined {
  const since = addDays(today, -STEP_DAYS)
  const recent = steps.filter(({ date }) => date > since && date <= today)
  if (recent.length < MIN_STEP_ENTRIES) return undefined
  return round(recent.reduce((total, { value }) => total + value, 0) / recent.length, 100)
}

export function activityFactor(sessionsPerWeek: number, stepsPerDay?: number): number {
  const steps = stepsPerDay === undefined ? UNKNOWN_STEPS_BONUS : STEP_BONUS.find(([floor]) => stepsPerDay >= floor)![1]
  return Math.round((SEDENTARY + steps + PER_SESSION * Math.min(MAX_SESSIONS, sessionsPerWeek)) * 1000) / 1000
}

/** Pente du poids en kg par semaine sur 4 semaines (droite des moindres carrés) ; null sans assez de pesées. */
export function weightTrend(weights: Dated[], today: string): number | null {
  const since = addDays(today, -TREND_DAYS)
  const points = sorted(weights).filter(({ date }) => date >= since && date <= today)
  if (points.length < MIN_WEIGH_INS || daysBetween(points[0].date, points.at(-1)!.date) < MIN_TREND_SPAN) return null
  const xs = points.map(({ date }) => daysBetween(points[0].date, date))
  const meanX = xs.reduce((a, b) => a + b, 0) / xs.length
  const meanY = points.reduce((total, { value }) => total + value, 0) / points.length
  const slope =
    xs.reduce((total, x, i) => total + (x - meanX) * (points[i].value - meanY), 0) / xs.reduce((total, x) => total + (x - meanX) ** 2, 0)
  return Math.round(slope * 7 * 100) / 100
}

type Verdict = 'trop-vite' | 'bon' | 'trop-lent'

function verdictOf(trend: number, weightKg: number, goal: Goal): Verdict {
  const [fastest, slowest] = RATE_BAND[goal]
  const rate = trend / weightKg
  // Pour une perte, « trop vite » = plus bas que la borne ; pour une prise, plus haut.
  if (goal === 'muscle') return rate > slowest ? 'trop-vite' : rate < fastest ? 'trop-lent' : 'bon'
  return rate < fastest ? 'trop-vite' : rate > slowest ? 'trop-lent' : 'bon'
}

interface Check { date: string; trend: number; verdict: Verdict; skipped: boolean; change: number }

type OffsetContext = Pick<EnergyContext, 'weights' | 'goal' | 'today' | 'overeatingWeeks' | 'goalSince'>

/**
 * Rejoue les points d'étape depuis la première pesée : tous les 15 jours, si le poids ne suit pas le rythme
 * visé, le repère bouge de 100 kcal. On ne baisse jamais quand les repas notés dépassaient déjà le repère :
 * le plan n'est alors pas en cause.
 */
function checks({ weights, goal, today, overeatingWeeks = [], goalSince = '' }: OffsetContext): Check[] {
  const points = sorted(weights).filter((p) => p.date >= goalSince)
  if (points.length === 0) return []
  const result: Check[] = []
  let offset = 0
  for (let date = addDays(points[0].date, FIRST_CHECK_DAYS); date <= today; date = addDays(date, CHECK_EVERY_DAYS)) {
    // Pesées de la veille au plus tard : celle du jour ne doit pas changer une décision déjà affichée ce matin.
    const eve = addDays(date, -1)
    const trend = weightTrend(points, eve)
    if (trend === null) continue
    const weightKg = points.findLast((p) => p.date <= eve)!.value
    const verdict = verdictOf(trend, weightKg, goal)
    // Trop vite pour une perte : on remonte. Trop lent : on baisse. L'inverse pour une prise de muscle.
    const eatMore = goal === 'muscle' ? verdict === 'trop-lent' : verdict === 'trop-vite'
    const wanted = verdict === 'bon' ? 0 : eatMore ? (goal === 'muscle' ? STEP_KCAL : TOO_FAST_KCAL) : -STEP_KCAL
    const recentWeeks = [weekStart(addDays(date, -7)), weekStart(addDays(date, -14))]
    const skipped = wanted < 0 && recentWeeks.some((week) => overeatingWeeks.includes(week))
    const next = skipped ? offset : Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, offset + wanted))
    result.push({ date, trend, verdict, skipped, change: next - offset })
    offset = next
  }
  return result
}

/** Kcal ajoutées ou retirées au repère, d'après l'évolution du poids. */
export const calorieOffset = (context: OffsetContext): number =>
  checks(context).reduce((total, { change }) => total + change, 0)

function noteOf(goal: Goal, trend: number | null, last: Check | undefined, offset: number): { status: EnergyStatus; note: string } {
  const total = offset === 0 || offset === last?.change ? '' : ` En tout, ton repère est ${offset < 0 ? 'abaissé' : 'relevé'} de ${Math.abs(offset)} kcal par rapport au calcul de départ.`
  if (trend === null || !last) {
    return {
      status: 'apprentissage',
      note: last
        ? `Il me manque des pesées récentes pour suivre ton évolution : une par semaine suffit, le même jour au réveil.${total}`
        : 'J’apprends encore à te connaître : pèse-toi une fois par semaine, le même jour au réveil, et j’ajusterai tes repères à ta vraie évolution.',
    }
  }
  // Une décision se justifie avec les chiffres du jour où elle a été prise, pas avec ceux de la pesée d'après.
  const shown = last.change !== 0 || last.skipped ? last.trend : trend
  const pace = Math.abs(shown) < 0.05 ? 'ton poids est stable' : `tu ${shown < 0 ? 'perds' : 'prends'} environ ${formatKg(shown)} kg par semaine`
  if (last.skipped) {
    return {
      status: 'repas-d-abord',
      note: `Sur 4 semaines, ${pace}. Tes repas notés dépassent ton repère : je ne le baisse pas, vise d’abord le repère actuel.${total}`,
    }
  }
  if (last.change < 0) {
    return { status: 'baisse', note: `Sur 4 semaines, ${pace} : ${goal === 'perte' ? 'la perte est plus lente que prévu' : 'c’est plus que prévu'}, j’ai retiré ${-last.change} kcal à ton repère.${total}` }
  }
  if (last.change > 0) {
    const why = goal === 'muscle' ? 'c’est trop peu pour construire du muscle' : 'c’est trop rapide pour garder tes muscles et ton énergie'
    return { status: 'hausse', note: `Sur 4 semaines, ${pace} : ${why}, j’ai ajouté ${last.change} kcal à ton repère.${total}` }
  }
  if (last.verdict !== 'bon') {
    return { status: 'bon-rythme', note: `Sur 4 semaines, ${pace}. Ton repère a déjà bougé autant que je me l’autorise : on tient ce cap.${total}` }
  }
  return { status: 'bon-rythme', note: `Sur 4 semaines, ${pace} : c’est le bon rythme, je ne touche à rien.${total}` }
}

/** Besoins du jour, réglés sur l'activité réelle et l'évolution du poids. */
export function adaptiveNeeds(context: EnergyContext): AdaptiveNeeds {
  const { today, goal, weightKg, heightCm } = context
  const sessionsPerWeek = realSessionsPerWeek(context.sessionDates, today, context.plannedSessions)
  const stepsPerDay = averageSteps(context.steps, today)
  const factor = activityFactor(sessionsPerWeek, stepsPerDay)
  const basal = basalMetabolism({ ...context, activity: 'leger' })
  const maintenance = basal * factor
  const history = checks(context)
  const offset = history.reduce((total, { change }) => total + change, 0)
  const trend = weightTrend(context.weights, today)
  // Jamais sous le métabolisme de repos : en dessous, on perd du muscle et de l'énergie.
  const calories = Math.max(basal, maintenance * (1 + GOAL_ADJUSTMENT[goal]) + offset)
  const proteinWeight = Math.min(weightKg, PROTEIN_BMI * (heightCm / 100) ** 2)
  return {
    basal: Math.round(basal),
    maintenance: Math.round(maintenance),
    calories: round(calories, 10),
    protein: round(proteinWeight * PROTEIN_PER_KG[goal], 5),
    offset,
    activityFactor: factor,
    sessionsPerWeek,
    ...(stepsPerDay !== undefined && { stepsPerDay }),
    ...(trend !== null && { trendKgPerWeek: trend }),
    ...noteOf(goal, trend, history.at(-1), offset),
  }
}
