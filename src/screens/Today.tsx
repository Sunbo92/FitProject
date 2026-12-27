import { useState } from 'react'
import { LevelBadge, XpBar } from '../components/game'
import { Card, Screen } from '../components/Screen'
import { SessionDetail } from '../components/SessionDetail'
import { usePlan } from '../components/usePlan'
import type { CurrentPlan } from '../db/program'
import { formatDate, toIsoDate } from '../engines/dates'
import type { SessionTemplate } from '../engines/program'
import type { ScreenProps } from './types'

function NextSession({ plan, onOpen }: { plan: CurrentPlan; onOpen: (template: SessionTemplate) => void }) {
  const [next] = plan.upcoming
  if (!next) {
    return (
      <Card title="Programme terminé">
        <p>Va dans l’onglet Programme pour créer la suite.</p>
      </Card>
    )
  }
  const template = plan.program.templates.find((item) => item.key === next.templateKey)!
  const isToday = next.date === toIsoDate(new Date())
  return (
    <Card title={isToday ? 'Ta séance du jour' : 'Ta prochaine séance'}>
      <p className="sentence">
        {!isToday && `${formatDate(next.date)} : `}
        {template.name}, {template.exercises.length} exercices, environ {template.estimatedMinutes} minutes.
      </p>
      <button type="button" className="primary" onClick={() => onOpen(template)}>
        Voir la séance
      </button>
    </Card>
  )
}

export function Today({ onQuestionnaire }: ScreenProps) {
  const plan = usePlan()
  const [opened, setOpened] = useState<SessionTemplate | null>(null)
  if (opened) return <SessionDetail template={opened} onBack={() => setOpened(null)} />
  return (
    <Screen title="Aujourd'hui">
      {/* Emplacement niveau et XP : valeurs de départ, calculées plus tard depuis le journal d'XP. */}
      <div className="player">
        <LevelBadge level={1} />
        <XpBar value={0} max={100} />
      </div>
      {plan === null && (
        <Card title="Crée ton programme">
          <p>Six étapes, deux minutes. Ensuite, tu n’auras plus qu’à suivre le plan.</p>
          <button type="button" className="primary" onClick={onQuestionnaire}>
            Commencer
          </button>
        </Card>
      )}
      {plan && <NextSession plan={plan} onOpen={setOpened} />}
      {plan && (plan.profile.why || plan.profile.target) && (
        <Card title="Ton pourquoi">
          {plan.profile.why && <p>{plan.profile.why}</p>}
          {plan.profile.target && <p>Dans 12 semaines : {plan.profile.target}</p>}
        </Card>
      )}
    </Screen>
  )
}
