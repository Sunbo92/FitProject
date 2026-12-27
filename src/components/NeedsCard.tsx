import { useLiveQuery } from 'dexie-react-hooks'
import { db } from '../db/db'
import { activityFor, dailyNeeds } from '../engines/nutrition'
import type { Profile } from '../engines/profile'
import { Card } from './Screen'

export function NeedsCard({ profile, onQuestionnaire }: { profile: Profile | null; onQuestionnaire: () => void }) {
  // La dernière pesée fait foi, sinon le poids donné au questionnaire.
  const weighed = useLiveQuery(async () => (await db.measures.orderBy('date').reverse().filter((m) => m.weightKg !== undefined).first())?.weightKg ?? null, [])

  if (!profile) {
    return (
      <Card title="Tes besoins">
        <p>Réponds au questionnaire et je calcule tes calories et tes protéines.</p>
        <button type="button" className="primary" onClick={onQuestionnaire}>Remplir le questionnaire</button>
      </Card>
    )
  }
  if (weighed === undefined) return null

  const needs = dailyNeeds({
    sex: profile.sex,
    age: new Date().getFullYear() - profile.birthYear,
    heightCm: profile.heightCm,
    weightKg: weighed ?? profile.weightKg,
    activity: activityFor(profile.trainingDays.length),
    goal: profile.goal,
  })
  return (
    <Card title="Tes besoins par jour">
      <div className="needs">
        <div><strong>{needs.calories}</strong>kcal</div>
        <div><strong>{needs.protein} g</strong>protéines</div>
      </div>
      <p>
        Au repos tu brûles environ {needs.basal} kcal, {needs.maintenance} avec ton activité.
        {profile.goal === 'perte' && ' On vise 15 % de moins pour perdre du gras, avec des protéines hautes pour garder le muscle.'}
        {profile.goal === 'forme' && ' On reste à ce niveau pour te remettre en forme.'}
        {profile.goal === 'muscle' && ' On vise 10 % de plus pour construire du muscle.'}
      </p>
      <p>Ce sont des estimations, pas un avis médical.</p>
    </Card>
  )
}
