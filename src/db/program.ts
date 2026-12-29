import { EXERCISE_BY_ID } from '../data/exercises'
import { addDays, weekday } from '../engines/dates'
import { sameTraining, type Profile } from '../engines/profile'
import { isKnown, loadedExercises, needsCalibration } from '../engines/loads'
import { planNextProgram, type NextProgramPlan } from '../engines/nextProgram'
import { CALIBRATION_KEY, calibrationParts, generateCalendar, generateProgram, isFullBody, isGuidedPhase, needsSpotter, type Program as GeneratedProgram } from '../engines/program'
import { shiftDates } from '../engines/schedule'
import { retune } from '../engines/volume'
import type { AppDatabase, PlannedSession, Program } from './db'
import { weekStart } from '../engines/tracking'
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
  await db.transaction('rw', TABLES(db), async () => {
    const previous = await db.profile.get(PROFILE_ID)
    const knownWeight = await latestWeight(db)
    // Le questionnaire ne connaît pas tout le profil (réglages, anciennes réponses) : le reste est gardé.
    await db.profile.put({
      ...previous,
      ...profile,
      id: PROFILE_ID,
      ...(previous && previous.goal !== profile.goal && { goalSince: today }),
    })
    if (knownWeight !== profile.weightKg) {
      const measure = await db.measures.where('date').equals(today).first()
      if (measure) await db.measures.update(measure.id, { weightKg: profile.weightKg })
      else await db.measures.add({ date: today, weightKg: profile.weightKg })
    }
    // Premier programme : il est créé. Ensuite, de nouvelles réponses adaptent le programme en cours, sans repartir de la semaine 1.
    if (!previous || (await db.programs.count()) === 0) await createProgram(db, profile, today, startDate ?? today)
    else if (startDate || !sameTraining(previous, profile)) await adapt(db, previous, { ...previous, ...profile }, today, startDate)
  })
}

const TABLES = (db: AppDatabase) => [db.quests, db.profile, db.measures, db.programs, db.plannedSessions, db.sessions, db.loads, db.decisions]

/** Retire les séances à venir pas encore faites et rend la date où le nouveau programme peut commencer. */
async function clearUpcoming(db: AppDatabase, today: string, startDate: string): Promise<string> {
  const fromToday = await db.plannedSessions.where('date').aboveOrEqual(today).toArray()
  await db.plannedSessions.bulkDelete(fromToday.filter((s) => s.status !== 'done').map((s) => s.id))
  // Séance déjà faite ou en cours aujourd'hui : on n'en reprogramme pas une autre.
  const doneToday =
    fromToday.some((s) => s.status === 'done' && s.date === today) || (await db.sessions.where('date').equals(today).count()) > 0
  const earliest = doneToday ? addDays(today, 1) : today
  return startDate > earliest ? startDate : earliest
}

const sessionsDone = (db: AppDatabase) => db.sessions.filter((s) => s.endedAt !== undefined).count()

/**
 * Séances types recalculées pour de nouvelles réponses, en partant de celles d'avant : chaque exercice garde sa place
 * tant qu'il reste faisable. Le dosage par muscle est gardé tel quel, ou rejoué si la durée des séances change.
 */
function rebuild(profile: Profile, previous: Program | undefined, start: string, guided: boolean, minutesBefore = previous?.minutes): GeneratedProgram {
  if (!previous) return generateProgram(profile, EXERCISE_BY_ID, start, guided)
  const tuning = previous.tuning ?? []
  const keepSets = minutesBefore === undefined || minutesBefore === profile.sessionMinutes
  const generated = generateProgram(profile, EXERCISE_BY_ID, start, guided, { templates: previous.templates, keepSets })
  if (tuning.length === 0) return generated
  if (keepSets) return { ...generated, tuning }
  const sets = retune(generated.templates, tuning.filter((t) => t.type === 'sets'), EXERCISE_BY_ID, profile.sessionMinutes)
  return { ...generated, templates: sets.templates, tuning: [...tuning.filter((t) => t.type === 'swap'), ...sets.tuning] }
}

/** Remplace les séances à venir par un nouveau programme ; les séances faites ou passées restent. */
export async function createProgram(db: AppDatabase, profile: Profile, today: string, startDate: string, minutesBefore?: number): Promise<void> {
  await db.transaction('rw', TABLES(db), async () => {
    const start = await clearUpcoming(db, today, startDate)
    const previous = await db.programs.orderBy('id').last()
    const program = { ...rebuild(profile, previous, start, isGuidedPhase(await sessionsDone(db)), minutesBefore), minutes: profile.sessionMinutes }
    const programId = await db.programs.add(program)
    await db.plannedSessions.bulkAdd(
      generateCalendar(program, profile.trainingDays).map((entry) => ({ ...entry, programId })),
    )
    await addCalibration(db, today)
  })
}

/** Le programme d'après, tel qu'il serait créé aujourd'hui ; null sans programme précédent. */
export async function planNext(db: AppDatabase, today: string, keepDays = false, startDate = today): Promise<NextProgramPlan | null> {
  const profile = await db.profile.get(PROFILE_ID)
  const previous = await db.programs.orderBy('id').last()
  if (!profile || !previous) return null
  return planNextProgram({
    settings: profile,
    library: EXERCISE_BY_ID,
    today,
    startDate,
    guided: isGuidedPhase(await sessionsDone(db)),
    templates: previous.templates,
    sessions: await db.sessions.toArray(),
    decisions: await db.decisions.toArray(),
    avoided: (previous.tuning ?? []).flatMap((t) => (t.type === 'swap' ? t.from : [])),
    keepDays,
  })
}

/**
 * Lance le programme suivant, bâti sur l'historique (`planNextProgram`), et l'écrit au journal des décisions.
 * Pas de séance de calibrage : la charge d'un nouvel exercice se trouve à sa première série.
 */
export async function createNextProgram(db: AppDatabase, today: string, keepDays = false, now = Date.now()): Promise<void> {
  await db.transaction('rw', TABLES(db), async () => {
    const previous = await db.programs.orderBy('id').last()
    const profile = await db.profile.get(PROFILE_ID)
    if (!profile || !previous) return
    const start = await clearUpcoming(db, today, today)
    const plan = (await planNext(db, today, keepDays, start))!
    if (plan.days?.applied) await db.profile.update(PROFILE_ID, { trainingDays: plan.trainingDays })
    const program = { ...plan.program, tuning: previous.tuning, minutes: profile.sessionMinutes, calibrated: true }
    if (!program.tuning) delete program.tuning
    const programId = await db.programs.add(program)
    await db.plannedSessions.bulkAdd(generateCalendar(program, plan.trainingDays).map((entry) => ({ ...entry, programId })))
    await db.decisions.add({ date: today, adviceId: 'programme', choice: 'applied', label: plan.label, at: now })
  })
}

/** Change les jours ou la durée des séances (conseil du coach) : le programme en cours s'adapte, voir `adapt`. */
export async function adaptProgram(db: AppDatabase, change: Partial<Pick<Profile, 'trainingDays' | 'sessionMinutes'>>, today: string): Promise<void> {
  await db.transaction('rw', TABLES(db), async () => {
    const before = await db.profile.get(PROFILE_ID)
    if (!before) return
    const profile = { ...before, ...change }
    await db.profile.put(profile)
    await adapt(db, before, profile, today)
  })
}

const sorted = (list: readonly string[] | readonly number[]) => [...list].sort().join()

/**
 * Adapte le programme en cours à de nouvelles réponses, sans jamais repartir de la semaine 1 : la semaine en cours continue.
 * Les séances types sont refaites en partant de celles d'avant (objectif, matériel, zone sensible, durée raccourcie,
 * passage entre corps entier et haut/bas) et les séances restantes sont replacées sur les jours choisis, à partir de `from`.
 * Sans séance restante, rien ne bouge : la suite sur mesure lira ces réponses.
 */
async function adapt(db: AppDatabase, before: Profile, profile: Profile, today: string, startDate?: string): Promise<void> {
  await db.transaction('rw', TABLES(db), async () => {
    const stored = await db.programs.orderBy('id').last()
    const all = stored ? (await db.plannedSessions.toArray()).filter((s) => s.programId === stored.id) : []
    const pending = all.filter((s) => s.status === 'planned').sort(byDate)
    if (!stored || pending.length === 0) return
    let program = stored

    const content =
      before.goal !== profile.goal || sorted(before.equipment) !== sorted(profile.equipment) || sorted(before.constraints) !== sorted(profile.constraints)
    const reorganised = isFullBody(before.trainingDays) !== isFullBody(profile.trainingDays)
    if (content || reorganised || profile.sessionMinutes < before.sessionMinutes) {
      const { templates, tuning } = rebuild(profile, program, program.startDate, program.guided, before.sessionMinutes)
      program = { ...program, templates, minutes: profile.sessionMinutes, ...(tuning && { tuning }) }
      await db.programs.put(program)
    } else if (profile.sessionMinutes !== before.sessionMinutes) {
      // Durée allongée parce que les séances débordent : le contenu reste, sinon il déborderait encore.
      await db.programs.update(program.id, { minutes: profile.sessionMinutes })
    }
    if (reorganised || startDate || profile.trainingDays.join() !== before.trainingDays.join()) await relay(db, program, profile, today, startDate)
    // Séances types refaites avant la fin du calibrage : il se refait sur leurs exercices et leur durée.
    if (program !== stored && pending.some((s) => s.calibration)) {
      await skipCalibration(db)
      await db.programs.update(program.id, { calibrated: false })
      await addCalibration(db, today)
    }
  })
}

/** Replace les séances restantes du programme sur les jours choisis, à partir de `startDate` ou de la prochaine séance. */
async function relay(db: AppDatabase, program: Program, profile: Profile, today: string, startDate?: string): Promise<void> {
  await db.transaction('rw', TABLES(db), async () => {
    const all = (await db.plannedSessions.toArray()).filter((s) => s.programId === program.id)
    const pending = all.filter((s) => s.status === 'planned').sort(byDate)
    // Séances restantes : la semaine en cours est complétée au nouveau rythme, les suivantes le prennent en entier.
    const perWeek = profile.trainingDays.length
    const normal = pending.filter((s) => !s.calibration)
    const [{ week }] = pending
    const doneThisWeek = all.filter((s) => s.status === 'done' && s.week === week && !s.calibration).length
    const weeks = [
      ...Array<number>(Math.max(1, perWeek - doneThisWeek)).fill(week),
      ...Array.from({ length: (program.weeks - week) * perWeek }, (_, i) => week + 1 + Math.floor(i / perWeek)),
    ]
    const keys = program.templates.map((t) => t.key)
    const first = Math.max(0, keys.indexOf(normal[0]?.templateKey ?? keys[all.filter((s) => !s.calibration).length % keys.length]))
    const calibrations = pending.filter((s) => s.calibration)
    const busyToday = all.some((s) => s.status === 'done' && s.date === today) || (await db.sessions.where('date').equals(today).count()) > 0
    const earliest = busyToday ? addDays(today, 1) : today
    let from = startDate && startDate > earliest ? startDate : !startDate && pending[0].date > earliest ? pending[0].date : earliest
    // La première séance quitte elle aussi un jour qui n'est plus choisi.
    while (!profile.trainingDays.includes(weekday(from))) from = addDays(from, 1)
    const dates = shiftDates(Array<string>(calibrations.length + weeks.length).fill(from), profile.trainingDays, from)

    for (const [i, session] of calibrations.entries()) await db.plannedSessions.update(session.id, { date: dates[i], week })
    for (const [i, programWeek] of weeks.entries()) {
      const entry = { date: dates[calibrations.length + i], week: programWeek, templateKey: keys[(first + i) % keys.length] }
      // Les lignes existantes sont réutilisées : une séance en cours garde sa séance prévue.
      if (normal[i]) await db.plannedSessions.update(normal[i].id, entry)
      else await db.plannedSessions.add({ ...entry, programId: program.id, status: 'planned' })
    }
    await db.plannedSessions.bulkDelete(normal.slice(weeks.length).map((s) => s.id))

    // L'objectif de la semaine suit le nouveau rythme, sauf s'il est déjà atteint.
    const period = weekStart(today)
    const goal = await db.quests.where('period').equals(period).filter((q) => q.type === 'semaine').first()
    if (!goal) return
    const now = (await db.plannedSessions.where('date').between(period, addDays(period, 6), true, true).toArray()).filter((s) => s.programId === program.id)
    const done = now.filter((s) => s.status === 'done').length
    if (done < goal.target) await db.quests.update(goal.id, { target: Math.max(1, done, Math.min(perWeek, now.length)) })
  })
}

const byDate = (a: PlannedSession, b: PlannedSession) => a.date.localeCompare(b.date) || a.id - b.id

/**
 * Place les séances de calibrage avant les séances restantes du programme, qui se décalent d'autant :
 * aucune n'est perdue. Une seule fois par programme, y compris pour un programme déjà en place.
 */
export async function addCalibration(db: AppDatabase, today: string): Promise<void> {
  await db.transaction('rw', TABLES(db), async () => {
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
