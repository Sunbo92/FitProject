import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { BackupReminder, RestoreBackup } from '../components/Backup'
import { CoachAdvice } from '../components/CoachAdvice'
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
import { useRecovery } from '../components/useRecovery'
import { usePlan } from '../components/usePlan'
import { useLoads, type LoadsData } from '../components/useLoads'
import { EXERCISE_BY_ID } from '../data/exercises'
import { RECIPE_BY_ID } from '../data/meals'
import { db, type PlannedSession } from '../db/db'
import { skipCalibration, type CurrentPlan } from '../db/program'
import { activeSession, discardSession } from '../db/workout'
import { formatDate, toIsoDate } from '../engines/dates'
import { RANKS } from '../engines/game'
import { isKnown } from '../engines/loads'
import { lightReason, sessionLoad } from '../engines/recovery'
import type { Dinner } from '../engines/menu'
import { describeSession, fitSession, type CalibrationPart, type SessionTemplate } from '../engines/program'
import type { ScreenProps } from './types'

/** Séance de calibrage prévue au programme. */
function CalibrationCard({ session, plan, data, onCalibrate }: {
  session: PlannedSession & { calibration: CalibrationPart }
  plan: CurrentPlan
  data: LoadsData
  onCalibrate: ScreenProps['onCalibrate']
}) {
  const postpone = usePostpone()
  const today = toIsoDate(new Date())
  const { exerciseIds } = session.calibration
  const { name, minutes } = describeSession(plan.program, session)
  const known = exerciseIds.filter((id) => isKnown(id, data.loads, data.sessions)).length
  const ready = known === exerciseIds.length
  return (
    <Card title={session.date < today ? 'Une séance à rattraper' : session.date === today ? 'Ta séance du jour' : 'Ta prochaine séance'} className="mission">
      <p className="mission-name">{name}</p>
      <p className="facts">
        {session.date !== today && <span className="date">{formatDate(session.date)}</span>}
        <span>{known > 0 ? `${known} charges trouvées sur ${exerciseIds.length}` : `${exerciseIds.length} exercices`}</span>
        <span>{minutes} min</span>
      </p>
      {ready ? (
        <>
          <p>Tu as déjà toutes ces charges. Tu peux passer directement à ta vraie séance.</p>
          <button type="button" className="primary" onClick={() => void skipCalibration(db)}>Passer à la vraie séance</button>
        </>
      ) : (
        <>
          <p>On apprend tes machines et on trouve tes poids, un exercice à la fois, sans forcer. Tu peux quitter quand tu veux.</p>
          <button type="button" className="primary" onClick={() => onCalibrate(session.id)}>
            {known > 0 ? 'Continuer le calibrage' : 'Commencer le calibrage'}
          </button>
        </>
      )}
      {session.date <= today && (
        <button type="button" className="link" onClick={() => postpone.run(session.id)}>
          {session.date < today ? 'Reporter' : 'Pas aujourd’hui : reporter'}
        </button>
      )}
      {!ready && (
        <ConfirmButton
          label="Passer le calibrage"
          confirm="Toucher encore : on cherchera tes poids pendant les séances"
          onConfirm={() => void skipCalibration(db)}
        />
      )}
      <PostponeNotice {...postpone} />
    </Card>
  )
}

function NextSession({ plan, data, onOpen, onStart, onCalibrate }: {
  plan: CurrentPlan
  data: LoadsData
  onOpen: (template: SessionTemplate) => void
  onStart: ScreenProps['onStart']
  onCalibrate: ScreenProps['onCalibrate']
}) {
  const [next] = plan.upcoming
  const [missed] = plan.missed
  const postpone = usePostpone()
  const [minutes, setMinutes] = useState<number>()
  const recovery = useRecovery()
  const current = missed ?? next
  if (!current) {
    return (
      <Card title="Programme terminé">
        <p>Bravo, tu es allé au bout. Ta suite sur mesure t’attend dans l’onglet Programme : j’ai relu tes séances pour la bâtir.</p>
      </Card>
    )
  }
  const { calibration } = current
  if (calibration) return <CalibrationCard key={current.id} session={{ ...current, calibration }} plan={plan} data={data} onCalibrate={onCalibrate} />
  const template = plan.program.templates.find((item) => item.key === current.templateKey)!
  const load = recovery ? sessionLoad(current, recovery) : { boss: false, deload: false }
  const { boss } = load
  const isToday = current.date === toIsoDate(new Date())
  const full = plan.profile.sessionMinutes
  const short = minutes !== undefined && minutes < full ? fitSession(template, minutes, EXERCISE_BY_ID) : template
  return (
    <Card title={missed ? 'Une séance à rattraper' : isToday ? 'Ta séance du jour' : 'Ta prochaine séance'} className={boss ? 'mission guarded' : 'mission'}>
      <p className="mission-name">{template.name}</p>
      <p className="facts">
        {!isToday && <span className="date">{formatDate(current.date)}</span>}
        <span>{short.exercises.length} exercices</span>
        <span>{short.estimatedMinutes} min</span>
      </p>
      {boss ? (
        <p>Boss de fin de bloc : tente de battre un record.</p>
      ) : (
        load.reason && <p>{lightReason(load.reason)}</p>
      )}
      {load.skipped && <p>{load.skipped}{boss ? ' Le boss, lui, reste.' : ''}</p>}
      {missed && <p>Rien de grave : fais-la maintenant, ou reporte-la et la suite se décale.</p>}
      <DurationChoice full={full} value={minutes ?? full} onChange={setMinutes} />
      <button type="button" className="primary spaced" onClick={() => onStart(short, false)}>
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
      {plan && loadsData && !active && <NextSession plan={plan} data={loadsData} onOpen={setOpened} onStart={onStart} onCalibrate={onCalibrate} />}
      {gameState && plan && !active && <CoachCard state={gameState} plan={plan} />}
      {plan && !active && <CoachAdvice profile={plan.profile} needs={needs} today={today} />}
      <TonightCard onOpen={setDinner} />
      <NutritionDueCard needs={needs} today={today} />
      {gameState && plan && <WeekReportCard state={gameState} plan={plan} />}
      {gameState && plan && <QuestBoard state={gameState} />}
      {plan && <StepsCard today={today} />}
      <BackupReminder />
    </>
  )
}
