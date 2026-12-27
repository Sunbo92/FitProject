import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { activityFor, dailyNeeds, type Needs } from '../engines/nutrition'
import type { Profile } from '../engines/profile'

/** Besoins du jour ; `undefined` pendant la lecture ou sans profil. */
export function useNeeds(profile: Profile | null): Needs | undefined {
  // La dernière pesée fait foi, sinon le poids donné au questionnaire.
  const weighed = useLiveQuery(async () => (await db.measures.orderBy('date').reverse().filter((m) => m.weightKg !== undefined).first())?.weightKg ?? null, [])
  if (!profile || weighed === undefined) return undefined
  return dailyNeeds({
    sex: profile.sex,
    age: new Date().getFullYear() - profile.birthYear,
    heightCm: profile.heightCm,
    weightKg: weighed ?? profile.weightKg,
    activity: activityFor(profile.trainingDays.length),
    goal: profile.goal,
  })
}
