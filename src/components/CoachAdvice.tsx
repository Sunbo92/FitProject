import { useLiveQuery } from 'dexie-react-hooks'
import { EXERCISE_BY_ID } from '../data/exercises'
import { db } from '../db/db'
import { advise } from '../engines/advisor'
import type { AdaptiveNeeds } from '../engines/energy'
import type { Profile } from '../engines/profile'
import { CoachParrot } from './Crew'
import { Card } from './Screen'

const SHOWN = 2

/** Ce que le coach a remarqué dans l'historique réel : au plus deux conseils, les plus importants d'abord. */
export function CoachAdvice({ profile, needs, today }: { profile: Profile; needs?: AdaptiveNeeds; today: string }) {
  const days = profile.trainingDays.join()
  const advices = useLiveQuery(async () => {
    const [sessions, measures] = await Promise.all([db.sessions.toArray(), db.measures.toArray()])
    return advise({
      today,
      goal: profile.goal,
      trainingDays: profile.trainingDays,
      sessionMinutes: profile.sessionMinutes,
      restAdjust: profile.restAdjust,
      sessions,
      weighIns: measures.filter((m) => m.weightKg !== undefined).map((m) => m.date),
      library: EXERCISE_BY_ID,
      energy: needs,
    })
  }, [today, days, profile.goal, profile.sessionMinutes, profile.restAdjust, needs?.note])
  if (!advices || advices.length === 0) return null
  return (
    <Card title="Ce que j’ai remarqué">
      <CoachParrot />
      {advices.slice(0, SHOWN).map((advice) => (
        <div key={advice.id}>
          <h3>{advice.title}</h3>
          <p>{advice.text}</p>
        </div>
      ))}
    </Card>
  )
}
