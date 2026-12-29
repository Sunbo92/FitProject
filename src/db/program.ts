import { EXERCISE_BY_ID } from '../data/exercises'
import { addDays } from '../engines/dates'
import { sameTraining, type Profile } from '../engines/profile'
import { isKnown, loadedExercises, needsCalibration } from '../engines/loads'
import { CALIBRATION_KEY, calibrationParts, generateCalendar, generateProgram, isGuidedPhase, needsSpotter } from '../engines/program'
import { shiftDates } from '../engines/schedule'
import { retune } from '../engines/volume'
import type { AppDatabase, PlannedSession, Program } from './db'
import { latestWeight } from './tracking'

export const PROFILE_ID = 1

export interface CurrentPlan {
  /** Réponses du questionnaire, avec le poids de la dernière pesée. */
  profile: Profile
  program: Program
  /** Séances prévues à partir d'aujourd'hui, dans l'ordre. */
  upcoming: PlannedSession[]
  /** Séances du programme dont la date est passée sans avoir été faites. */
  missed: PlannedSession[]
  /** Toutes les séances enregistrées, tous programmes confondus, par date. */
  all: PlannedSession[]
}

/** Null tant que le questionnaire n'est pas rempli. */
export async function loadPlan(db: AppDatabase, today: string): Promise<CurrentPlan | null> {
  const profile = await db.profile.get(PROFILE_ID)
  const program = await db.programs.orderBy('id').last()
  if (!profile || !program) return null
  const all = await db.plannedSessions.orderBy('date').toArray()
  const pending = all.filter((session) => session.status === 'planned' && session.programId === program.id)
  return {
    profile: { ...profile, weightKg: (await latestWeight(db)) ?? profile.weightKg },
    program,
    upcoming: pending.filter((session) => session.date >= today),
    missed: pending.filter((session) => session.date < today),
    all,
  }
}

/** Dates d'avant un report, pour pouvoir l'annuler. */
export type PreviousDates = Pick<PlannedSession, 'id' | 'date'>[]

/**
 * Reporte une séance prévue (et, si elle en chevauche d'autres, les suivantes).
 * Une séance manquée reprend au prochain jour choisi, toutes les manquées avec elle ;
 * une séance du jour ou à venir passe au jour choisi suivant.
 */
export async function postponeSession(db: AppDatabase, id: number, today: string): Promise<PreviousDates> {
  return db.transaction('rw', [db.profile, db.plannedSessions, db.sessions], async () => {
    const profile = await db.profile.get(PROFILE_ID)
    const target = await db.plannedSessions.get(id)
    if (!profile || target?.status !== 'planned') return []
    const pending = (await db.plannedSessions.where('status').equals('planned').toArray())
      .filter((s) => s.programId === target.programId)
      .sort(byDate)
    const missed = target.date < today
    const rest = missed ? pending : pending.slice(pending.findIndex((s) => s.id === id))
    const doneToday = await db.sessions.where('date').equals(today).filter((s) => s.endedAt !== undefined).count()
    const from = !missed ? addDays(target.date, 1) : doneToday ? addDays(today, 1) : today
    const dates = shiftDates(rest.map((s) => s.date), profile.trainingDays, from)
    const moved = rest.map((session, i) => ({ session, date: dates[i] })).filter(({ session, date }) => session.date !== date)
    for (const { session, date } of moved) await db.plannedSessions.update(session.id, { date })
    return moved.map(({ session }) => ({ id: session.id, date: session.date }))
  })
}

export async function restoreDates(db: AppDatabase, previous: PreviousDates): Promise<void> {
  await db.transaction('rw', db.plannedSessions, async () => {
    for (const { id, date } of previous) await db.plannedSessions.update(id, { date })
  })
}

/**
 * Enregistre les réponses. Le programme n'est recalculé que si l'entraînement change
 * ou si une nouvelle date de début est choisie.
 */
export async function saveProfile(db: AppDatabase, profile: Profile, today: string, startDate?: string): Promise<void> {
  await db.transaction('rw', [db.profile, db.measures, db.programs, db.plannedSessions, db.sessions, db.loads], async () => {
    const previous = await db.profile.get(PROFILE_ID)
    const knownWeight = await latestWeight(db)
    // Le questionnaire ne connaît pas tout le profil (réglages, anciennes réponses) : le reste est gardé.
    await db.profile.put({
      ...previous,
      ...profile,
      id: PROFILE_ID,
    })
    if (knownWeight !== profile.weightKg) {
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
  await db.transaction('rw', [db.profile, db.measures, db.programs, db.plannedSessions, db.sessions, db.loads], async () => {
    const fromToday = await db.plannedSessions.where('date').aboveOrEqual(today).toArray()
    await db.plannedSessions.bulkDelete(fromToday.filter((s) => s.status !== 'done').map((s) => s.id))
    // Séance déjà faite ou en cours aujourd'hui : on n'en reprogramme pas une autre.
    const doneToday =
      fromToday.some((s) => s.status === 'done' && s.date === today) || (await db.sessions.where('date').equals(today).count()) > 0
    const earliest = doneToday ? addDays(today, 1) : today
    const start = startDate > earliest ? startDate : earliest

    const generated = generateProgram(profile, EXERCISE_BY_ID, start, isGuidedPhase(await db.sessions.filter((s) => s.endedAt !== undefined).count()))
    // Séries dosées et exercices remplacés sur le programme d'avant : on les garde quand ils ont encore un sens.
    const previous = await db.programs.orderBy('id').last()
    const program = { ...generated, ...(previous?.tuning && retune(generated.templates, previous.tuning, EXERCISE_BY_ID, profile.sessionMinutes)) }
    const programId = await db.programs.add(program)
    await db.plannedSessions.bulkAdd(
      generateCalendar(program, profile.trainingDays).map((entry) => ({ ...entry, programId })),
    )
    await addCalibration(db, today)
  })
}

const byDate = (a: PlannedSession, b: PlannedSession) => a.date.localeCompare(b.date) || a.id - b.id

/**
 * Place les séances de calibrage avant les séances restantes du programme, qui se décalent d'autant :
 * aucune n'est perdue. Une seule fois par programme, y compris pour un programme déjà en place.
 */
export async function addCalibration(db: AppDatabase, today: string): Promise<void> {
  await db.transaction('rw', [db.profile, db.measures, db.programs, db.plannedSessions, db.sessions, db.loads], async () => {
    const plan = await loadPlan(db, today)
    if (!plan || plan.program.calibrated) return
    const { program, profile } = plan
    const pending = [...plan.missed, ...plan.upcoming]
    if (pending.length === 0) return
    await db.programs.update(program.id, { calibrated: true })

    const loads = await db.loads.toArray()
    const sessions = await db.sessions.filter((s) => s.endedAt !== undefined).toArray()
    if (!needsCalibration(program, EXERCISE_BY_ID, loads, sessions)) return
    const unknown = loadedExercises(program, EXERCISE_BY_ID).filter(({ id }) => !isKnown(id, loads, sessions))
    const parts = calibrationParts(unknown.map(({ id }) => id), profile.sessionMinutes)

    const [{ date, week }] = pending
    const busyToday = (await db.sessions.where('date').equals(today).count()) > 0
    const dates = shiftDates([...parts.map(() => date), ...pending.map((s) => s.date)], profile.trainingDays, busyToday ? addDays(today, 1) : today)
    for (const [i, session] of pending.entries()) await db.plannedSessions.update(session.id, { date: dates[parts.length + i] })
    await db.plannedSessions.bulkAdd(
      parts.map((calibration, i) => ({ programId: program.id, templateKey: CALIBRATION_KEY, week, date: dates[i], status: 'planned' as const, calibration })),
    )
  })
}

/** Retire les séances de calibrage restantes : les séances suivantes reprennent leurs dates. */
export async function skipCalibration(db: AppDatabase): Promise<void> {
  await db.transaction('rw', [db.programs, db.plannedSessions], async () => {
    const program = await db.programs.orderBy('id').last()
    const pending = (await db.plannedSessions.where('status').equals('planned').toArray()).filter((s) => s.programId === program?.id).sort(byDate)
    const kept = pending.filter((s) => !s.calibration)
    await db.plannedSessions.bulkDelete(pending.filter((s) => s.calibration).map((s) => s.id))
    for (const [i, session] of kept.entries()) await db.plannedSessions.update(session.id, { date: pending[i].date })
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
