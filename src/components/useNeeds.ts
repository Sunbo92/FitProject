import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { loadMealDays } from '../db/menu'
import { latestWeight } from '../db/tracking'
import { addDays, toIsoDate } from '../engines/dates'
import { adaptiveNeeds, type AdaptiveNeeds } from '../engines/energy'
import { weekNutrition } from '../engines/foodLog'
import { activityFor, dailyNeeds } from '../engines/nutrition'
import type { Profile } from '../engines/profile'
import { weekStart } from '../engines/tracking'

/**
 * Besoins du jour, réglés sur l'activité réelle et l'évolution du poids (`engines/energy`) ;
 * `undefined` pendant la lecture ou sans profil.
 */
export function useNeeds(profile: Profile | null): AdaptiveNeeds | undefined {
  const today = toIsoDate(new Date())
  const key = profile && [profile.sex, profile.birthYear, profile.heightCm, profile.goal, profile.goalSince, profile.trainingDays.length].join()
  return useLiveQuery(async () => {
    if (!profile) return undefined
    const [weightKg, measures, sessions] = await Promise.all([latestWeight(db), db.measures.toArray(), db.sessions.toArray()])
    if (weightKg === undefined) return undefined
    const body = { sex: profile.sex, age: new Date().getFullYear() - profile.birthYear, heightCm: profile.heightCm, weightKg, goal: profile.goal }
    const weights = measures.flatMap((m) => (m.weightKg === undefined ? [] : [{ date: m.date, value: m.weightKg }]))

    // Semaines où les repas notés dépassaient le repère de départ : le coach n'y baisse pas les calories.
    const overeatingWeeks: string[] = []
    const first = weights.map((w) => w.date).sort()[0]
    if (first) {
      const days = await loadMealDays(db, weekStart(first), today)
      for (let start = weekStart(first); start <= today; start = addDays(start, 7)) {
        // Le poids de cette semaine-là : maigrir depuis ne doit pas rejuger le passé.
        const then = weights.filter((w) => w.date <= addDays(start, 6)).toSorted((a, b) => a.date.localeCompare(b.date)).at(-1)
        const base = dailyNeeds({ ...body, weightKg: then?.value ?? weightKg, activity: activityFor(profile.trainingDays.length) })
        if (weekNutrition(days, base, start, today).typical?.caloriesVerdict === 'dessus') overeatingWeeks.push(start)
      }
    }
    return adaptiveNeeds({
      ...body,
      today,
      plannedSessions: profile.trainingDays.length,
      sessionDates: sessions.filter((s) => s.endedAt !== undefined).map((s) => s.date),
      weights,
      steps: measures.flatMap((m) => (m.steps === undefined ? [] : [{ date: m.date, value: m.steps }])),
      overeatingWeeks,
      goalSince: profile.goalSince,
    })
  }, [key, today])
}
