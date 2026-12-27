import { useLayoutEffect, useState } from 'react'
import { EXERCISE_BY_ID } from '../data/exercises'
import { formatDuration } from '../engines/clock'
import { CONSTRAINTS } from '../engines/exercises'
import { describeSets, slotReason, WARMUP_MINUTES, type SessionTemplate } from '../engines/program'
import { ExerciseSheet } from './ExerciseSheet'
import { Card, Screen } from './Screen'

export function SessionDetail({ template, onBack, onStart }: {
  template: SessionTemplate
  onBack: () => void
  onStart: (template: SessionTemplate, express: boolean) => void
}) {
  // Fiches ouvertes à la suite, comme dans la bibliothèque.
  const [opened, setOpened] = useState<string[]>([])
  const current = opened.length > 0 ? EXERCISE_BY_ID.get(opened[opened.length - 1]) : undefined
  const { cardio } = template

  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [opened])

  if (current) {
    return <ExerciseSheet exercise={current} onOpen={(id) => setOpened([...opened, id])} onBack={() => setOpened(opened.slice(0, -1))} />
  }
  return (
    <Screen title={template.name}>
      <p>Environ {template.estimatedMinutes} minutes, échauffement compris. Touche un exercice pour voir sa fiche.</p>
      <Card title="Échauffement">
        <p>{WARMUP_MINUTES} minutes de cardio tranquille ou de marche, puis une série très légère du premier exercice.</p>
      </Card>
      {template.exercises.map((item, index) => {
        const exercise = EXERCISE_BY_ID.get(item.exerciseId)!
        return (
          <button key={item.exerciseId} type="button" className="row" onClick={() => setOpened([item.exerciseId])}>
            {index + 1}. {exercise.name}
            <small className="dose">
              {describeSets(item, exercise.measure)} · repos {formatDuration(item.restSeconds)}
            </small>
            <small>{slotReason(item.slot)}</small>
            {item.replaces && (
              <small className="warning">
                À la place de « {EXERCISE_BY_ID.get(item.replaces.exerciseId)!.name} », déconseillé pour :{' '}
                {item.replaces.constraints.map((zone) => CONSTRAINTS[zone]).join(', ')}.
              </small>
            )}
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
          <button type="button" className="primary" onClick={() => onStart(template, false)}>
            Commencer la séance
          </button>
        </div>
      </div>
    </Screen>
  )
}
