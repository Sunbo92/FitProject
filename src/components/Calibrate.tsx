import { useState, type ReactNode } from 'react'
import { EXERCISE_BY_ID } from '../data/exercises'
import { db } from '../db/db'
import { saveLoad } from '../db/loads'
import type { Exercise } from '../engines/exercises'
import { hasSettings, trialInstruction } from '../engines/guide'
import { loadFromKnown, MAX_TRIALS, nextTrial, stepOf, TRIAL_REST_SECONDS, type FoundLoad, type Load, type Trial } from '../engines/loads'
import { formatKg } from '../engines/progression'
import { isAssisted, type Feeling } from '../engines/workout'
import { unlockSound } from './beep'
import { ExerciseSheet } from './ExerciseSheet'
import { FeelingChoice, reserveQuestion } from './FeelingChoice'
import { Choices, Field } from './form'
import { MuscleMap } from './MuscleMap'
import { RestTimer } from './RestTimer'
import { Card } from './Screen'
import { Stepper } from './Stepper'

export const amountOf = (exercise: Exercise, weightKg: number) => `${formatKg(weightKg)}${isAssisted(exercise.id) ? ' d’aide' : ''}`

export const weightLabel = (exercise: Exercise) =>
  isAssisted(exercise.id) ? 'Aide (kg)' : exercise.singleDumbbell ? 'Haltère (kg)' : exercise.equipment === 'halteres' ? 'Kg par haltère' : 'Charge (kg)'

const STEPS: readonly (readonly [number, string])[] = [[2.5, '2,5 kg'], [5, '5 kg'], [0, 'Autre']]

/** Crans et réglages de la machine : indiqués une fois, gardés ensuite. */
export function MachineFields({ exercise, load, settings }: { exercise: Exercise; load?: Load; settings: string }) {
  const step = load?.step
  const [other, setOther] = useState(step !== undefined && !STEPS.some(([value]) => value === step))
  const [text, setText] = useState(settings)
  if (!hasSettings(exercise)) return null
  return (
    <>
      <p>
        Un cran, c’est l’écart entre deux poids de la machine. Si elle affiche 10, 15, 20, ses crans sont de 5 kg. À la maison, ou
        si tu ne sais pas, laisse vide.
      </p>
      <Choices
        label="Crans de la machine"
        options={STEPS}
        selected={other ? [0] : step !== undefined ? [step] : []}
        onToggle={(value) => {
          setOther(value === 0)
          if (value !== 0) void saveLoad(db, exercise.id, { step: value === step ? undefined : value })
        }}
      />
      {other && (
        <Stepper
          label="Écart entre deux poids (kg)"
          value={step}
          step={0.5}
          onChange={(value) => void saveLoad(db, exercise.id, { step: value || undefined })}
        />
      )}
      <Field
        label="Réglage du siège, du dossier… (facultatif)"
        placeholder="siège 4"
        autoComplete="off"
        value={text}
        onChange={(event) => {
          setText(event.target.value)
          void saveLoad(db, exercise.id, { settings: event.target.value.trim() })
        }}
      />
    </>
  )
}

/** Saisie directe, sans soulever quoi que ce soit. */
function Known({ exercise, load, bodyWeightKg, onBack, onFound }: {
  exercise: Exercise
  load?: Load
  bodyWeightKg?: number
  onBack: () => void
  onFound: (found: FoundLoad) => void
}) {
  const [mode, setMode] = useState<'serie' | 'max'>('serie')
  const [weightKg, setWeightKg] = useState<number>()
  const [reps, setReps] = useState<number | undefined>(10)
  const step = stepOf(exercise, load)
  const valid = weightKg !== undefined && (weightKg > 0 || isAssisted(exercise.id)) && (mode === 'max' || !!reps)
  const found = valid ? loadFromKnown(exercise, { weightKg, reps: mode === 'max' ? 1 : reps! }, step, bodyWeightKg) : undefined
  return (
    <>
      <Choices
        segmented
        label="Ce que tu connais"
        options={[['serie', 'Poids et répétitions'], ['max', 'Mon maximum']]}
        selected={[mode]}
        onToggle={setMode}
      />
      <p>
        {mode === 'serie'
          ? 'Le poids que tu prends d’habitude, et combien de répétitions propres tu fais avec.'
          : 'Le plus lourd que tu as déjà soulevé une fois. Ne le teste pas maintenant : si tu ne sais pas, reviens et fais l’essai léger.'}
      </p>
      {found && (
        <Card title={`Ta charge de travail : ${amountOf(exercise, found.weightKg)}`}>
          <p>
            C’est le poids que le coach te donnera : un peu plus léger que ce que tu peux faire, pour tenir plusieurs séries propres.
            {mode === 'serie' && ` Tu pourrais sans doute soulever ${formatKg(found.maxKg)} une seule fois : c’est un repère, ne l’essaie pas.`}
          </p>
        </Card>
      )}
      <div className="dock">
        <div className="tiles">
          <Stepper tile label={weightLabel(exercise)} value={weightKg} step={step} onChange={setWeightKg} />
          {mode === 'serie' && (
            <Stepper tile label="Répétitions" value={reps} step={1} onChange={(value) => setReps(value && Math.round(value))} />
          )}
        </div>
        <div className="split">
          <button type="button" className="secondary" onClick={onBack}>Retour</button>
          <button type="button" className="primary" disabled={!found} onClick={() => onFound(found!)}>Garder cette charge</button>
        </div>
      </div>
    </>
  )
}

/**
 * Trouve la charge de départ d'un exercice : saisie directe, ou séries d'essai très légères.
 * Les essais sont enregistrés au fur et à mesure : on peut quitter et reprendre à tout moment.
 */
export function Calibrate({ exercise, load, settings, bodyWeightKg, doneLabel, known = false, onFound, onSkip, onReplace }: {
  exercise: Exercise
  load?: Load
  settings: string
  bodyWeightKg?: number
  doneLabel: string
  /** Ouvre directement la saisie d'une charge connue. */
  known?: boolean
  /** `last` : dernière série d'essai, absente si la charge a été saisie. */
  onFound: (found: FoundLoad, last?: Trial) => void
  onSkip: () => void
  onReplace?: () => void
}) {
  const trials = load?.trials ?? []
  const step = stepOf(exercise, load)
  const result = nextTrial(exercise, trials, step, bodyWeightKg, load?.guessKg)
  const last = trials.at(-1)
  const [view, setView] = useState<'place' | 'known' | 'trial'>(known ? 'known' : last ? 'trial' : 'place')
  const [sheets, setSheets] = useState<string[]>([])
  // Poids réellement pris, si celui proposé n'existe pas.
  const [actual, setActual] = useState<number>()
  const [rest, setRest] = useState<{ endsAt: number; seconds: number }>()

  const setTrials = (next: Trial[]) => {
    setActual(undefined)
    void saveLoad(db, exercise.id, { trials: next })
  }
  const answer = (weightKg: number, feeling: Feeling) => {
    unlockSound()
    const next = [...trials, { weightKg, feeling }]
    setTrials(next)
    if ('next' in nextTrial(exercise, next, step, bodyWeightKg, load?.guessKg)) {
      setRest({ endsAt: Date.now() + TRIAL_REST_SECONDS * 1000, seconds: TRIAL_REST_SECONDS })
    }
    window.scrollTo(0, 0)
  }

  const timer = rest && (
    <RestTimer
      {...rest}
      onAdjust={(delta) => setRest({ endsAt: rest.endsAt + delta * 1000, seconds: Math.max(1, rest.seconds + delta) })}
      onClose={() => setRest(undefined)}
    />
  )
  if (sheets.length > 0) {
    return (
      <>
        {timer}
        <ExerciseSheet
          exercise={EXERCISE_BY_ID.get(sheets.at(-1)!)!}
          onOpen={(id) => setSheets([...sheets, id])}
          onBack={() => setSheets(sheets.slice(0, -1))}
        />
      </>
    )
  }

  const undo = last && (
    <button
      type="button"
      className="link"
      onClick={() => {
        setRest(undefined)
        setTrials(trials.slice(0, -1))
      }}
    >
      Annuler ma dernière réponse
    </button>
  )
  let body: ReactNode
  if (view === 'place') {
    body = (
      <>
        <Card title="1. Installe-toi">
          <p>{exercise.setup}</p>
          <MachineFields exercise={exercise} load={load} settings={settings} />
        </Card>
        <Card title="2. Répète le geste, sans charge ou presque">
          <ol>
            {exercise.steps.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ol>
          {exercise.cautions.map((caution) => (
            <p key={caution} className="warning">{caution}.</p>
          ))}
        </Card>
        <div className="dock">
          <button type="button" className="primary spaced" onClick={() => { setView('trial'); window.scrollTo(0, 0) }}>
            Trouver ma charge
          </button>
          <div className="split even">
            <button type="button" className="secondary" onClick={() => { setView('known'); window.scrollTo(0, 0) }}>
              Je la connais déjà
            </button>
            <button type="button" className="secondary" onClick={onSkip}>Passer</button>
          </div>
        </div>
      </>
    )
  } else if (view === 'known') {
    body = <Known exercise={exercise} load={load} bodyWeightKg={bodyWeightKg} onBack={known ? onSkip : () => setView('place')} onFound={onFound} />
  } else if ('found' in result) {
    const { weightKg, maxKg } = result.found
    body = (
      <>
        <Card title={`Ta charge de départ : ${amountOf(exercise, weightKg)}`} className="found">
          <p>
            {last!.feeling === 'dur'
              ? weightKg === last!.weightKg
                ? 'C’est la plus petite charge possible : on commence là, avec moins de répétitions s’il le faut.'
                : 'C’était ta limite : on part un cran en dessous, pour un geste propre.'
              : last!.feeling === 'correct'
                ? 'Tu gardes un peu de réserve : c’est exactement ce qu’il faut.'
                : 'On s’arrête là pour les essais. Si c’est encore facile, je monterai dès la prochaine séance.'}
          </p>
          <p>Maximum estimé, le poids que tu pourrais soulever une seule fois : {formatKg(maxKg)}. C’est un repère, jamais une charge à essayer.</p>
        </Card>
        {undo}
        <div className="dock">
          <button type="button" className="primary" onClick={() => onFound(result.found, last)}>{doneLabel}</button>
        </div>
      </>
    )
  } else {
    const weightKg = actual ?? result.next
    body = (
      <>
        <div className="target">
          <p>
            <strong>
              {rest && 'Repose-toi jusqu’au signal. '}
              {trialInstruction(exercise, result.next)}
            </strong>
          </p>
          <p>
            Essai {trials.length + 1} sur {MAX_TRIALS} au plus.{' '}
            {last?.feeling === 'dur'
              ? 'C’était trop lourd : on baisse nettement.'
              : last
                ? 'C’était facile : on monte.'
                : load?.guessKg !== undefined
                  ? 'On vérifie ton estimation. Bouge lentement et arrête-toi si tu as mal.'
                  : 'C’est très léger exprès. Bouge lentement et arrête-toi si tu as mal.'}
          </p>
        </div>
        {last ? undo : (
          <button type="button" className="link" onClick={() => setView('place')}>Revoir l’installation</button>
        )}
        <div className="dock">
          <Stepper
            label={`${weightLabel(exercise)} : corrige si ce poids n’existe pas`}
            value={weightKg}
            step={step}
            onChange={(value) => value !== undefined && setActual(value)}
          />
          <h2>Série finie ? {reserveQuestion(exercise)}</h2>
          <FeelingChoice reserve onSelect={(feeling) => answer(weightKg, feeling)} />
          <p className="hint">Pas pu finir les 10 ? Réponds « 0 ou 1 ».</p>
        </div>
      </>
    )
  }
  return (
    <>
      {timer}
      <div className="exercise-head">
        <MuscleMap exercise={exercise} small />
        <h1 className="exercise">{exercise.name}</h1>
      </div>
      <div className="tools">
        <button type="button" onClick={() => setSheets([exercise.id])}>Fiche</button>
        {onReplace && <button type="button" onClick={onReplace}>Remplacer</button>}
      </div>
      {body}
    </>
  )
}
