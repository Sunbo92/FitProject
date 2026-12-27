import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { BackupReminder, RestoreBackup } from '../components/Backup'
import { ConfirmButton } from '../components/ConfirmButton'
import { DurationChoice } from '../components/DurationChoice'
import { Mascot } from '../components/Crew'
import { PlayerBar } from '../components/game'
import { Celebration, CoachCard, QuestBoard, WeekReportCard } from '../components/Motivation'
import { NutritionDueCard } from '../components/NutritionWeek'
import { PostponeNotice, usePostpone } from '../components/postpone'
import { RecipeSheet } from '../components/RecipeSheet'
import { Card } from '../components/Screen'
import { SessionDetail } from '../components/SessionDetail'
import { StepsCard } from '../components/StepsCard'
import { TonightCard } from '../components/TonightCard'
import { programProgress, Voyage } from '../components/Voyage'
import { useNeeds } from '../components/useNeeds'
import { usePlan } from '../components/usePlan'
import { useLoads, type LoadsData } from '../components/useLoads'
import { EXERCISE_BY_ID } from '../data/exercises'
import { RECIPE_BY_ID } from '../data/meals'
import { db } from '../db/db'
import type { CurrentPlan } from '../db/program'
import { activeSession, discardSession } from '../db/workout'
import { formatDate, toIsoDate } from '../engines/dates'
import { RANKS } from '../engines/game'
import { isKnown, loadedExercises, needsCalibration } from '../engines/loads'
import type { Dinner } from '../engines/menu'
import { fitSession, isBossSession, isDeloadWeek, type SessionTemplate } from '../engines/program'
import type { ScreenProps } from './types'

/** Séance 0, proposée tant que la plupart des charges sont inconnues. */
function CalibrationCard({ plan, data, onCalibrate }: { plan: CurrentPlan; data: LoadsData; onCalibrate: () => void }) {
  const exercises = loadedExercises(plan.program, EXERCISE_BY_ID)
  const known = exercises.filter(({ id }) => isKnown(id, data.loads, data.sessions)).length
  return (
    <Card title="Pour commencer" className="mission">
      <Mascot />
      <p className="mission-name">Séance de calibrage</p>
      <p className="facts">
        <span>{known > 0 ? `${known} charges trouvées sur ${exercises.length}` : `${exercises.length} exercices`}</span>
        <span>45 min environ</span>
      </p>
      <p>On trouve tes charges de départ, un exercice à la fois, sans forcer. Tu peux quitter quand tu veux.</p>
      <button type="button" className="primary" onClick={onCalibrate}>
        {known > 0 ? 'Continuer le calibrage' : 'Commencer le calibrage'}
      </button>
    </Card>
  )
}

function NextSession({ plan, second, onOpen, onStart }: {
  plan: CurrentPlan
  /** Une autre carte porte l'action principale. */
  second: boolean
  onOpen: (template: SessionTemplate) => void
  onStart: ScreenProps['onStart']
}) {
  const [next] = plan.upcoming
  const [missed] = plan.missed
  const postpone = usePostpone()
  const [minutes, setMinutes] = useState<number>()
  const current = missed ?? next
  if (!current) {
    return (
      <Card title="Programme terminé">
        <p>Va dans l’onglet Programme pour créer la suite.</p>
      </Card>
    )
  }
  const template = plan.program.templates.find((item) => item.key === current.templateKey)!
  const boss = isBossSession(current, [...plan.missed, ...plan.upcoming])
  const isToday = current.date === toIsoDate(new Date())
  const full = plan.profile.sessionMinutes
  const short = minutes !== undefined && minutes < full ? fitSession(template, minutes, EXERCISE_BY_ID) : template
  return (
    <Card title={missed ? 'Une séance à rattraper' : isToday ? 'Ta séance du jour' : 'Ta prochaine séance'} className={second ? undefined : boss ? 'mission guarded' : 'mission'}>
      <p className="mission-name">{template.name}</p>
      <p className="facts">
        {!isToday && <span className="date">{formatDate(current.date)}</span>}
        <span>{short.exercises.length} exercices</span>
        <span>{short.estimatedMinutes} min</span>
      </p>
      {boss ? (
        <p>Boss de fin de bloc : tente de battre un record.</p>
      ) : (
        isDeloadWeek(current.week) && <p>Semaine allégée : tu récupères.</p>
      )}
      {missed && <p>Rien de grave : fais-la maintenant, ou reporte-la et la suite se décale.</p>}
      <DurationChoice full={full} value={minutes ?? full} onChange={setMinutes} />
      <button type="button" className={second ? 'secondary' : 'primary spaced'} onClick={() => onStart(short, false)}>
        Commencer la séance
      </button>
      <div className="split even">
        <button type="button" className="secondary" onClick={() => onOpen(template)}>
          Voir la séance
        </button>
        <button type="button" className="secondary" onClick={() => onStart(template, true)}>
          Express 20 min
        </button>
      </div>
      {missed && (
        <button type="button" className="link" onClick={() => postpone.run(missed.id)}>
          Reporter
        </button>
      )}
      {!missed && isToday && (
        <button type="button" className="link" onClick={() => postpone.run(current.id)}>
          Pas aujourd’hui : reporter
        </button>
      )}
      <PostponeNotice {...postpone} />
    </Card>
  )
}

export function Today({ onQuestionnaire, onStart, onResume, onCalibrate, gameState }: ScreenProps) {
  const plan = usePlan()
  const loadsData = useLoads()
  const needs = useNeeds(plan?.profile ?? null)
  const today = toIsoDate(new Date())
  const [opened, setOpened] = useState<SessionTemplate | null>(null)
  const [dinner, setDinner] = useState<Dinner | null>(null)
  const active = useLiveQuery(() => activeSession(db))
  const doneToday = useLiveQuery(
    () => db.sessions.where('date').equals(today).filter((s) => s.endedAt !== undefined).count(),
    [today],
  )
  const calibrating = !!plan && !!loadsData && !active && needsCalibration(plan.program, EXERCISE_BY_ID, loadsData.loads, loadsData.sessions)
  if (opened) return <SessionDetail template={opened} onBack={() => setOpened(null)} onStart={onStart} />
  if (dinner) {
    return (
      <RecipeSheet
        recipe={RECIPE_BY_ID.get(dinner.recipeId)!}
        servings={plan?.profile.food.servings ?? 2}
        portion={dinner.portion}
        backLabel="Aujourd'hui"
        onBack={() => setDinner(null)}
      />
    )
  }
  return (
    <>
      <header className="hero">
        <Voyage progress={plan ? programProgress(plan) : undefined} />
        <h1>Aujourd'hui</h1>
        <p className="date">{formatDate(today)}</p>
        {gameState && <PlayerBar level={gameState.game} />}
      </header>
      {gameState && <Celebration state={gameState} />}
      {plan === null && (
        <Card title="Crée ton programme" className="mission">
          <Mascot />
          <p>Six étapes, deux minutes. Ensuite, tu n’auras plus qu’à suivre le plan.</p>
          <button type="button" className="primary" onClick={onQuestionnaire}>
            Commencer
          </button>
          <RestoreBackup />
        </Card>
      )}
      {active && (
        <Card title="Séance en cours" className="mission">
          <p>{active.name} : tes séries sont gardées.</p>
          <button type="button" className="primary" onClick={onResume}>
            Reprendre la séance
          </button>
          <ConfirmButton
            key={active.id}
            label="Abandonner la séance"
            confirm="Toucher encore : rien ne sera gardé"
            onConfirm={() => void discardSession(db, active.id)}
          />
        </Card>
      )}
      {!active && !!doneToday && (
        <Card title="Séance du jour faite ✓" className="rested">
          <Mascot rank={gameState ? RANKS.indexOf(gameState.game.rank) : 0} />
          <p>Bien joué. Le repos fait partie du programme.</p>
        </Card>
      )}
      {calibrating && <CalibrationCard plan={plan} data={loadsData} onCalibrate={onCalibrate} />}
      {plan && loadsData && !active && <NextSession plan={plan} second={calibrating} onOpen={setOpened} onStart={onStart} />}
      {gameState && plan && !active && <CoachCard state={gameState} plan={plan} />}
      <TonightCard onOpen={setDinner} />
      <NutritionDueCard needs={needs} today={today} />
      {gameState && plan && <WeekReportCard state={gameState} plan={plan} />}
      {gameState && plan && <QuestBoard state={gameState} />}
      {plan && <StepsCard today={today} />}
      <BackupReminder />
      {plan && (plan.profile.why || plan.profile.target) && (
        <Card title="Ton pourquoi" icon="coeur">
          {plan.profile.why && <p>{plan.profile.why}</p>}
          {plan.profile.target && <p>Dans 12 semaines : {plan.profile.target}</p>}
        </Card>
      )}
    </>
  )
}
