import type { Profile } from '../engines/profile'
import { Card } from './Screen'
import { useNeeds } from './useNeeds'

export function NeedsCard({ profile, onQuestionnaire }: { profile: Profile | null; onQuestionnaire: () => void }) {
  const needs = useNeeds(profile)

  if (!profile) {
    return (
      <Card title="Tes besoins">
        <p>Réponds au questionnaire et je calcule tes calories et tes protéines.</p>
        <button type="button" className="primary" onClick={onQuestionnaire}>Remplir le questionnaire</button>
      </Card>
    )
  }
  if (!needs) return null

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
