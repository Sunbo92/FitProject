import { useState } from 'react'
import { BackupControls } from '../components/Backup'
import { beep, unlockSound } from '../components/beep'
import { Choices } from '../components/form'
import { KnowledgePage } from '../components/KnowledgePage'
import { LoadsPage } from '../components/LoadsPage'
import { PhotoKeyCard } from '../components/PhotoKeyCard'
import { Card, Screen } from '../components/Screen'
import { StorageStatus } from '../components/StorageStatus'
import { usePlan } from '../components/usePlan'
import { WakeLockTest } from '../components/WakeLockTest'
import { db } from '../db/db'
import { PROFILE_ID } from '../db/program'
import { toIsoDate, WEEKDAYS } from '../engines/dates'
import { GOALS, REST_ADJUSTS, TONES, type Tone } from '../engines/profile'
import type { ScreenProps } from './types'

export function Profile({ onQuestionnaire, onCalibrate }: ScreenProps) {
  const plan = usePlan()
  const [loads, setLoads] = useState(false)
  const [knowledge, setKnowledge] = useState(false)
  if (loads && plan) return <LoadsPage plan={plan} onCalibrate={() => onCalibrate()} onBack={() => setLoads(false)} />
  if (knowledge && plan) return <KnowledgePage plan={plan} today={toIsoDate(new Date())} onBack={() => setKnowledge(false)} />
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
      {plan && (
        <Card title="Ce que je sais de toi">
          <p>Ton rythme, tes pauses, ton poids, tes points forts, et ce qu’on a décidé ensemble.</p>
          <button type="button" className="secondary" onClick={() => setKnowledge(true)}>Ouvrir</button>
        </Card>
      )}
      {plan && (
        <Card title="Mes charges" icon="haltere">
          <p>Tes poids sur chaque exercice. Tu ne sais pas quoi mettre ? Je te guide, à la salle comme à la maison.</p>
          <div className="split even">
            <button type="button" className="secondary" onClick={() => setLoads(true)}>Voir et corriger</button>
            <button type="button" className="secondary" onClick={() => onCalibrate()}>Calibrage</button>
          </div>
        </Card>
      )}
      {plan && (
        <Card title="Ton du coach">
          <Choices
            label="Ton du coach"
            options={Object.entries(TONES) as [Tone, string][]}
            selected={[plan.profile.tone ?? 'bienveillant']}
            onToggle={(tone) => void db.profile.update(PROFILE_ID, { tone })}
          />
        </Card>
      )}
      {plan && (
        <Card title="Repos entre les séries">
          <p>Conseillé : 2 minutes sur les grands mouvements, 1 min 30 sur les autres.</p>
          <Choices
            label="Durée du repos"
            options={REST_ADJUSTS}
            selected={[plan.profile.restAdjust ?? 0]}
            onToggle={(restAdjust) => void db.profile.update(PROFILE_ID, { restAdjust })}
          />
          <button
            type="button"
            className="secondary"
            onClick={() => {
              unlockSound()
              beep()
            }}
          >
            Tester le son de fin de repos
          </button>
        </Card>
      )}
      <PhotoKeyCard />
      <Card title="Écran allumé">
        <WakeLockTest />
      </Card>
      <Card title="Données">
        <StorageStatus />
        <BackupControls />
      </Card>
    </Screen>
  )
}
