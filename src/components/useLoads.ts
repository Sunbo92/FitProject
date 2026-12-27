import { useLiveQuery } from 'dexie-react-hooks'
import { db, type Session } from '../db/db'
import { latestWeight } from '../db/tracking'
import { finishedSessions } from '../db/workout'
import type { Load } from '../engines/loads'

export interface LoadsData {
  loads: Load[]
  sessions: Session[]
  bodyWeightKg?: number
}

/** Charges de départ, séances terminées et poids actuel ; `undefined` pendant la lecture. */
export function useLoads(): LoadsData | undefined {
  return useLiveQuery(async () => ({
    loads: await db.loads.toArray(),
    sessions: await finishedSessions(db),
    bodyWeightKg: await latestWeight(db),
  }))
}
