import { useLayoutEffect, useState } from 'react'
import { EXERCISE_BY_ID } from '../data/exercises'
import { db } from '../db/db'
import { saveGuesses, saveLoad, setStartingLoad } from '../db/loads'
import type { CurrentPlan } from '../db/program'
import { toIsoDate } from '../engines/dates'
import type { Exercise } from '../engines/exercises'
import { hasSettings } from '../engines/guide'
import { CARRYING, estimateLoad, EXPERIENCES, isKnown, loadedExercises, stepOf, type Habits, type Load } from '../engines/loads'
import type { Profile } from '../engines/profile'
import { formatKg, prescribe } from '../engines/progression'
import { lastSettings, usesWeight } from '../engines/workout'
import { amountOf, Calibrate, MachineFields, weightLabel } from './Calibrate'
import { Choices } from './form'
import { Card, Screen } from './Screen'
import { Stepper } from './Stepper'
import { useLoads } from './useLoads'

/** Exercice sans charge : trois façons de la définir, selon l'endroit où l'on est. */
function DefineLoad({ exercise, load, settings, estimable, onTry, onKnown, onEstimate, onBack }: {
  exercise: Exercise
  load?: Load
  settings: string
  estimable: boolean
  onTry: () => void
  onKnown: () => void
  onEstimate: () => void
  onBack: () => void
}) {
  return (
    <Screen title={exercise.name}>
      <Card title="Tu es à la salle ?">
        <p>
          Touche « Commencer l’essai » devant la machine. Je te donne un poids léger, tu fais 10 répétitions, tu réponds à une
          question, et j’ajuste. Compte 5 minutes.
        </p>
      </Card>
      {estimable && (
        <Card title="Tu es à la maison ?">
          <p>
            {load?.guessKg !== undefined
              ? `Estimation : environ ${amountOf(exercise, load.guessKg)}. On la vérifiera à ta première série.`
              : 'Je peux estimer un poids prudent avec deux questions. Tu peux aussi laisser « à trouver » : on le cherchera pendant ta séance.'}
          </p>
          <button type="button" className="secondary" onClick={onEstimate}>
            {load?.guessKg !== undefined ? 'Refaire l’estimation' : 'Estimer mes charges'}
          </button>
        </Card>
      )}
      <Card title="Tu connais déjà ton poids ?">
        <p>Dis-moi combien tu soulèves et combien de fois, je calcule le reste.</p>
        <button type="button" className="secondary" onClick={onKnown}>Je la connais déjà</button>
      </Card>
      {hasSettings(exercise) && (
        <Card title="Ma machine">
          <MachineFields exercise={exercise} load={load} settings={settings} />
        </Card>
      )}
      <div className="dock">
        <div className="split">
          <button type="button" className="secondary" onClick={onBack}>Retour</button>
          <button type="button" className="primary" onClick={onTry}>Commencer l’essai</button>
        </div>
      </div>
    </Screen>
  )
}

/** Estimation prudente de toutes les charges inconnues, sans machine. */
function Estimate({ exercises, loads, profile, onDone }: { exercises: Exercise[]; loads: Load[]; profile: Profile; onDone: () => void }) {
  const [experience, setExperience] = useState<Habits['experience']>()
  const [carrying, setCarrying] = useState<Habits['carrying']>()
  const guesses =
    experience && carrying
      ? exercises.map((exercise) => {
          const step = stepOf(exercise, loads.find(({ id }) => id === exercise.id))
          return { exercise, guessKg: estimateLoad(exercise, profile, { experience, carrying }, step, new Date().getFullYear()) }
        })
      : undefined
  return (
    <Screen title="Estimer mes charges">
      <p>Deux questions, et je calcule un point de départ prudent avec ton profil. Rien à soulever.</p>
      <Card title="As-tu déjà fait de la musculation ?">
        <Choices
          label="Expérience"
          options={Object.entries(EXPERIENCES) as [Habits['experience'], string][]}
          selected={experience ? [experience] : []}
          onToggle={setExperience}
        />
      </Card>
      <Card title="Porter deux gros sacs de courses jusque chez toi ?">
        <Choices
          label="Sacs de courses"
          options={Object.entries(CARRYING) as [Habits['carrying'], string][]}
          selected={carrying ? [carrying] : []}
          onToggle={setCarrying}
        />
      </Card>
      {guesses && (
        <Card title="Mes estimations" icon="haltere">
          <ul className="loads">
            {guesses.map(({ exercise, guessKg }) => (
              <li key={exercise.id}>
                <span>{exercise.name}</span>
                <b>≈ {amountOf(exercise, guessKg)}</b>
              </li>
            ))}
          </ul>
          <p className="after-list">
            Ce sont des ordres de grandeur, bas exprès. À la salle, ta première série sert à vérifier : si c’est trop lourd ou trop
            léger, j’ajuste.
          </p>
        </Card>
      )}
      <div className="dock">
        <div className="split">
          <button type="button" className="secondary" onClick={onDone}>Retour</button>
          <button
            type="button"
            className="primary"
            disabled={!guesses}
            onClick={() => void saveGuesses(db, guesses!.map(({ exercise, guessKg }) => ({ id: exercise.id, guessKg }))).then(onDone)}
          >
            Garder ces estimations
          </button>
        </div>
      </div>
    </Screen>
  )
}

/** Modifier la charge, les crans et les réglages d'un exercice, ou relancer son essai guidé. */
function EditLoad({ exercise, load, current, settings, onRecalibrate, onBack }: {
  exercise: Exercise
  load?: Load
  current: number
  settings: string
  onRecalibrate: () => void
  onBack: () => void
}) {
  const [weightKg, setWeightKg] = useState<number | undefined>(current)
  const changed = weightKg !== undefined && weightKg !== current
  return (
    <Screen title={exercise.name}>
      <Card title="Ma charge">
        <Stepper label={weightLabel(exercise)} value={weightKg} step={stepOf(exercise, load)} onChange={setWeightKg} />
        <p>
          Si tu la changes, le coach repart de cette charge à ta prochaine séance. Tes anciennes séances restent dans l’historique.
        </p>
        {load?.maxKg !== undefined && (
          <p>Maximum estimé, le poids que tu pourrais soulever une seule fois : {formatKg(load.maxKg)}. Ne l’essaie pas.</p>
        )}
      </Card>
      <Card title="Est-ce le bon poids ?">
        <p>
          À la fin d’une série, tu dois sentir que tu aurais pu faire 2 à 4 répétitions de plus. S’il t’en reste 5 ou plus, c’est
          trop léger. S’il ne t’en reste pas, c’est trop lourd.
        </p>
        <button type="button" className="secondary" onClick={onRecalibrate}>Refaire l’essai guidé</button>
      </Card>
      {hasSettings(exercise) && (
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

export function LoadsPage({ plan, onCalibrate, onBack }: { plan: CurrentPlan; onCalibrate: () => void; onBack: () => void }) {
  const data = useLoads()
  const [opened, setOpened] = useState<string>()
  const [calibrating, setCalibrating] = useState<'trial' | 'known'>()
  const [estimating, setEstimating] = useState(false)

  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [opened, calibrating, estimating])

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

  const unknown = inProgram.filter(({ id }) => !isKnown(id, loads, sessions))

  if (estimating) return <Estimate exercises={unknown} loads={loads} profile={plan.profile} onDone={() => setEstimating(false)} />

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
          known={calibrating === 'known'}
          onSkip={() => setCalibrating(undefined)}
          onFound={(found) =>
            void setStartingLoad(db, opened, found, toIsoDate(new Date()), Date.now()).then(() => setCalibrating(undefined))
          }
        />
      )
    }
    const weightKg = current(exercise)
    if (weightKg === undefined) {
      return (
        <DefineLoad
          exercise={exercise}
          load={load}
          settings={settings}
          estimable={unknown.includes(exercise)}
          onTry={() => setCalibrating('trial')}
          onKnown={() => setCalibrating('known')}
          onEstimate={() => setEstimating(true)}
          onBack={() => setOpened(undefined)}
        />
      )
    }
    return (
      <EditLoad
        key={weightKg}
        exercise={exercise}
        load={load}
        current={weightKg}
        settings={settings}
        onRecalibrate={() => void saveLoad(db, opened, { trials: [] }).then(() => setCalibrating('trial'))}
        onBack={() => setOpened(undefined)}
      />
    )
  }

  const row = (exercise: Exercise) => {
    const weightKg = current(exercise)
    const guessKg = loads.find(({ id }) => id === exercise.id)?.guessKg
    return (
      <button key={exercise.id} type="button" className="row" onClick={() => setOpened(exercise.id)}>
        {exercise.name}
        <small className={weightKg === undefined ? '' : 'dose'}>
          {weightKg !== undefined
            ? amountOf(exercise, weightKg)
            : guessKg !== undefined
              ? `environ ${amountOf(exercise, guessKg)}, à vérifier à la salle`
              : 'à trouver'}
        </small>
      </button>
    )
  }
  return (
    <Screen title="Mes charges">
      <p>Ta charge, c’est le poids que le coach te donnera la prochaine fois. Touche un exercice pour la trouver ou la corriger.</p>
      {unknown.length > 0 && (
        <Card title="Tu ne sais pas quoi mettre ?">
          <p>
            C’est normal, et tu n’as aucun chiffre à deviner.{' '}
            {unknown.length === 1 ? 'Il reste 1 charge à trouver.' : `Il reste ${unknown.length} charges à trouver.`}
          </p>
          <button type="button" className="primary spaced" onClick={onCalibrate}>Je suis à la salle : guide-moi</button>
          <button type="button" className="secondary" onClick={() => setEstimating(true)}>Je suis à la maison : estime pour moi</button>
        </Card>
      )}
      {inProgram.map(row)}
      {others.length > 0 && <h2 className="section">Hors programme</h2>}
      {others.map(row)}
      <div className="dock">
        <button type="button" className="secondary" onClick={onBack}>Retour</button>
      </div>
    </Screen>
  )
}
