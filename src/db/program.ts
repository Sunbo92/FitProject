import { EXERCISE_BY_ID } from '../data/exercises'
import { addDays } from '../engines/dates'
import { sameTraining, type Profile } from '../engines/profile'
import { generateCalendar, generateProgram, isGuidedPhase, needsSpotter } from '../engines/program'
import type { AppDatabase, PlannedSession, Program } from './db'

export const PROFILE_ID = 1

export interface CurrentPlan {
  profile: Profile
  program: Program
  /** Séances prévues à partir d'aujourd'hui, dans l'ordre. */
  upcoming: PlannedSession[]
}

/** Null tant que le questionnaire n'est pas rempli. */
export async function loadPlan(db: AppDatabase, today: string): Promise<CurrentPlan | null> {
  const profile = await db.profile.get(PROFILE_ID)
  const program = await db.programs.orderBy('id').last()
  if (!profile || !program) return null
  const upcoming = await db.plannedSessions.where('date').aboveOrEqual(today).sortBy('date')
  return { profile, program, upcoming: upcoming.filter((session) => session.status === 'planned') }
}

/**
 * Enregistre les réponses. Le programme n'est recalculé que si l'entraînement change
 * ou si une nouvelle date de début est choisie.
 */
export async function saveProfile(db: AppDatabase, profile: Profile, today: string, startDate?: string): Promise<void> {
  await db.transaction('rw', [db.profile, db.measures, db.programs, db.plannedSessions, db.sessions], async () => {
    const previous = await db.profile.get(PROFILE_ID)
    await db.profile.put({ ...profile, id: PROFILE_ID })
    if (previous?.weightKg !== profile.weightKg) {
      const measure = await db.measures.where('date').equals(today).first()
      if (measure) await db.measures.update(measure.id, { weightKg: profile.weightKg })
      else await db.measures.add({ date: today, weightKg: profile.weightKg })
    }
    if (startDate || !previous || !sameTraining(previous, profile)) {
      await createProgram(db, profile, today, startDate ?? today)
    }
  })
}

/** Remplace les séances à venir par un nouveau programme ; les séances faites ou passées restent. */
export async function createProgram(db: AppDatabase, profile: Profile, today: string, startDate: string): Promise<void> {
  await db.transaction('rw', [db.programs, db.plannedSessions, db.sessions], async () => {
    const fromToday = await db.plannedSessions.where('date').aboveOrEqual(today).toArray()
    await db.plannedSessions.bulkDelete(fromToday.filter((s) => s.status !== 'done').map((s) => s.id))
    // Séance déjà faite aujourd'hui : on ne la reprogramme pas.
    const doneToday = fromToday.some((s) => s.status === 'done' && s.date === today)
    const earliest = doneToday ? addDays(today, 1) : today
    const start = startDate > earliest ? startDate : earliest

    const program = generateProgram(profile, EXERCISE_BY_ID, start, isGuidedPhase(await db.sessions.filter((s) => s.endedAt !== undefined).count()))
    const programId = await db.programs.add(program)
    await db.plannedSessions.bulkAdd(
      generateCalendar(program, profile.trainingDays).map((entry) => ({ ...entry, programId })),
    )
  })
}

/**
 * Remplace le contenu des séances types qui demandaient un pareur. Le calendrier, les réponses
 * et les séances faites ne bougent pas : les séances prévues désignent leur séance type par sa clé.
 */
export async function removeSpotterExercises(db: AppDatabase): Promise<void> {
  await db.transaction('rw', [db.profile, db.programs], async () => {
    const profile = await db.profile.get(PROFILE_ID)
    const program = await db.programs.orderBy('id').last()
    if (!profile || !program || !needsSpotter(program, EXERCISE_BY_ID)) return
    const { templates } = generateProgram(profile, EXERCISE_BY_ID, program.startDate, program.guided)
    await db.programs.update(program.id, { templates })
  })
}
