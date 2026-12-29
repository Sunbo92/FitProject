import { useLiveQuery } from 'dexie-react-hooks'
import { db, type PlannedSession } from '../db/db'
import { loadRecovery } from '../db/recovery'
import type { RecoveryHistory } from '../engines/recovery'
import { toIsoDate } from '../engines/dates'

/** Historique lu par `sessionLoad` et `weekRecovery` ; `undefined` pendant la lecture. */
export function useRecovery(): RecoveryHistory<PlannedSession> | undefined {
  const today = toIsoDate(new Date())
  return useLiveQuery(() => loadRecovery(db, today), [today])
}
