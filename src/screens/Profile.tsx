import { Card, Screen } from '../components/Screen'
import { StorageStatus } from '../components/StorageStatus'
import { usePlan } from '../components/usePlan'
import { WakeLockTest } from '../components/WakeLockTest'
import { WEEKDAYS } from '../engines/dates'
import { GOALS } from '../engines/profile'
import type { ScreenProps } from './types'

export function Profile({ onQuestionnaire }: ScreenProps) {
  const plan = usePlan()
  return (
    <Screen title="Profil">
      <Card title="Mes réponses">
        {plan ? (
          <p>
            {GOALS[plan.profile.goal]} · {plan.profile.trainingDays.map((day) => WEEKDAYS[day].toLowerCase()).join(', ')} ·{' '}
            {plan.profile.sessionMinutes} min par séance
          </p>
        ) : (
          <p>Objectif, jours de séance, matériel : tout ce qui sert à créer ton programme.</p>
        )}
        <button type="button" className="secondary" onClick={onQuestionnaire}>
          {plan ? 'Modifier mes réponses' : 'Remplir le questionnaire'}
        </button>
      </Card>
      <Card title="Écran allumé">
        <WakeLockTest />
      </Card>
      <Card title="Données">
        <StorageStatus />
      </Card>
    </Screen>
  )
}
