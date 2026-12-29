import type { RecoveryHistory } from '../engines/recovery'
import type { AppDatabase, PlannedSession } from './db'

/** Ce qu'il faut pour savoir si une séance est allégée : le programme en cours, les séances lancées, les conseils acceptés. */
export async function loadRecovery(db: AppDatabase, today: string): Promise<RecoveryHistory<PlannedSession>> {
  const programId = (await db.programs.orderBy('id').last())?.id
  const planned = (await db.plannedSessions.orderBy('date').toArray()).filter((s) => s.programId === programId)
  return { today, planned, sessions: await db.sessions.toArray(), decisions: await db.decisions.toArray() }
}
