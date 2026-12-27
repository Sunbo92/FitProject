import { useLayoutEffect, useState } from 'react'
import { EXERCISE_BY_ID } from '../data/exercises'
import type { Session } from '../db/db'
import { formatDate } from '../engines/dates'
import { exercisePoints, formatSet, formatValue, record, trainedExercises, unitOf } from '../engines/tracking'
import { LineChart } from './LineChart'
import { Card } from './Screen'

const TITLES = { kg: 'Charge par séance', aide: 'Aide par séance (moins = mieux)', reps: 'Meilleure série, en répétitions', secondes: 'Meilleure série, en secondes' }

export function ExerciseProgress({ sessions }: { sessions: Session[] }) {
  const [openedId, setOpenedId] = useState<string | null>(null)
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [openedId])
  const summaries = trainedExercises(sessions).map((id) => {
    const exercise = EXERCISE_BY_ID.get(id)!
    const unit = unitOf(exercise)
    const points = exercisePoints(sessions, exercise)
    return { exercise, unit, points, best: record(points, unit)! }
  })
  const opened = summaries.find((s) => s.exercise.id === openedId)

  if (opened) {
    const { exercise, unit, points, best } = opened
    return (
      <>
        <button type="button" className="back" onClick={() => setOpenedId(null)}>‹ Tous les exercices</button>
        <h2>{exercise.name}</h2>
        <Card title={TITLES[unit]}>
          <LineChart points={points} label={exercise.name} format={(v) => formatValue(v, unit)} />
          {points.length === 1 && <p className="hint">La courbe se dessine à partir de la deuxième séance.</p>}
        </Card>
        <Card title="Record personnel">
          <p>
            <strong className="record">★ {formatSet(best.best, unit)}</strong>, le {formatDate(best.date)}
          </p>
        </Card>
        <Card title="Toutes les séries">
          {points.toReversed().map((point, i) => (
            <p key={i}>
              <span className="date">{formatDate(point.date)}</span>
              {point.sets.map((set) => formatSet(set, unit)).join(' · ')}
            </p>
          ))}
        </Card>
      </>
    )
  }
  if (summaries.length === 0) return <p>Tes courbes et tes records apparaîtront après ta première séance.</p>
  return (
    <>
      {summaries.map(({ exercise, unit, points, best }) => (
        <button key={exercise.id} type="button" className="row" onClick={() => setOpenedId(exercise.id)}>
          {exercise.name}
          <small className="dose">Record : {formatSet(best.best, unit)}</small>
          <small>Dernière fois : {formatSet(points.at(-1)!.best, unit)} · {points.length} séance{points.length > 1 && 's'}</small>
        </button>
      ))}
    </>
  )
}
