import { useLayoutEffect, useState } from 'react'
import { EXERCISE_BY_ID } from '../data/exercises'
import { db } from '../db/db'
import { saveLoad, setStartingLoad } from '../db/loads'
import type { CurrentPlan } from '../db/program'
import { toIsoDate } from '../engines/dates'
import type { Exercise } from '../engines/exercises'
import { isKnown, loadedExercises, stepOf, type Load } from '../engines/loads'
import { formatKg, prescribe } from '../engines/progression'
import { lastSettings, usesWeight } from '../engines/workout'
import { amountOf, Calibrate, MachineFields, weightLabel } from './Calibrate'
import { Card, Screen } from './Screen'
import { Stepper } from './Stepper'
import { useLoads } from './useLoads'

/** Modifier la charge, les crans et les réglages d'un exercice, ou relancer son calibrage. */
function EditLoad({ exercise, load, current, settings, onRecalibrate, onBack }: {
  exercise: Exercise
  load?: Load
  current?: number
  settings: string
  onRecalibrate: () => void
  onBack: () => void
}) {
  const [weightKg, setWeightKg] = useState(current)
  const changed = weightKg !== undefined && weightKg !== current
  return (
    <Screen title={exercise.name}>
      <Card title="Ma charge">
        <Stepper label={weightLabel(exercise)} value={weightKg} step={stepOf(exercise, load)} onChange={setWeightKg} />
        <p>
          Si tu la changes, le coach repart de cette charge à ta prochaine séance. Tes anciennes séances restent dans l’historique.
        </p>
        {load?.maxKg !== undefined && <p>Maximum estimé au calibrage : {formatKg(load.maxKg)}, à titre de repère.</p>}
        <button type="button" className="secondary" onClick={onRecalibrate}>
          {current === undefined ? 'Trouver ma charge' : 'Refaire le calibrage'}
        </button>
      </Card>
      {exercise.equipment !== 'halteres' && exercise.equipment !== 'barre' && (
        <Card title="Ma machine">
          <MachineFields exercise={exercise} load={load} settings={settings} />
        </Card>
      )}
      <div className="dock">
        <div className="split">
          <button type="button" className="secondary" onClick={onBack}>Retour</button>
          <button
            type="button"
            className="primary"
            disabled={!changed}
            onClick={() =>
              void setStartingLoad(db, exercise.id, { weightKg: weightKg!, maxKg: undefined }, toIsoDate(new Date()), Date.now()).then(onBack)
            }
          >
            Enregistrer
          </button>
        </div>
      </div>
    </Screen>
  )
}

export function LoadsPage({ plan, onBack }: { plan: CurrentPlan; onBack: () => void }) {
  const data = useLoads()
  const [opened, setOpened] = useState<string>()
  const [calibrating, setCalibrating] = useState(false)

  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [opened, calibrating])

  if (!data) return null
  const { loads, sessions, bodyWeightKg } = data
  const planned = plan.program.templates.flatMap((template) => template.exercises)
  const current = (exercise: Exercise): number | undefined => {
    if (!isKnown(exercise.id, loads, sessions)) return undefined
    const entry = planned.find((e) => e.exerciseId === exercise.id) ?? { sets: 3, range: [8, 12] as [number, number] }
    return prescribe(exercise, entry, { sessions, loads, date: toIsoDate(new Date()), bodyWeightKg }).weightKg
  }
  const inProgram = loadedExercises(plan.program, EXERCISE_BY_ID)
  const others = [...EXERCISE_BY_ID.values()].filter(
    (e) => usesWeight(e) && !inProgram.includes(e) && isKnown(e.id, loads, sessions),
  )

  if (opened) {
    const exercise = EXERCISE_BY_ID.get(opened)!
    const load = loads.find(({ id }) => id === opened)
    const settings = load?.settings ?? lastSettings(sessions, opened)
    if (calibrating) {
      return (
        <Calibrate
          exercise={exercise}
          load={load}
          settings={settings}
          bodyWeightKg={bodyWeightKg}
          doneLabel="Garder cette charge"
          onSkip={() => setCalibrating(false)}
          onFound={(found) =>
            void setStartingLoad(db, opened, found, toIsoDate(new Date()), Date.now()).then(() => setCalibrating(false))
          }
        />
      )
    }
    return (
      <EditLoad
        key={current(exercise)}
        exercise={exercise}
        load={load}
        current={current(exercise)}
        settings={settings}
        onRecalibrate={() => void saveLoad(db, opened, { trials: [] }).then(() => setCalibrating(true))}
        onBack={() => setOpened(undefined)}
      />
    )
  }

  const row = (exercise: Exercise) => {
    const weightKg = current(exercise)
    return (
      <button key={exercise.id} type="button" className="row" onClick={() => setOpened(exercise.id)}>
        {exercise.name}
        <small className={weightKg === undefined ? '' : 'dose'}>{weightKg === undefined ? 'à trouver' : amountOf(exercise, weightKg)}</small>
      </button>
    )
  }
  return (
    <Screen title="Mes charges">
      <p>La charge que le coach te donnera la prochaine fois. Touche un exercice pour la corriger ou refaire son calibrage.</p>
      {inProgram.map(row)}
      {others.length > 0 && <h2 className="section">Hors programme</h2>}
      {others.map(row)}
      <div className="dock">
        <button type="button" className="secondary" onClick={onBack}>Retour</button>
      </div>
    </Screen>
  )
}
