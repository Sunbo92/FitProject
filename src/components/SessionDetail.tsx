import { useLiveQuery } from 'dexie-react-hooks'
import { useLayoutEffect, useState } from 'react'
import { EXERCISE_BY_ID } from '../data/exercises'
import { db } from '../db/db'
import { finishedSessions } from '../db/workout'
import { formatDuration } from '../engines/clock'
import { toIsoDate } from '../engines/dates'
import { CONSTRAINTS } from '../engines/exercises'
import { formatKg, prescribe } from '../engines/progression'
import { describeSets, fitSession, slotReason, WARMUP_MINUTES, type ProgramExercise, type SessionTemplate } from '../engines/program'
import { lightReason, sessionLoad } from '../engines/recovery'
import { deloadSets, isAssisted } from '../engines/workout'
import { DurationChoice } from './DurationChoice'
import { ExerciseSheet } from './ExerciseSheet'
import { MuscleMap } from './MuscleMap'
import { Card, Screen } from './Screen'
import { usePlan } from './usePlan'
import { useRecovery } from './useRecovery'

export function SessionDetail({ template, onBack, onStart }: {
  template: SessionTemplate
  onBack: () => void
  onStart: (template: SessionTemplate, express: boolean) => void
}) {
  // Fiches ouvertes à la suite, comme dans la bibliothèque.
  const [opened, setOpened] = useState<string[]>([])
  const current = opened.length > 0 ? EXERCISE_BY_ID.get(opened[opened.length - 1]) : undefined
  const [minutes, setMinutes] = useState<number>()
  const plan = usePlan()
  const full = plan?.profile.sessionMinutes ?? 0
  const short = minutes !== undefined && minutes < full ? fitSession(template, minutes, EXERCISE_BY_ID) : template
  const { cardio } = short
  const sessions = useLiveQuery(() => finishedSessions(db))
  const loads = useLiveQuery(() => db.loads.toArray())
  // La séance démarrée sera la prochaine prévue avec ce contenu.
  const pending = plan ? [...plan.missed, ...plan.upcoming] : []
  const planned = pending.find((session) => session.templateKey === template.key)
  const recovery = useRecovery()
  const load = recovery ? sessionLoad(planned, recovery) : { boss: false, deload: false }
  const { boss, deload } = load
  const goalOf = (item: ProgramExercise): string | null => {
    if (!sessions || !loads) return null
    const target = prescribe(EXERCISE_BY_ID.get(item.exerciseId)!, item, { sessions, date: toIsoDate(new Date()), deload, loads })
    if (target.weightKg === undefined) return null
    if (target.kind === 'calibration') return 'Charge à trouver pendant la séance'
    return `Objectif : ${formatKg(target.weightKg)}${isAssisted(item.exerciseId) ? ' d’aide' : ''}`
  }

  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [opened])

  if (current) {
    return <ExerciseSheet exercise={current} onOpen={(id) => setOpened([...opened, id])} onBack={() => setOpened(opened.slice(0, -1))} />
  }
  return (
    <Screen title={template.name}>
      <p>Environ {short.estimatedMinutes} minutes, échauffement compris. Touche un exercice pour voir sa fiche.</p>
      <DurationChoice full={full} value={minutes ?? full} onChange={setMinutes} />
      {boss && <p className="target">Boss de fin de bloc : charges normales, et un record à battre pour gagner. Le geste reste propre.</p>}
      {load.reason && <p className="target">{lightReason(load.reason)}</p>}
      {load.skipped && <p className="target">{load.skipped}</p>}
      <Card title="Échauffement">
        <p>{WARMUP_MINUTES} minutes de cardio tranquille ou de marche, puis des séries d’approche plus légères sur le premier exercice avec charge.</p>
      </Card>
      {short.exercises.map((base, index) => {
        const item = deload ? { ...base, sets: deloadSets(base.sets) } : base
        const goal = goalOf(item)
        const exercise = EXERCISE_BY_ID.get(item.exerciseId)!
        return (
          <button key={item.exerciseId} type="button" className="row pictured" onClick={() => setOpened([item.exerciseId])}>
            <MuscleMap exercise={exercise} small />
            <span>
              {index + 1}. {exercise.name}
              <small className="dose">
                {describeSets(item, exercise.measure)} · repos {formatDuration(item.restSeconds)}
              </small>
              {goal && <small className="dose">{goal}</small>}
              <small>{slotReason(item.slot)}</small>
              {item.replaces && (
                <small className="warning">
                  À la place de « {EXERCISE_BY_ID.get(item.replaces.exerciseId)!.name} », déconseillé pour :{' '}
                  {item.replaces.constraints.map((zone) => CONSTRAINTS[zone]).join(', ')}.
                </small>
              )}
            </span>
          </button>
        )
      })}
      {cardio && (
        <button type="button" className="row" onClick={() => setOpened([cardio.exerciseId])}>
          Pour finir : {EXERCISE_BY_ID.get(cardio.exerciseId)!.name}
          <small className="dose">{cardio.minutes} minutes</small>
          <small>À un rythme où tu peux encore parler. Il améliore ton souffle et augmente la dépense.</small>
        </button>
      )}
      <p>Pas le temps ? La version express : les 3 premiers exercices, 2 séries, environ 20 minutes.</p>
      <button type="button" className="secondary" onClick={() => onStart(template, true)}>
        Version express
      </button>
      <div className="dock">
        <div className="split">
          <button type="button" className="secondary" onClick={onBack}>
            Retour
          </button>
          <button type="button" className="primary" onClick={() => onStart(short, false)}>
            Commencer la séance
          </button>
        </div>
      </div>
    </Screen>
  )
}
