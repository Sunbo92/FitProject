import { EXERCISE_BY_ID } from '../data/exercises'
import { timeBudget, type Advice, type AdviceAction, type DecisionChoice } from '../engines/advisor'
import { blockTunings } from '../engines/block'
import { WEEKDAYS } from '../engines/dates'
import { REST_ADJUSTS, type Profile } from '../engines/profile'
import type { Tuning } from '../engines/program'
import { isTuned, joinChanges, tune } from '../engines/volume'
import type { AppDatabase } from './db'
import { PROFILE_ID, saveProfile } from './program'
import { latestWeight } from './tracking'

// Réponses aux conseils du coach : appliquer un réglage, ou le remettre à plus tard.

/** Tous les réglages proposés s'appliquent d'un geste. */
export type ApplicableAction = AdviceAction

export const canApply = (action?: AdviceAction): action is ApplicableAction => action !== undefined

type VolumeAction = Extract<AdviceAction, { type: 'extra-set' | 'fewer-sets' | 'swap' }>
const isVolume = (action: AdviceAction): action is VolumeAction => action.type === 'extra-set' || action.type === 'fewer-sets' || action.type === 'swap'
const toTuning = (action: VolumeAction): Tuning =>
  action.type === 'swap' ? action : { type: 'sets', group: action.group, delta: action.type === 'extra-set' ? 1 : -1 }

/** Changer les jours ou la durée recalcule le programme, comme dans le questionnaire. */
export const rebuildsProgram = (action: ApplicableAction) => action.type === 'days' || action.type === 'minutes'

const listDays = (days: number[]) => days.map((day) => WEEKDAYS[day].toLowerCase()).join(', ')
const restName = (adjust: number) => REST_ADJUSTS.find(([value]) => value === adjust)![1].toLowerCase()

function describe(action: Exclude<ApplicableAction, VolumeAction>, profile: Profile): string {
  if (action.type === 'days') return `Jours de séance : ${listDays(profile.trainingDays)} → ${listDays(action.days)}`
  if (action.type === 'lighter') return 'Prochaine séance allégée : une série de moins, charges un cran en dessous'
  if (action.type === 'minutes') return `Durée des séances : ${profile.sessionMinutes} → ${action.minutes} min`
  return `Repos : ${restName(profile.restAdjust ?? 0)} → ${restName(action.adjust)}`
}

const record = (db: AppDatabase, advice: Pick<Advice, 'id'>, choice: DecisionChoice, label: string, today: string, at = Date.now()) =>
  db.decisions.add({ date: today, adviceId: advice.id, choice, label, at })

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** Retouche les séances types du programme en cours, sans le recalculer : le calendrier et les charges restent. */
async function tuneProgram(db: AppDatabase, tuning: Tuning, profile: Profile): Promise<string> {
  const program = await db.programs.orderBy('id').last()
  if (!program) throw new Error('Programme absent')
  const result = tune(program.templates, tuning, EXERCISE_BY_ID, timeBudget(await db.sessions.toArray(), profile.sessionMinutes))
  if (!isTuned(result)) throw new Error('Réglage impossible')
  await db.programs.update(program.id, { templates: result.templates, tuning: [...(program.tuning ?? []), tuning] })
  return capital(joinChanges(result.changes))
}

/**
 * Fin de bloc : le coach réévalue le dosage par muscle sur le programme en cours et note chaque réglage au journal,
 * à l'heure de fin de la séance boss, pour que le bilan du bloc l'annonce. À appeler dans la transaction qui termine la séance.
 */
export async function tuneAtBlockEnd(db: AppDatabase, today: string, now: number): Promise<void> {
  const profile = await db.profile.get(PROFILE_ID)
  const program = await db.programs.orderBy('id').last()
  if (!profile || !program) return
  const { templates, applied } = blockTunings({
    today,
    sessions: await db.sessions.toArray(),
    library: EXERCISE_BY_ID,
    sessionMinutes: profile.sessionMinutes,
    decisions: await db.decisions.toArray(),
    equipment: profile.equipment,
    constraints: profile.constraints,
    templates: program.templates,
  })
  if (applied.length === 0) return
  await db.programs.update(program.id, { templates, tuning: [...(program.tuning ?? []), ...applied.map((a) => a.tuning)] })
  await db.decisions.bulkAdd(applied.map(({ adviceId, label }) => ({ date: today, adviceId, choice: 'applied' as const, label, at: now, auto: true })))
}

/** Applique le réglage proposé et le note au journal, d'un bloc. Rend la phrase notée. */
export async function applyAdvice(db: AppDatabase, advice: Advice & { action: ApplicableAction }, today: string, now = Date.now()): Promise<string> {
  const tables = [db.profile, db.measures, db.programs, db.plannedSessions, db.sessions, db.loads, db.decisions]
  return db.transaction('rw', tables, async () => {
    const { action } = advice
    const profile = await db.profile.get(PROFILE_ID)
    if (!profile) throw new Error('Profil absent')
    if (isVolume(action)) {
      const label = await tuneProgram(db, toTuning(action), profile)
      await record(db, advice, 'applied', label, today, now)
      return label
    }
    const label = describe(action, profile)
    if (action.type === 'lighter') {
      // Rien à régler : la prochaine séance lancée lira cette réponse (`lighterPending`).
    } else if (action.type === 'rest') {
      await db.profile.update(PROFILE_ID, { restAdjust: action.adjust })
    } else {
      const change = action.type === 'days' ? { trainingDays: action.days } : { sessionMinutes: action.minutes }
      const weightKg = (await latestWeight(db)) ?? profile.weightKg
      await saveProfile(db, { ...profile, weightKg, ...change }, today)
    }
    await record(db, advice, 'applied', label, today, now)
    return label
  })
}

export async function postponeAdvice(db: AppDatabase, advice: Advice, today: string): Promise<void> {
  await record(db, advice, 'later', advice.title, today)
}
