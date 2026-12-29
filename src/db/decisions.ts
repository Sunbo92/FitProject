import type { Advice, AdviceAction, DecisionChoice } from '../engines/advisor'
import { WEEKDAYS } from '../engines/dates'
import { REST_ADJUSTS, type Profile } from '../engines/profile'
import type { AppDatabase } from './db'
import { PROFILE_ID, saveProfile } from './program'
import { latestWeight } from './tracking'

// Réponses aux conseils du coach : appliquer un réglage, ou le remettre à plus tard.

/** Réglages que l'app sait appliquer ; les autres actions attendent leur développement. */
export type ApplicableAction = Extract<AdviceAction, { type: 'days' | 'minutes' | 'rest' | 'lighter' }>

export const canApply = (action?: AdviceAction): action is ApplicableAction =>
  action !== undefined && action.type !== 'extra-set' && action.type !== 'swap'

/** Changer les jours ou la durée recalcule le programme, comme dans le questionnaire. */
export const rebuildsProgram = (action: ApplicableAction) => action.type === 'days' || action.type === 'minutes'

const listDays = (days: number[]) => days.map((day) => WEEKDAYS[day].toLowerCase()).join(', ')
const restName = (adjust: number) => REST_ADJUSTS.find(([value]) => value === adjust)![1].toLowerCase()

function describe(action: ApplicableAction, profile: Profile): string {
  if (action.type === 'days') return `Jours de séance : ${listDays(profile.trainingDays)} → ${listDays(action.days)}`
  if (action.type === 'lighter') return 'Prochaine séance allégée : une série de moins, charges un cran en dessous'
  if (action.type === 'minutes') return `Durée des séances : ${profile.sessionMinutes} → ${action.minutes} min`
  return `Repos : ${restName(profile.restAdjust ?? 0)} → ${restName(action.adjust)}`
}

const record = (db: AppDatabase, advice: Advice, choice: DecisionChoice, label: string, today: string, at = Date.now()) =>
  db.decisions.add({ date: today, adviceId: advice.id, choice, label, at })

/** Applique le réglage proposé et le note au journal, d'un bloc. Rend la phrase notée. */
export async function applyAdvice(db: AppDatabase, advice: Advice & { action: ApplicableAction }, today: string, now = Date.now()): Promise<string> {
  const tables = [db.profile, db.measures, db.programs, db.plannedSessions, db.sessions, db.loads, db.decisions]
  return db.transaction('rw', tables, async () => {
    const { action } = advice
    const profile = await db.profile.get(PROFILE_ID)
    if (!profile) throw new Error('Profil absent')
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
