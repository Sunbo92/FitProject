import type { BodyMeasures } from '../engines/tracking'
import type { AppDatabase } from './db'

/** Enregistre les mesures du jour ; une seconde saisie complète ou corrige la première. */
export async function saveMeasure(db: AppDatabase, date: string, values: BodyMeasures): Promise<void> {
  await db.transaction('rw', db.measures, async () => {
    const existing = await db.measures.where('date').equals(date).first()
    if (existing) await db.measures.update(existing.id, values)
    else await db.measures.add({ date, ...values })
  })
}

/** Supprime une séance enregistrée ; la séance prévue qu'elle cochait redevient à faire. */
export async function deleteSession(db: AppDatabase, id: number): Promise<void> {
  await db.transaction('rw', [db.sessions, db.plannedSessions], async () => {
    const session = await db.sessions.get(id)
    if (session?.plannedSessionId !== undefined) {
      await db.plannedSessions.update(session.plannedSessionId, { status: 'planned' })
    }
    await db.sessions.delete(id)
  })
}
