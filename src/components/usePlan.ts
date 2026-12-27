import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { loadPlan, type CurrentPlan } from '../db/program'
import { toIsoDate } from '../engines/dates'

/** `undefined` pendant la lecture, `null` si le questionnaire n'est pas rempli. */
export function usePlan(): CurrentPlan | null | undefined {
  const today = toIsoDate(new Date())
  return useLiveQuery(() => loadPlan(db, today), [today])
}
