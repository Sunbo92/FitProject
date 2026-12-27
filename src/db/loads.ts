import { isKnown, type Load } from '../engines/loads'
import { weekStart } from '../engines/tracking'
import type { AppDatabase } from './db'
import { postponeSession } from './program'
import { finishedSessions } from './workout'

/** Complète ce que l'on sait d'un exercice. */
export async function saveLoad(db: AppDatabase, id: string, values: Partial<Omit<Load, 'id'>>): Promise<void> {
  await db.transaction('rw', db.loads, async () => {
    await db.loads.put({ ...(await db.loads.get(id)), ...values, id })
  })
}

/** Fixe la charge de départ : la progression repart de là. */
export function setStartingLoad(db: AppDatabase, id: string, found: Pick<Load, 'weightKg' | 'maxKg'>, date: string, at: number): Promise<void> {
  return saveLoad(db, id, { ...found, date, at, trials: undefined, guessKg: undefined })
}

/** Garde des estimations faites à la maison ; elles restent à vérifier à la salle. */
export async function saveGuesses(db: AppDatabase, guesses: { id: string; guessKg: number }[]): Promise<void> {
  await db.transaction('rw', db.loads, async () => {
    for (const { id, guessKg } of guesses) await saveLoad(db, id, { guessKg, trials: undefined })
  })
}

/**
 * Fin d'une séance de calibrage : elle est cochée à la date du jour, ce qui n'a pas été trouvé passe
 * à la suivante, et l'XP du calibrage est donnée une seule fois.
 */
export async function finishCalibration(db: AppDatabase, today: string, sessionId?: number): Promise<void> {
  await db.transaction('rw', [db.quests, db.plannedSessions, db.sessions, db.profile, db.loads], async () => {
    if ((await db.quests.where('type').equals('calibrage').count()) === 0) {
      await db.quests.add({ type: 'calibrage', target: 1, period: weekStart(today), status: 'done' })
    }
    const session = sessionId === undefined ? undefined : await db.plannedSessions.get(sessionId)
    if (!session?.calibration || session.status !== 'planned') return
    await db.plannedSessions.update(session.id, { status: 'done', date: today })

    const { exerciseIds, part } = session.calibration
    const planned = (await db.plannedSessions.where('status').equals('planned').toArray()).filter((s) => s.programId === session.programId)
    const following = planned.find((s) => s.calibration && s.calibration.part > part)
    if (following?.calibration) {
      const [loads, sessions] = [await db.loads.toArray(), await finishedSessions(db)]
      const missing = exerciseIds.filter((id) => !isKnown(id, loads, sessions))
      const calibration = { ...following.calibration, exerciseIds: [...new Set([...missing, ...following.calibration.exerciseIds])] }
      await db.plannedSessions.update(following.id, { calibration })
    }
    // Calibrage rattrapé le jour d'une autre séance : celle-ci passe au jour choisi suivant.
    const clash = planned.find((s) => s.date === today)
    if (clash) await postponeSession(db, clash.id, today)
  })
}
