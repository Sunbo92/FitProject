import type { SessionTemplate } from '../engines/program'
import { sessionLoad } from '../engines/recovery'
import { startWorkout, type Form, type Workout } from '../engines/workout'
import type { AppDatabase, Session } from './db'
import { tuneAtBlockEnd } from './decisions'
import { postponeSession, PROFILE_ID } from './program'
import { loadRecovery } from './recovery'

/** Séance commencée et pas encore terminée. */
export async function activeSession(db: AppDatabase): Promise<Session | null> {
  const last = await db.sessions.orderBy('id').last()
  return last && last.endedAt === undefined ? last : null
}

export function finishedSessions(db: AppDatabase): Promise<Session[]> {
  return db.sessions.filter((session) => session.endedAt !== undefined).toArray()
}

/** Ouvre une séance, ou rend celle déjà en cours. */
export async function startSession(
  db: AppDatabase,
  template: SessionTemplate,
  today: string,
  now: number,
  express = false,
  form?: Form,
): Promise<number> {
  return db.transaction('rw', [db.sessions, db.plannedSessions, db.profile, db.programs, db.decisions], async () => {
    const active = await activeSession(db)
    if (active) return active.id
    // La plus ancienne séance du programme en cours avec ce contenu (manquée comprise) sera cochée à la fin.
    const history = await loadRecovery(db, today)
    const planned = history.planned.find((s) => s.status === 'planned' && s.templateKey === template.key)
    const { boss, deload } = sessionLoad(planned, history, { express, form })
    const workout = startWorkout(template, today, now, express, deload)
    if (form) workout.form = form
    const adjust = (await db.profile.get(PROFILE_ID))?.restAdjust
    if (adjust) workout.exercises = workout.exercises.map((entry) => ({ ...entry, restSeconds: entry.restSeconds + adjust }))
    return db.sessions.add({ ...workout, ...(boss && { boss }), ...(planned && { plannedSessionId: planned.id }) })
  })
}

export async function updateSession(db: AppDatabase, id: number, change: (workout: Workout) => Workout): Promise<void> {
  await db.transaction('rw', db.sessions, async () => {
    const session = await db.sessions.get(id)
    if (session) await db.sessions.put({ ...change(session), id })
  })
}

/** Termine la séance et coche la séance prévue, à la date du jour où elle a été faite. */
export async function finishSession(
  db: AppDatabase,
  id: number,
  now: number,
  answers: Pick<Workout, 'feeling' | 'calories'>,
): Promise<void> {
  await db.transaction('rw', [db.sessions, db.plannedSessions, db.profile, db.programs, db.decisions], async () => {
    const session = await db.sessions.get(id)
    if (!session) return
    const next: Session = { ...session, ...answers, endedAt: now }
    delete next.rest
    await db.sessions.put(next)
    // Le boss ferme le bloc : le dosage par muscle est réévalué pour le suivant.
    if (session.boss && session.endedAt === undefined) await tuneAtBlockEnd(db, session.date, now)
    if (session.plannedSessionId !== undefined) {
      await db.plannedSessions.update(session.plannedSessionId, { status: 'done', date: session.date })
      // Séance rattrapée le jour d'une autre : celle-ci passe au jour choisi suivant.
      const done = await db.plannedSessions.get(session.plannedSessionId)
      const clash = await db.plannedSessions
        .where('date').equals(session.date)
        .filter((s) => s.status === 'planned' && s.programId === done?.programId)
        .first()
      if (clash) await postponeSession(db, clash.id, session.date)
    }
  })
}

export function discardSession(db: AppDatabase, id: number): Promise<void> {
  return db.sessions.delete(id)
}
