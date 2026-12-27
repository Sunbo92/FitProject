import { isBossSession, isDeloadWeek, type SessionTemplate } from '../engines/program'
import { startWorkout, type Workout } from '../engines/workout'
import type { AppDatabase, Session } from './db'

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
): Promise<number> {
  return db.transaction('rw', [db.sessions, db.plannedSessions], async () => {
    const active = await activeSession(db)
    if (active) return active.id
    // La séance prévue la plus proche avec ce contenu sera cochée à la fin.
    const upcoming = (await db.plannedSessions.where('date').aboveOrEqual(today).sortBy('date')).filter((s) => s.status === 'planned')
    const planned = upcoming.find((s) => s.templateKey === template.key)
    const boss = !express && planned !== undefined && isBossSession(planned, upcoming)
    const workout = startWorkout(template, today, now, express, planned !== undefined && isDeloadWeek(planned.week) && !boss)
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
  await db.transaction('rw', [db.sessions, db.plannedSessions], async () => {
    const session = await db.sessions.get(id)
    if (!session) return
    const next: Session = { ...session, ...answers, endedAt: now }
    delete next.rest
    await db.sessions.put(next)
    if (session.plannedSessionId !== undefined) {
      await db.plannedSessions.update(session.plannedSessionId, { status: 'done', date: session.date })
    }
  })
}

export function discardSession(db: AppDatabase, id: number): Promise<void> {
  return db.sessions.delete(id)
}
