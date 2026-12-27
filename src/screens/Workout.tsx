import { useLiveQuery } from 'dexie-react-hooks'
import { useLayoutEffect, useMemo, useState } from 'react'
import { beep, unlockSound } from '../components/beep'
import { exerciseName } from '../components/Motivation'
import { celebratedIds, Rewards, sessionRewards } from '../components/Rewards'
import { Field } from '../components/form'
import { ExerciseSheet } from '../components/ExerciseSheet'
import { RestTimer } from '../components/RestTimer'
import { Card, Screen } from '../components/Screen'
import { Stepper } from '../components/Stepper'
import { useNow } from '../components/useNow'
import { useWakeLock } from '../components/useWakeLock'
import { EXERCISE_BY_ID } from '../data/exercises'
import { db, type Session } from '../db/db'
import { markCelebrated } from '../db/game'
import { loadPlan } from '../db/program'
import { latestWeight } from '../db/tracking'
import { discardSession, finishedSessions, finishSession, updateSession } from '../db/workout'
import { elapsedSeconds, formatDuration } from '../engines/clock'
import { formatDate, toIsoDate } from '../engines/dates'
import { EQUIPMENT, type Exercise } from '../engines/exercises'
import { describeSets, WARMUP_MINUTES } from '../engines/program'
import { sessionAfter } from '../engines/schedule'
import { XP, type GameData } from '../engines/game'
import { calibrationReason, hasSettings, setInstruction, warmupInstruction } from '../engines/guide'
import { formatKg, nextIncreases, prescribe, rateLastSet, suggestSet, type Target } from '../engines/progression'
import {
  exerciseHistory,
  FEELINGS,
  isAssisted,
  isExerciseOver,
  lastSettings,
  logSet,
  nextExercise,
  replaceExercise,
  summarize,
  undoSet,
  usesWeight,
  victory,
  weightStep,
  type ExerciseLog,
  type Feeling,
  type SetLog,
  type Workout as WorkoutState,
} from '../engines/workout'

function describeSet(set: SetLog, exercise: Exercise): string {
  const reps = exercise.measure === 'time' ? `${set.reps} s` : `${set.reps} rép.`
  return set.weightKg === undefined ? reps : `${formatKg(set.weightKg)} × ${reps}`
}

type Change = (change: (workout: WorkoutState) => WorkoutState) => void

/** Chrono montant : démarre sur appui, se calcule depuis l'heure de départ. */
function Stopwatch({ onStop, label }: { label: string; onStop?: (seconds: number) => void }) {
  const [start, setStart] = useState<number | null>(null)
  const now = useNow(start !== null)
  if (start === null) {
    return (
      <button type="button" className="secondary" onClick={() => setStart(Date.now())}>
        {label}
      </button>
    )
  }
  const seconds = elapsedSeconds(start, now)
  return (
    <button
      type="button"
      className="secondary"
      onClick={() => {
        setStart(null)
        onStop?.(seconds)
      }}
    >
      Arrêter à <span role="timer">{formatDuration(seconds)}</span>
    </button>
  )
}

/** Repère concret pour répondre sans hésiter : ce qu'il restait en réserve. */
const RESERVE: Record<Feeling, string> = { facile: '5 ou plus', correct: '2 à 4', dur: '0 ou 1' }

function FeelingChoice({ value, onSelect, reserve = false }: {
  value?: Feeling
  onSelect: (feeling: Feeling) => void
  reserve?: boolean
}) {
  return (
    <div className="trio">
      {FEELINGS.map(([feeling, text]) => (
        <button key={feeling} type="button" aria-pressed={value === feeling} onClick={() => onSelect(feeling)}>
          {reserve && <strong>{RESERVE[feeling]}</strong>}
          {text}
        </button>
      ))}
    </div>
  )
}

const reserveQuestion = (exercise: Exercise) =>
  exercise.measure === 'time'
    ? 'Tu aurais pu tenir encore ?'
    : 'Combien de répétitions propres aurais-tu pu faire en plus ?'

/** Avant la première série : se placer, comprendre le geste, noter les réglages. */
function Setup({ exercise, settings, onReady, onSkip }: {
  exercise: Exercise
  settings: string
  onReady: (settings: string) => void
  onSkip: () => void
}) {
  const [text, setText] = useState(settings)
  return (
    <>
      <Card title="1. Installe-toi">
        <p>{exercise.setup}</p>
        <p>Un doute sur un réglage, ou machine introuvable ? Demande à l’accueil. Elle est prise ? Touche « Remplacer ».</p>
      </Card>
      <Card title={usesWeight(exercise) ? '2. Répète le geste, sans charge ou presque' : '2. Le geste'}>
        <ol>
          {exercise.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
        {exercise.cautions.map((caution) => (
          <p key={caution} className="warning">{caution}.</p>
        ))}
      </Card>
      {hasSettings(exercise) && (
        <Card title="3. Note tes réglages">
          <Field
            label="Numéro du siège, du dossier…"
            placeholder="siège 4"
            autoComplete="off"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <p>Facultatif. Je te les redonnerai la prochaine fois.</p>
        </Card>
      )}
      <div className="dock">
        <div className="split">
          <button type="button" className="secondary" onClick={onSkip}>Passer</button>
          <button type="button" className="primary" onClick={() => onReady(text.trim())}>Je suis en place</button>
        </div>
      </div>
    </>
  )
}

function CurrentExercise({ session, index, history, settings, target, change, onNext, onSheet, onReplace }: {
  session: Session
  index: number
  history: SetLog[][]
  settings: string
  target: Target
  change: Change
  onNext: () => void
  onSheet: () => void
  onReplace: () => void
}) {
  const entry = session.exercises[index]
  const exercise = EXERCISE_BY_ID.get(entry.exerciseId)!
  const loaded = usesWeight(exercise)
  const assisted = isAssisted(exercise.id)
  const [draft, setDraft] = useState(() => suggestSet(exercise, entry, target))
  const [missing, setMissing] = useState(false)
  const over = entry.done.length >= entry.sets
  const last = history.at(-1)
  const [placing, setPlacing] = useState(!last && entry.done.length === 0)
  const previousSet = entry.done.at(-1)
  // Recherche de la charge de départ : le ressenti de chaque série décide de la suivante.
  const calibrating = loaded && target.kind === 'calibration'
  const rate = (feeling: Feeling) => {
    const done = entry.done.with(-1, { ...entry.done.at(-1)!, feeling })
    change((workout) => rateLastSet(workout, index, feeling))
    setDraft(suggestSet(exercise, { ...entry, done }, target))
  }

  const validate = () => {
    unlockSound()
    if (loaded && draft.weightKg === undefined) return setMissing(true)
    const set: SetLog = { reps: draft.reps, at: Date.now(), ...(loaded && { weightKg: draft.weightKg }) }
    change((workout) => logSet(workout, index, set))
    setDraft(suggestSet(exercise, { ...entry, done: [...entry.done, set] }, target))
  }
  // Tant qu'on cherche la charge, la réponse est nécessaire pour proposer la suivante.
  const asking = !over && calibrating && previousSet !== undefined && previousSet.feeling === undefined
  const next = suggestSet(exercise, entry, target)
  const skip = () => {
    change((workout) => ({
      ...workout,
      exercises: workout.exercises.map((e, i) => (i === index ? { ...e, skipped: true } : e)),
    }))
    onNext()
  }
  const tools = (
    <div className="split even tools">
      <button type="button" className="secondary" onClick={onSheet}>Voir la fiche</button>
      <button type="button" className="secondary" onClick={onReplace} disabled={over}>Remplacer</button>
    </div>

  )
  const latest = entry.done.length > 0 ? victory(entry.done, entry.done.length - 1, history, assisted) : null
  const weightLabel = assisted ? 'Aide (kg)' : exercise.singleDumbbell ? 'Haltère (kg)' : exercise.equipment === 'halteres' ? 'Kg par haltère' : 'Charge (kg)'

  return (
    <>
      <h1 className="exercise">{exercise.name}</h1>
      <p className="workout-meta">
        {EQUIPMENT[exercise.equipment]} · {describeSets(entry, exercise.measure)}
        {exercise.perSide && ' par côté'}
        {last && (
          <>
            <br />
            La dernière fois : {last.map((set) => describeSet(set, exercise)).join(', ')}
          </>
        )}
      </p>
      {placing ? (
        <>
        {tools}
        <Setup
          exercise={exercise}
          settings={settings}
          onReady={(text) => {
            if (text !== settings) {
              change((workout) => ({
                ...workout,
                exercises: workout.exercises.map((e, i) => (i === index ? { ...e, settings: text } : e)),
              }))
            }
            setPlacing(false)
            window.scrollTo(0, 0)
          }}
          onSkip={skip}
        />
        </>
      ) : (
      <>
      {hasSettings(exercise) && entry.done.length === 0 && (
        <button type="button" className="link" onClick={() => setPlacing(true)}>
          {settings ? `Tes réglages : ${settings}` : 'Noter mes réglages'}
        </button>
      )}
      {over ? (
        <Card title={`Dernière série : ${reserveQuestion(exercise).toLowerCase()}`}>
          <FeelingChoice
            reserve={exercise.measure === 'reps'}
            value={entry.feeling}
            onSelect={(feeling) => {
              change((workout) => ({
                ...workout,
                exercises: workout.exercises.map((e, i) => (i === index ? { ...e, feeling } : e)),
              }))
              onNext()
            }}
          />
        </Card>
      ) : (
        <>
          {asking ? (
            <Card title={reserveQuestion(exercise)}>
              <FeelingChoice reserve onSelect={rate} />
              <p className="hint">Réponds franchement : c’est ce qui règle la charge suivante.</p>
            </Card>
          ) : (
            <div className="target">
              <p>
                <strong>
                  {previousSet && 'Repose-toi jusqu’au signal. '}
                  {setInstruction(exercise, next)}
                </strong>
              </p>
              <p>
                {!previousSet
                  ? target.message
                  : calibrating && calibrationReason(exercise, previousSet, next.weightKg ?? 0, entry.range[0])}
              </p>
              {!last && !previousSet && (
                <p>
                  {loaded && 'Si ce poids n’existe pas, prends le plus proche et corrige-le en bas. '}
                  Bouge lentement et arrête-toi si le geste se dégrade ou si tu as mal. Ensuite, indique ce que tu as vraiment
                  fait et valide.
                </p>
              )}
            </div>
          )}
          {exercise.measure === 'time' && (
            <Stopwatch label="Chronométrer" onStop={(seconds) => setDraft({ ...draft, reps: seconds })} />
          )}
          {missing && <p className="warning" role="alert">Indique la charge avant de valider.</p>}
        </>
      )}
      <ol className="sets" aria-label="Séries">
        {Array.from({ length: entry.sets }, (_, i) => {
          const set = entry.done[i]
          const win = set ? victory(entry.done, i, history, assisted) : null
          return (
            <li key={i} className={set ? 'done' : i === entry.done.length ? 'current' : ''}>
              <span>Série {i + 1}</span>
              <span>
                {set ? `✓ ${describeSet(set, exercise)}` : 'à faire'}
                {win === 'record' && <b> ★ Record</b>}
                {win === 'progress' && <b> ▲ Mieux</b>}
              </span>
            </li>
          )
        })}
      </ol>
      {entry.done.length > 0 && (
        <p key={entry.done.length} className="xp-gain">+{XP.set} XP</p>
      )}
      {latest && (
        <p className="victory" role="status">
          {latest === 'record' ? 'Nouveau record personnel !' : 'Mieux que la dernière fois !'}
        </p>
      )}
      {entry.done.length > 0 && (
        <button
          type="button"
          className="link"
          onClick={() => {
            change((workout) => undoSet(workout, index))
            setDraft(entry.done.at(-1)!)
          }}
        >
          Annuler la dernière série
        </button>
      )}

      {tools}
      {!asking && !(over && calibrating) && (
      <div className="dock">
        {over ? (
          <button type="button" className="primary" onClick={onNext}>Continuer</button>
        ) : (
          <>
          {loaded && (
            <Stepper
              label={weightLabel}
              value={draft.weightKg}
              step={weightStep(exercise)}
              onChange={(weightKg) => {
                setMissing(false)
                setDraft({ ...draft, weightKg })
              }}
            />
          )}
          <Stepper
            label={exercise.measure === 'time' ? 'Secondes' : 'Répétitions'}
            value={draft.reps}
            step={exercise.measure === 'time' ? 5 : 1}
            onChange={(reps) => setDraft({ ...draft, reps: Math.round(reps ?? 0) })}
          />
          <div className="split">
            <button
              type="button"
              className="secondary"
              onClick={skip}
            >
              Passer
            </button>
            <button type="button" className="primary" onClick={validate} disabled={draft.reps === 0}>
              Valider la série {entry.done.length + 1}
            </button>
          </div>
          </>
        )}
      </div>
      )}
      </>
      )}
    </>
  )
}

/** Remplacements de la fiche compatibles avec le matériel et les zones sensibles, pas déjà dans la séance. */
function Replace({ session, index, onPick, onBack }: {
  session: Session
  index: number
  onPick: (exercise: Exercise) => void
  onBack: () => void
}) {
  const profile = useLiveQuery(async () => (await loadPlan(db, toIsoDate(new Date())))?.profile ?? null)
  const current = EXERCISE_BY_ID.get(session.exercises[index].exerciseId)!
  if (profile === undefined) return null
  const used = new Set(session.exercises.map((e) => e.exerciseId))
  const options = current.substitutes
    .map((id) => EXERCISE_BY_ID.get(id)!)
    .filter(
      (e) =>
        !used.has(e.id) &&
        (!profile ||
          ((e.equipment === 'poids-du-corps' || profile.equipment.includes(e.equipment)) &&
            !e.contraindications.some((c) => profile.constraints.includes(c)))),
    )
  return (
    <Screen title="Remplacer">
      <p>À la place de « {current.name} » :</p>
      {options.map((exercise) => (
        <button key={exercise.id} type="button" className="row" onClick={() => onPick(exercise)}>
          {exercise.name}
          <small>{EQUIPMENT[exercise.equipment]}</small>
        </button>
      ))}
      {options.length === 0 && <p>Aucun remplacement disponible : passe cet exercice et reviens-y plus tard.</p>}
      <div className="dock">
        <button type="button" className="primary" onClick={onBack}>Retour</button>
      </div>
    </Screen>
  )
}

function Cardio({ cardio, change }: { cardio: NonNullable<WorkoutState['cardio']>; change: Change }) {
  const [minutes, setMinutes] = useState<number | undefined>(cardio.minutes)
  return (
    <>
      <h1>{EXERCISE_BY_ID.get(cardio.exerciseId)!.name}</h1>
      <p>{cardio.minutes} minutes, à un rythme où tu peux encore parler.</p>
      <Stopwatch label="Lancer le chrono" onStop={(seconds) => setMinutes(Math.max(1, Math.round(seconds / 60)))} />
      <Stepper label="Minutes faites" value={minutes} step={1} onChange={setMinutes} />
      <div className="dock">
        <div className="split">
          <button type="button" className="secondary" onClick={() => change(({ cardio: _, ...workout }) => workout)}>
            Passer
          </button>
          <button
            type="button"
            className="primary"
            disabled={!minutes}
            onClick={() => change((workout) => ({ ...workout, cardio: { ...cardio, minutes: minutes!, done: true } }))}
          >
            Cardio fait
          </button>
        </div>
      </div>
    </>
  )
}

/** Charges qui montent la prochaine fois : la récompense de la séance. */
function NextIncreases({ session, previous }: { session: Session; previous: Session[] }) {
  const increases = nextIncreases(session, previous, EXERCISE_BY_ID)
  if (increases.length === 0) return null
  return (
    <Card title="▲ La prochaine fois, tu montes">
      <ul>
        {increases.map(({ exerciseId, target }) => (
          <li key={exerciseId}>
            {EXERCISE_BY_ID.get(exerciseId)!.name} : {formatKg(target.weightKg!)}
            {isAssisted(exerciseId) && ' d’aide'}
          </li>
        ))}
      </ul>
    </Card>
  )
}

function Finish({ session, previous, gameData, onBack, onClose }: {
  session: Session
  previous: Session[]
  gameData?: GameData
  onBack: () => void
  onClose: () => void
}) {
  const [feeling, setFeeling] = useState<Feeling>()
  const [calories, setCalories] = useState<number>()
  // Replié : l'app est complète sans montre.
  const [withCalories, setWithCalories] = useState(false)
  const [now] = useState(() => Date.now())
  const summary = summarize(session, previous, now)
  const rewards = useMemo(() => gameData && sessionRewards(gameData, session, now), [gameData, session, now])
  const next = useLiveQuery(async () => {
    const plan = await loadPlan(db, session.date)
    const planned = plan && sessionAfter([...plan.missed, ...plan.upcoming], session, plan.profile.trainingDays)
    if (!planned) return undefined
    const { name } = plan.program.templates.find((t) => t.key === planned.templateKey)!
    return { date: planned.date, name, late: planned.date < session.date }
  }, [session.date, session.plannedSessionId])

  return (
    <Screen title="Séance terminée">
      <Card title="Bravo, c’est fait">
        <p>
          {Math.max(1, Math.round(summary.seconds / 60))} minutes · {summary.sets} séries
          {summary.volumeKg > 0 && ` · ${summary.volumeKg.toLocaleString('fr-FR')} kg soulevés`}
          {session.cardio?.done && ` · ${session.cardio.minutes} min de cardio`}
        </p>
      </Card>
      {rewards && <Rewards rewards={rewards} nameOf={exerciseName} />}
      {summary.records.length > 0 && (
        <Card title="★ Tes records">
          <ul>
            {summary.records.map(({ exerciseId, set }) => {
              const exercise = EXERCISE_BY_ID.get(exerciseId)!
              return (
                <li key={exerciseId}>
                  {exercise.name} : {describeSet(set, exercise)}
                </li>
              )
            })}
          </ul>
        </Card>
      )}
      <NextIncreases session={session} previous={previous} />
      <Card title="Comment était la séance ?">
        <FeelingChoice value={feeling} onSelect={setFeeling} />
      </Card>
      {withCalories ? (
        <Stepper label="Calories de la montre" value={calories} step={10} onChange={setCalories} />
      ) : (
        <button type="button" className="link" onClick={() => setWithCalories(true)}>
          Tu portes une montre ? Ajouter les calories
        </button>
      )}
      {next && (
        <p className="sentence">
          {next.late ? `Encore à rattraper : ${next.name}.` : `Prochaine séance : ${formatDate(next.date)}, ${next.name}.`}
        </p>
      )}
      <div className="dock">
        <div className="split">
          <button type="button" className="secondary" onClick={onBack}>Retour</button>
          <button
            type="button"
            className="primary"
            onClick={() =>
              void finishSession(db, session.id, now, {
                ...(feeling && { feeling }),
                ...(calories !== undefined && { calories }),
              })
                .then(() => rewards && markCelebrated(db, celebratedIds(rewards), session.date))
                .then(onClose)
            }
          >
            Enregistrer
          </button>
        </div>
      </div>
    </Screen>
  )
}

type View = 'auto' | 'list' | 'sheet' | 'replace' | 'finish'

function Running({ session, previous, gameData, bodyWeightKg, onClose }: {
  session: Session
  previous: Session[]
  gameData?: GameData
  bodyWeightKg?: number
  onClose: () => void
}) {
  const [view, setView] = useState<View>('auto')
  const [index, setIndex] = useState(() => nextExercise(session.exercises))
  const [sheet, setSheet] = useState<string[]>([])
  const [confirmStop, setConfirmStop] = useState(false)
  const wakeLock = useWakeLock(true)
  const now = useNow()

  const change: Change = (update) => void updateSession(db, session.id, update)
  const goNext = () => {
    // On quitte l'exercice actuel : il ne doit pas être reproposé, même avant la mise à jour de la base.
    const rest = session.exercises.map((e, i) => (i === index ? { ...e, skipped: true } : e))
    setIndex(nextExercise(rest, index ?? -1))
  }
  const entry = index === null ? undefined : session.exercises[index]
  const targetOf = (item: ExerciseLog) =>
    prescribe(EXERCISE_BY_ID.get(item.exerciseId)!, item, {
      sessions: previous,
      date: session.date,
      deload: session.deload,
      bodyWeightKg,
    })
  const done = session.exercises.reduce((total, e) => total + e.done.length, 0)
  const cardioLeft = session.cardio && !session.cardio.done

  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [view, index, sheet])

  const rest = session.rest && (
    <RestTimer
      endsAt={session.rest.endsAt}
      seconds={session.rest.seconds}
      onAdjust={(delta) =>
        change((workout) =>
          workout.rest
            ? { ...workout, rest: { endsAt: workout.rest.endsAt + delta * 1000, seconds: Math.max(1, workout.rest.seconds + delta) } }
            : workout,
        )
      }
      onClose={() => change(({ rest: _, ...workout }) => workout)}
    />
  )

  if (view === 'sheet' && sheet.length > 0) {
    return (
      <>
        {rest}
        <ExerciseSheet
          exercise={EXERCISE_BY_ID.get(sheet[sheet.length - 1])!}
          onOpen={(id) => setSheet([...sheet, id])}
          onBack={() => {
            if (sheet.length === 1) setView('auto')
            setSheet(sheet.slice(0, -1))
          }}
        />
      </>
    )
  }
  if (view === 'replace' && index !== null && entry) {
    return (
      <>
        {rest}
        <Replace
          session={session}
          index={index}
          onBack={() => setView('auto')}
          onPick={(exercise) => {
            const before = EXERCISE_BY_ID.get(entry.exerciseId)!.measure
            change((workout) => replaceExercise(workout, index, exercise, before))
            // Les séries faites restent sur l'ancien exercice, placé juste avant le nouveau.
            if (entry.done.length > 0) setIndex(index + 1)
            setView('auto')
          }}
        />
      </>
    )
  }
  if (view === 'finish') return <Finish session={session} previous={previous} gameData={gameData} onBack={() => setView('list')} onClose={onClose} />

  const header = (
    <header className="workout-head">
      <button type="button" onClick={onClose}>Quitter</button>
      <span aria-label="Durée de la séance">{formatDuration(elapsedSeconds(session.startedAt, now))}</span>
      <button type="button" onClick={() => setView(view === 'list' ? 'auto' : 'list')}>
        {view === 'list' ? 'Fermer' : 'Déroulé'}
      </button>
    </header>
  )

  if (view === 'list' || (index === null && !cardioLeft)) {
    return (
      <>
        {header}
        {rest}
        <Screen title={session.name}>
          {session.exercises.map((item, i) => (
            <button
              key={i}
              type="button"
              className="row"
              onClick={() => {
                if (item.skipped) {
                  change((workout) => ({
                    ...workout,
                    exercises: workout.exercises.map((e, j) => (j === i ? { ...e, skipped: false } : e)),
                  }))
                }
                setIndex(i)
                setView('auto')
              }}
            >
              {EXERCISE_BY_ID.get(item.exerciseId)!.name}
              <small className={isExerciseOver(item) ? 'dose' : ''}>
                {item.done.length} / {item.sets} séries{item.skipped && ' · passé'}
              </small>
            </button>
          ))}
          {session.cardio && <p>Cardio : {session.cardio.done ? 'fait' : 'à la fin'}.</p>}
          {done === 0 && (
            <button
              type="button"
              className="link"
              onClick={() => {
                if (!confirmStop) return setConfirmStop(true)
                void discardSession(db, session.id).then(onClose)
              }}
            >
              {confirmStop ? 'Toucher encore pour annuler la séance' : 'Annuler la séance'}
            </button>
          )}
          <div className="dock">
            <button type="button" className="primary" onClick={() => setView('finish')} disabled={done === 0}>
              Terminer la séance
            </button>
          </div>
        </Screen>
      </>
    )
  }

  return (
    <>
      {header}
      {wakeLock === 'refused' || wakeLock === 'unsupported' ? (
        <p className="warning">L’écran peut se mettre en veille : le chrono restera juste.</p>
      ) : null}
      {rest}
      {!session.warmupDone ? (
        <>
          <h1>Échauffement</h1>
          {session.boss && <p className="target">Boss de fin de bloc : bats au moins un record, avec un geste propre, et il est vaincu.</p>}
          {previous.length === 0 && (
            <Card title="Ta première séance">
              <p>
                Le but n’est pas de forcer, mais de trouver tes charges. Je te dis quoi faire à chaque étape : tu fais la série, tu
                notes ce que tu as fait, tu réponds à une question, et je règle la suite.
              </p>
            </Card>
          )}
          <ol className="steps">
            <li>Prends ta bouteille d’eau et une serviette, puis va sur un tapis ou un vélo.</li>
            <li>
              {WARMUP_MINUTES} minutes tranquilles : tapis à plat à 5 km/h, ou vélo à faible résistance. Tu dois pouvoir parler
              sans perdre ton souffle.
            </li>
            {entry && (
              <li>
                Va à ton premier exercice : {EXERCISE_BY_ID.get(entry.exerciseId)!.name}.{' '}
                {warmupInstruction(
                  EXERCISE_BY_ID.get(entry.exerciseId)!,
                  targetOf(entry),
                  exerciseHistory(previous, entry.exerciseId).length === 0,
                )}
              </li>
            )}
          </ol>
          <p>Le signal de fin de repos suit le mode silencieux de ton iPhone : active la sonnerie pour l’entendre.</p>
          <Stopwatch label="Lancer le chrono" />
          <div className="dock">
            <button
              type="button"
              className="primary"
              onClick={() => {
                unlockSound()
                beep()
                change((workout) => ({ ...workout, warmupDone: true }))
              }}
            >
              Échauffement fait
            </button>
          </div>
        </>
      ) : index !== null && entry ? (
        <CurrentExercise
          key={`${index}-${entry.exerciseId}`}
          session={session}
          index={index}
          history={exerciseHistory(previous, entry.exerciseId)}
          settings={lastSettings([...previous, session], entry.exerciseId)}
          target={targetOf(entry)}
          change={change}
          onNext={goNext}
          onSheet={() => {
            setSheet([entry.exerciseId])
            setView('sheet')
          }}
          onReplace={() => setView('replace')}
        />
      ) : (
        <Cardio cardio={session.cardio!} change={change} />
      )}
    </>
  )
}

export function Workout({ gameData, onClose }: { gameData?: GameData; onClose: () => void }) {
  const data = useLiveQuery(async () => {
    const last = await db.sessions.orderBy('id').last()
    return {
      session: last && last.endedAt === undefined ? last : null,
      previous: await finishedSessions(db),
      bodyWeightKg: await latestWeight(db),
    }
  })
  if (!data?.session) return null
  return <Running session={data.session} previous={data.previous} gameData={gameData} bodyWeightKg={data.bodyWeightKg} onClose={onClose} />
}
