import { addDays, daysBetween } from './dates'
import type { Exercise, MuscleGroup } from './exercises'
import type { Load } from './loads'
import { mealPoints, shoppingPoints, type MealDay } from './mealDay'
import { increment, prescribe } from './progression'
import { STEP_GOAL } from './steps'
import { QUEST_XP, type QuestInfo } from './quests'
import { weekStart, type BodyMeasures } from './tracking'
import { isAssisted, usesWeight, victory, type SetLog, type Victory, type Workout } from './workout'

// Règles du jeu. Tout se recalcule depuis les séances, les mesures et les quêtes :
// une sauvegarde restaurée retrouve le même niveau, une séance supprimée retire son XP.

export const XP = { set: 5, session: 100, express: 60, record: 50, weighIn: 20 } as const

const LEVELS_PER_RANK = 5
export const RANKS = ['Mousse', 'Matelot', 'Second', 'Capitaine', 'Légende des mers'] as const
/** Une absence plus longue compte comme un retour. */
const COMEBACK_DAYS = 14

export interface GameData {
  /** Séances terminées. */
  sessions: Workout[]
  quests: QuestInfo[]
  measures: ({ date: string } & BodyMeasures)[]
  menus: { weekStart: string; bought: Record<string, number> }[]
  mealDays: MealDay[]
  today: string
  /** Séances par semaine, pour une semaine sans quête principale enregistrée. */
  weeklyGoal: number
  library: Map<string, Exercise>
  /** Charges de départ et crans des machines. */
  loads?: Load[]
  /** Jours des séances de calibrage faites : elles comptent dans la semaine, sans XP de séance. */
  calibrations?: string[]
}

/** Passer du niveau n au suivant. */
export const levelCost = (level: number) => 200 + 50 * level

export interface Level { level: number; rank: (typeof RANKS)[number]; current: number; needed: number }

export const rankOf = (level: number) => RANKS[Math.min(RANKS.length - 1, Math.floor((level - 1) / LEVELS_PER_RANK))]

export function levelFor(xp: number): Level {
  let level = 1
  let current = xp
  while (current >= levelCost(level)) current -= levelCost(level++)
  return { level, rank: rankOf(level), current, needed: levelCost(level) }
}

export interface SessionReport {
  session: Workout
  sets: number
  volumeKg: number
  /** Exercices avec un record personnel. */
  records: string[]
  /** Records qui rapportent de l'XP : obtenus sans dépasser la consigne. */
  rewarded: string[]
  /** Exercices faits mieux que la dernière fois, sans dépasser la consigne. */
  better: string[]
  comeback: boolean
  xp: number
}

/** La charge respecte-t-elle la consigne du jour, au cran de machine près ? */
function withinTarget(exercise: Exercise, set: SetLog, workout: Workout, previous: Workout[], loads?: Load[]): boolean {
  if (!usesWeight(exercise)) return true
  const entry = workout.exercises.find((e) => e.exerciseId === exercise.id)!
  const target = prescribe(exercise, entry, { sessions: previous, date: workout.date, deload: workout.deload, loads })
  if (target.weightKg === undefined || target.kind === 'calibration') return true
  const margin = increment(exercise, target.weightKg, loads?.find((load) => load.id === exercise.id)?.step)
  return isAssisted(exercise.id) ? set.weightKg! >= target.weightKg - margin : set.weightKg! <= target.weightKg + margin
}

export function sessionReports(sessions: Workout[], library: Map<string, Exercise>, loads?: Load[]): SessionReport[] {
  const ordered = sessions.filter((s) => s.endedAt !== undefined).toSorted((a, b) => a.startedAt - b.startedAt)
  // Même règle que `performances` : les semaines allégées ne servent que s'il n'y a rien d'autre.
  const normal = new Map<string, SetLog[][]>()
  const light = new Map<string, SetLog[][]>()

  return ordered.map((session, position) => {
    const report: SessionReport = { session, sets: 0, volumeKg: 0, records: [], rewarded: [], better: [], comeback: false, xp: 0 }
    const before = ordered[position - 1]
    report.comeback = before !== undefined && daysBetween(before.date, session.date) > COMEBACK_DAYS

    for (const id of new Set(session.exercises.map((e) => e.exerciseId))) {
      const sets = session.exercises.filter((e) => e.exerciseId === id).flatMap((e) => e.done)
      if (sets.length === 0) continue
      const assisted = isAssisted(id)
      const history = normal.get(id) ?? light.get(id) ?? []
      const wins: { set: SetLog; win: Victory }[] = sets.flatMap((set, i) => {
        const win = victory(sets, i, history, assisted)
        return win ? [{ set, win }] : []
      })
      const exercise = library.get(id)
      const allowed = exercise ? wins.filter(({ set }) => withinTarget(exercise, set, session, ordered.slice(0, position), loads)) : []
      if (wins.some(({ win }) => win === 'record')) report.records.push(id)
      if (allowed.some(({ win }) => win === 'record')) report.rewarded.push(id)
      if (allowed.length > 0) report.better.push(id)
      report.sets += sets.length
      if (!assisted) report.volumeKg += sets.reduce((total, s) => total + (s.weightKg ?? 0) * s.reps, 0)
      const store = session.deload ? light : normal
      store.set(id, [...(store.get(id) ?? []), sets])
    }
    report.volumeKg = Math.round(report.volumeKg)
    report.xp = report.sets * XP.set + (session.express ? XP.express : XP.session) + report.rewarded.length * XP.record
    return report
  })
}

/** Un boss est vaincu dès qu'un record tombe. */
export const bossBeaten = (report: SessionReport) => Boolean(report.session.boss) && report.records.length > 0

export interface Week { start: string; done: number; target: number; success: boolean; joker: boolean }

/** De la première semaine avec une séance à celle en cours. */
export function gameWeeks(reports: SessionReport[], quests: QuestInfo[], weeklyGoal: number, today: string, calibrations: string[] = []): Week[] {
  const starts = [...reports.map((r) => r.session.date), ...calibrations].map(weekStart)
  if (starts.length === 0) return []
  const targets = new Map(quests.filter((q) => q.type === 'semaine').map((q) => [q.period, q.target]))
  const weeks: Week[] = []
  const jokers = new Set<string>()
  for (let start = starts.toSorted()[0]; start <= today; start = addDays(start, 7)) {
    const done = starts.filter((s) => s === start).length
    const target = Math.max(1, targets.get(start) ?? weeklyGoal)
    const success = done >= target
    const month = start.slice(0, 7)
    // Un joker par mois, seulement s'il protège une série et une fois la semaine finie.
    const running = weeks.length > 0 && (weeks.at(-1)!.success || weeks.at(-1)!.joker)
    const joker = !success && running && addDays(start, 7) <= today && !jokers.has(month)
    if (joker) jokers.add(month)
    weeks.push({ start, done, target, success, joker })
  }
  return weeks
}

export interface Streak { current: number; best: number }

/** Semaines réussies d'affilée ; la semaine en cours ne casse jamais la série. */
export function streakOf(weeks: Week[], today: string): Streak {
  let current = 0
  let best = 0
  for (const week of weeks) {
    if (week.success) current++
    else if (!week.joker && week.start !== weekStart(today)) current = 0
    best = Math.max(best, current)
  }
  return { current, best }
}

export interface QuestState { quest: QuestInfo; value: number; done: boolean }

export function questState(quest: QuestInfo, reports: SessionReport[], measures: GameData['measures'], calibrations: string[] = []): QuestState {
  const inWeek = (date: string) => weekStart(date) === quest.period
  const week = reports.filter((r) => inWeek(r.session.date))
  let value = 0
  if (quest.status === 'done') value = quest.target
  else if (quest.type === 'semaine') value = week.length + calibrations.filter(inWeek).length
  else if (quest.type === 'mieux') value = week.some((r) => r.better.includes(quest.exerciseId!)) ? 1 : 0
  else if (quest.type === 'cardio') value = week.reduce((total, r) => total + cardioMinutes(r.session), 0)
  else if (quest.type === 'mensurations') value = measures.some((m) => inWeek(m.date) && m.waistCm !== undefined) ? 1 : 0
  else if (quest.type === 'pas') value = measures.filter((m) => inWeek(m.date) && (m.steps ?? 0) >= STEP_GOAL).length
  return { quest, value, done: value >= quest.target }
}

const cardioMinutes = ({ cardio }: Workout) => (cardio?.done ? cardio.minutes : 0)

/** Estimation du maximum sur une répétition (formule d'Epley). */
const effort = ({ weightKg = 0, reps }: SetLog) => weightKg * (1 + reps / 30)

/**
 * Score de force : 100 aux débuts, 110 pour 10 % de mieux. Moyenne des groupes musculaires,
 * chacun représenté par l'exercice qui a le plus progressé depuis sa première séance.
 */
export function strengthScore(reports: SessionReport[], library: Map<string, Exercise>): number | null {
  const progress = new Map<string, { first: number; best: number }>()
  for (const { session } of reports) {
    for (const entry of session.exercises) {
      const exercise = library.get(entry.exerciseId)
      if (!exercise || !usesWeight(exercise) || isAssisted(exercise.id)) continue
      const top = Math.max(0, ...entry.done.map(effort))
      if (top === 0) continue
      const known = progress.get(exercise.id)
      if (known) known.best = Math.max(known.best, top)
      else progress.set(exercise.id, { first: top, best: top })
    }
  }
  const groups = new Map<MuscleGroup, number>()
  for (const [id, { first, best }] of progress) {
    const { group } = library.get(id)!
    groups.set(group, Math.max(groups.get(group) ?? 1, best / first))
  }
  if (groups.size === 0) return null
  return Math.round((100 * [...groups.values()].reduce((sum, ratio) => sum + ratio, 0)) / groups.size)
}

export interface Gauge { level: number; value: number; max: number }

/** Jauge à paliers réguliers. */
const gauge = (points: number, step: number): Gauge => ({ level: 1 + Math.floor(points / step), value: points % step, max: step })

const STEPS = { force: 10, endurance: 60, regularite: 2, nutrition: 30, muscle: 30 } as const

export type AttributeId = 'force' | 'endurance' | 'regularite' | 'nutrition'
export const ATTRIBUTES: Record<AttributeId, { label: string; unit: string; source: string }> = {
  force: { label: 'Force', unit: 'points', source: 'progrès sur tes charges depuis ta première séance' },
  endurance: { label: 'Endurance', unit: 'minutes', source: 'cardio fait en séance' },
  regularite: { label: 'Régularité', unit: 'semaines', source: 'toutes les séances prévues faites' },
  nutrition: { label: 'Nutrition', unit: 'points', source: 'habitudes cochées, déjeuners et dîners notés, articles achetés' },
}

interface Facts {
  reports: SessionReport[]
  streak: Streak
  level: number
  /** Poids perdu au mieux depuis la première pesée. */
  lostKg: number
}

const sessionsDone = (count: number) => ({ reports }: Facts) => reports.length >= count

export const ACHIEVEMENTS: { id: string; title: string; description: string; test: (facts: Facts) => boolean }[] = [
  { id: 'premiere-seance', title: 'Premier pas', description: 'Terminer ta première séance', test: sessionsDone(1) },
  { id: 'dix-seances', title: 'Habitude naissante', description: 'Terminer 10 séances', test: sessionsDone(10) },
  { id: 'vingt-cinq-seances', title: 'Pilier de la salle', description: 'Terminer 25 séances', test: sessionsDone(25) },
  { id: 'cinquante-seances', title: 'Inarrêtable', description: 'Terminer 50 séances', test: sessionsDone(50) },
  { id: 'premier-record', title: 'Plus fort qu’hier', description: 'Battre un record personnel', test: ({ reports }) => reports.some((r) => r.records.length > 0) },
  { id: 'une-tonne', title: 'Une tonne', description: 'Soulever 1 000 kg en une séance', test: ({ reports }) => reports.some((r) => r.volumeKg >= 1000) },
  { id: 'cinq-tonnes', title: 'Poids lourd', description: 'Soulever 5 000 kg en une séance', test: ({ reports }) => reports.some((r) => r.volumeKg >= 5000) },
  { id: 'premier-mois', title: 'Un mois complet', description: 'Tenir 4 semaines réussies d’affilée', test: ({ streak }) => streak.best >= 4 },
  { id: 'deux-mois', title: 'Force tranquille', description: 'Tenir 8 semaines réussies d’affilée', test: ({ streak }) => streak.best >= 8 },
  { id: 'premier-kilo', title: 'Premier kilo', description: 'Peser 1 kg de moins qu’à ta première pesée', test: ({ lostKg }) => lostKg >= 1 },
  { id: 'premier-boss', title: 'Boss vaincu', description: 'Battre un record pendant une séance boss', test: ({ reports }) => reports.some(bossBeaten) },
  { id: 'express', title: 'Venir quand même', description: 'Faire une séance express un jour sans envie', test: ({ reports }) => reports.some((r) => r.session.express) },
  { id: 'retour', title: 'Le retour', description: 'Reprendre après plus de 2 semaines d’arrêt', test: ({ reports }) => reports.some((r) => r.comeback) },
  { id: 'niveau-dix', title: 'Niveau 10', description: 'Atteindre le niveau 10', test: ({ level }) => level >= 10 },
]

export interface XpGain { date: string; amount: number }

export interface Game extends Level {
  xp: number
  gains: XpGain[]
  reports: SessionReport[]
  weeks: Week[]
  streak: Streak
  /** Quêtes de la semaine en cours, la principale d'abord. */
  quests: QuestState[]
  strength: number | null
  attributes: Record<AttributeId, Gauge>
  muscles: Partial<Record<MuscleGroup, Gauge>>
  /** Succès obtenus. */
  achievements: string[]
}

export function computeGame({ sessions, quests, measures, menus, mealDays, today, weeklyGoal, library, loads, calibrations }: GameData): Game {
  const reports = sessionReports(sessions, library, loads)
  const weeks = gameWeeks(reports, quests, weeklyGoal, today, calibrations)
  const streak = streakOf(weeks, today)
  const states = quests.filter((q) => q.type !== 'semaine').map((q) => questState(q, reports, measures))
  const weighed = measures.filter((m) => m.weightKg !== undefined).toSorted((a, b) => a.date.localeCompare(b.date))

  const gains: XpGain[] = [
    ...reports.map((r) => ({ date: r.session.date, amount: r.xp })),
    ...weeks.filter((w) => w.success).map((w) => ({ date: w.start, amount: QUEST_XP.semaine })),
    ...states.filter((s) => s.done).map(({ quest }) => ({ date: quest.period, amount: QUEST_XP[quest.type] })),
    ...[...new Set(weighed.map((m) => weekStart(m.date)))].map((date) => ({ date, amount: XP.weighIn })),
  ]
  const xp = gains.reduce((total, g) => total + g.amount, 0)
  const level = levelFor(xp)

  const muscleSets = new Map<MuscleGroup, number>()
  for (const entry of reports.flatMap((r) => r.session.exercises)) {
    const group = library.get(entry.exerciseId)?.group
    if (group && entry.done.length > 0) muscleSets.set(group, (muscleSets.get(group) ?? 0) + entry.done.length)
  }
  const strength = strengthScore(reports, library)
  const lostKg = weighed.length > 0 ? weighed[0].weightKg! - Math.min(...weighed.map((m) => m.weightKg!)) : 0
  const facts: Facts = { reports, streak, level: level.level, lostKg }

  return {
    ...level,
    xp,
    gains,
    reports,
    weeks,
    streak,
    quests: quests
      .filter((q) => q.period === weekStart(today) && q.type !== 'bilan')
      .toSorted((a, b) => Number(b.type === 'semaine') - Number(a.type === 'semaine'))
      .map((q) => questState(q, reports, measures, calibrations)),
    strength,
    attributes: {
      force: gauge((strength ?? 100) - 100, STEPS.force),
      endurance: gauge(reports.reduce((total, r) => total + cardioMinutes(r.session), 0), STEPS.endurance),
      regularite: gauge(weeks.filter((w) => w.success).length, STEPS.regularite),
      nutrition: gauge(shoppingPoints(menus) + mealPoints(mealDays), STEPS.nutrition),
    },
    muscles: Object.fromEntries([...muscleSets].map(([group, sets]) => [group, gauge(sets, STEPS.muscle)])),
    achievements: ACHIEVEMENTS.filter((a) => a.test(facts)).map((a) => a.id),
  }
}
