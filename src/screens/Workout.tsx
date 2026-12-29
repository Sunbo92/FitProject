import { useLiveQuery } from 'dexie-react-hooks'
import { useLayoutEffect, useMemo, useState } from 'react'
import { beep, unlockSound } from '../components/beep'
import { exerciseName } from '../components/Motivation'
import { celebratedIds, Rewards, sessionRewards } from '../components/Rewards'
import { FeelingChoice, reserveQuestion } from '../components/FeelingChoice'
import { Field } from '../components/form'
import { ExerciseSheet } from '../components/ExerciseSheet'
import { MuscleMap } from '../components/MuscleMap'
import { RestTimer } from '../components/RestTimer'
import { Calibrate, weightLabel } from '../components/Calibrate'
import { ConfirmButton } from '../components/ConfirmButton'
import { Card, Screen } from '../components/Screen'
import { Stepper } from '../components/Stepper'
import { Voyage } from '../components/Voyage'
import { useNow } from '../components/useNow'
import { useWakeLock } from '../components/useWakeLock'
import { EXERCISE_BY_ID } from '../data/exercises'
import { db, type Session } from '../db/db'
import { markCelebrated } from '../db/game'
import { saveLoad, setStartingLoad } from '../db/loads'
import { loadPlan } from '../db/program'
import { latestWeight } from '../db/tracking'
import { discardSession, finishedSessions, finishSession, updateSession } from '../db/workout'
import { elapsedSeconds, formatDuration } from '../engines/clock'
import { formatDate, toIsoDate } from '../engines/dates'
import { EQUIPMENT, type Exercise } from '../engines/exercises'
import { describeSession, describeSets, WARMUP_MINUTES } from '../engines/program'
import { sessionAfter } from '../engines/schedule'
import { RANKS, XP, type GameData } from '../engines/game'
import { hasSettings, loadInstruction, setInstruction, warmupInstruction } from '../engines/guide'
import { approachSets, stepOf, TRIAL_REPS, type Load } from '../engines/loads'
import { formatKg, nextIncreases, prescribe, adaptSet, type Target } from '../engines/progression'
import {
  exerciseHistory,
  isAssisted,
  approachStep,
  isExerciseOver,
  logApproach,
  lastSetIndex,
  lastSettings,
  logSet,
  nextExercise,
  replaceExercise,
  stepBack,
  summarize,
  undoSet,
  usesWeight,
  victory,
  type ExerciseLog,
  type Feeling,
  type SetLog,
  type Workout as WorkoutState,
} from '../engines/workout'

function describeSet(set: SetLog, exercise: Exercise): string {
  const reps = exercise.measure === 'time' ? `${set.reps} s` : `${set.reps} rép.`
  return set.weightKg === undefined ? reps : `${formatKg(set.weightKg)} × ${reps}`
}

/** « 40 kg × 12, 12, 10 rép. » quand la charge n'a pas changé, sinon chaque série en entier. */
function describeSetsDone(sets: SetLog[], exercise: Exercise): string {
  const [{ weightKg }] = sets
  if (weightKg === undefined || sets.some((set) => set.weightKg !== weightKg)) {
    return sets.map((set) => describeSet(set, exercise)).join(', ')
  }
  return `${formatKg(weightKg)} × ${sets.map((set) => set.reps).join(', ')} ${exercise.measure === 'time' ? 's' : 'rép.'}`
}

/** `undoable` à faux pour les réglages (chrono, notes) : « Retour » ne les compte pas. */
type Change = (change: (workout: WorkoutState) => WorkoutState, undoable?: boolean) => void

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

type Approach = ReturnType<typeof approachSets>

function CurrentExercise({ session, index, history, settings, load, target, approach, change, onNext, onSheet, onReplace }: {
  session: Session
  index: number
  history: SetLog[][]
  settings: string
  load?: Load
  target: Target
  approach: Approach
  change: Change
  onNext: () => void
  onSheet: () => void
  onReplace: () => void
}) {
  const entry = session.exercises[index]
  const exercise = EXERCISE_BY_ID.get(entry.exerciseId)!
  const loaded = usesWeight(exercise)
  const assisted = isAssisted(exercise.id)
  const suggest = (item: ExerciseLog) => adaptSet(exercise, item, target, load?.step)
  const [draft, setDraft] = useState(() => suggest(entry))
  const [missing, setMissing] = useState(false)
  const over = entry.done.length >= entry.sets
  const last = history.at(-1)
  const [placing, setPlacing] = useState(target.kind === 'calibration' && entry.done.length === 0)
  const previousSet = entry.done.at(-1)
  const step = approachStep(session, index, approach.length)

  const approachDone = (done: number, rest: boolean) => {
    unlockSound()
    change((workout) => logApproach(workout, index, done, Date.now(), rest))
    window.scrollTo(0, 0)
  }

  const validate = () => {
    unlockSound()
    if (loaded && draft.weightKg === undefined) return setMissing(true)
    const set: SetLog = { reps: draft.reps, at: Date.now(), ...(loaded && { weightKg: draft.weightKg }) }
    change((workout) => logSet(workout, index, set))
    setDraft(suggest({ ...entry, done: [...entry.done, set] }))
  }
  const next = suggest(entry)
  const skip = () => {
    change((workout) => ({
      ...workout,
      exercises: workout.exercises.map((e, i) => (i === index ? { ...e, skipped: true } : e)),
    }))
    onNext()
  }
  const tools = (
    <div className="tools">
      <button type="button" onClick={onSheet}>Fiche</button>
      <button type="button" onClick={onReplace} disabled={over}>Remplacer</button>
      {!placing && hasSettings(exercise) && entry.done.length === 0 && (
        <button type="button" onClick={() => setPlacing(true)}>
          {settings ? `Tes réglages : ${settings}` : 'Réglages'}
        </button>
      )}
    </div>
  )
  const latest = entry.done.length > 0 ? victory(entry.done, entry.done.length - 1, history, assisted) : null

  return (
    <>
      <div className="exercise-head">
        <MuscleMap exercise={exercise} small />
        <h1 className="exercise">{exercise.name}</h1>
      </div>
      <p className="workout-meta">
        {(entry.done.length === 0 || !last) && (
          <span className="line">
            {EQUIPMENT[exercise.equipment]} · {describeSets(entry, exercise.measure)}
            {exercise.perSide && ' par côté'}
          </span>
        )}
        {last && (
          <>
            La dernière fois : {describeSetsDone(last, exercise)}
          </>
        )}
      </p>
      {(placing || entry.done.length === 0) && tools}
      {placing ? (
        <>
        <Setup
          exercise={exercise}
          settings={settings}
          onReady={(text) => {
            if (text !== settings) void saveLoad(db, exercise.id, { settings: text })
            setPlacing(false)
            window.scrollTo(0, 0)
          }}
          onSkip={skip}
        />
        </>
      ) : step !== null ? (
        <>
          <div className="target">
            <p>
              <strong>
                {loadInstruction(exercise, approach[step].weightKg)} et fais {approach[step].reps} répétitions tranquilles.
              </strong>
            </p>
            <p>Les séries d’approche préparent tes articulations et le geste. Elles ne comptent ni dans tes séries, ni en XP.</p>
          </div>
          <div className="dock">
            <h2>Série d’approche {step + 1} sur {approach.length}</h2>
            <div className="split">
              <button type="button" className="secondary" onClick={() => approachDone(approach.length, false)}>
                Sans approche
              </button>
              <button type="button" className="primary" onClick={() => approachDone(step + 1, true)}>
                Approche faite
              </button>
            </div>
          </div>
        </>
      ) : (
      <>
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
        <div className="after-set">
          <p key={entry.done.length} className="xp-gain">+{XP.set} XP</p>
          {latest && (
            <p className="victory" role="status">
              {latest === 'record' ? 'Nouveau record personnel !' : 'Mieux que la dernière fois !'}
            </p>
          )}
          <button
            type="button"
            className="link"
            aria-label="Annuler la dernière série"
            onClick={() => {
              change((workout) => undoSet(workout, index))
              setDraft(entry.done.at(-1)!)
            }}
          >
            Annuler
          </button>
        </div>
      )}
      {!over && (
        <>
          <div className="target">
            <p>
              <strong>
                {previousSet && 'Repose-toi jusqu’au signal. '}
                {setInstruction(exercise, next)}
              </strong>
            </p>
            {!previousSet && <p>{target.message}</p>}
            {next.note && <p role="status">{next.note}</p>}
            {!last && !previousSet && (
              <p>
                {loaded && 'Si ce poids n’existe pas, prends le plus proche et corrige-le en bas. '}
                Bouge lentement et arrête-toi si le geste se dégrade ou si tu as mal. Ensuite, indique ce que tu as vraiment
                fait et valide.
              </p>
            )}
          </div>
          {exercise.measure === 'time' && (
            <Stopwatch label="Chronométrer" onStop={(seconds) => setDraft({ ...draft, reps: seconds })} />
          )}
          {missing && <p className="warning" role="alert">Indique la charge avant de valider.</p>}
        </>
      )}
      {/* Une fois lancé, la consigne passe avant ces boutons. */}
      {entry.done.length > 0 && tools}
      <div className="dock">
        {over ? (
          <>
            <h2>Dernière série : {reserveQuestion(exercise).toLowerCase()}</h2>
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
            <button type="button" className="link" onClick={onNext}>Continuer sans répondre</button>
          </>
        ) : (
          <>
          <div className="tiles">
          {loaded && (
            <Stepper
              tile
              label={weightLabel(exercise)}
              value={draft.weightKg}
              step={stepOf(exercise, load)}
              onChange={(weightKg) => {
                setMissing(false)
                setDraft({ ...draft, weightKg })
              }}
            />
          )}
          <Stepper
            tile
            label={exercise.measure === 'time' ? 'Secondes' : 'Répétitions'}
            value={draft.reps}
            step={exercise.measure === 'time' ? 5 : 1}
            onChange={(reps) => setDraft({ ...draft, reps: Math.round(reps ?? 0) })}
          />
          </div>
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
        <button type="button" className="secondary" onClick={onBack}>Retour</button>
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
function NextIncreases({ session, previous, loads }: { session: Session; previous: Session[]; loads: Load[] }) {
  const increases = nextIncreases(session, previous, EXERCISE_BY_ID, loads)
  if (increases.length === 0) return null
  return (
    <Card title="La prochaine fois, tu montes" icon="courbe">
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

function Finish({ session, previous, loads, gameData, onBack, onClose, onBlockEnd }: {
  session: Session
  previous: Session[]
  loads: Load[]
  gameData?: GameData
  onBack: () => void
  onClose: () => void
  onBlockEnd: (sessionId: number) => void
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
    const { name } = describeSession(plan.program, planned)
    return { date: planned.date, name, late: planned.date < session.date }
  }, [session.date, session.plannedSessionId])

  return (
    <>
      <header className="hero victory-scene">
        <Voyage treasure rank={rewards ? RANKS.indexOf(rewards.after.rank) : 0} />
        <h1>Séance terminée</h1>
        <p>Bravo, c’est fait.</p>
      </header>
      <dl className="figures card">
        <div>
          <dt>minutes</dt>
          <dd>{Math.max(1, Math.round(summary.seconds / 60))}</dd>
        </div>
        <div>
          <dt>séries</dt>
          <dd>{summary.sets}</dd>
        </div>
        {summary.volumeKg > 0 && (
          <div>
            <dt>kg soulevés</dt>
            <dd>{summary.volumeKg.toLocaleString('fr-FR')}</dd>
          </div>
        )}
        {session.cardio?.done && (
          <div>
            <dt>min de cardio</dt>
            <dd>{session.cardio.minutes}</dd>
          </div>
        )}
      </dl>
      {rewards && <Rewards rewards={rewards} nameOf={exerciseName} />}
      {summary.records.length > 0 && (
        <Card title="Tes records" icon="etoile">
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
      <NextIncreases session={session} previous={previous} loads={loads} />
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
                .then(() => {
                  if (session.boss) onBlockEnd(session.id)
                  onClose()
                })
            }
          >
            Enregistrer
          </button>
        </div>
      </div>
    </>
  )
}

/** Sortir de la séance, sans jamais être coincé : pause, enregistrer ou tout effacer. */
function Quit({ done, onStay, onPause, onFinish, onDiscard }: {
  done: number
  onStay: () => void
  onPause: () => void
  onFinish: () => void
  onDiscard: () => void
}) {
  return (
    <Screen title="Quitter la séance ?">
      <button type="button" className="row" onClick={onPause}>
        Mettre en pause
        <small>Tes séries sont gardées. Tu reprends depuis Aujourd’hui.</small>
      </button>
      {done > 0 && (
        <button type="button" className="row" onClick={onFinish}>
          Terminer et enregistrer
          <small>La séance s’arrête là, avec ce que tu as fait.</small>
        </button>
      )}
      <Card title="Abandonner">
        <p>Rien n’est gardé : ni séries, ni XP, ni record. La séance reste à faire.</p>
        <ConfirmButton label="Abandonner la séance" confirm="Toucher encore pour tout effacer" onConfirm={onDiscard} />
      </Card>
      <div className="dock">
        <button type="button" className="primary" onClick={onStay}>Continuer la séance</button>
      </div>
    </Screen>
  )
}

type View = 'auto' | 'list' | 'sheet' | 'replace' | 'finish' | 'quit'

function Running({ session, previous, loads, gameData, bodyWeightKg, onClose, onBlockEnd }: {
  session: Session
  previous: Session[]
  loads: Load[]
  gameData?: GameData
  bodyWeightKg?: number
  onClose: () => void
  onBlockEnd: (sessionId: number) => void
}) {
  const [view, setView] = useState<View>('auto')
  const [index, setIndex] = useState(() => nextExercise(session.exercises))
  const [sheet, setSheet] = useState<string[]>([])
  // Gestes annulables, du plus ancien au plus récent.
  const [past, setPast] = useState<{ workout: Session; index: number | null }[]>([])
  const wakeLock = useWakeLock(true)
  const now = useNow()

  const change: Change = (update, undoable = true) => {
    if (undoable) setPast((steps) => [...steps, { workout: session, index }])
    void updateSession(db, session.id, update)
  }
  // Après une pause ou une fermeture de l'app, les gestes sont oubliés : on retire la dernière série.
  const goBack = () => {
    const step = past.at(-1)
    const at = step ? step.index : lastSetIndex(session)!
    setPast(past.slice(0, -1))
    void updateSession(db, session.id, (current) =>
      stepBack(current, step ? step.workout : undoSet(current, at!)),
    )
    setIndex(at)
    setView('auto')
  }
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
      loads,
    })
  const loadOf = (item: ExerciseLog) => loads.find((load) => load.id === item.exerciseId)
  // Les réglages étaient d'abord notés dans les séances.
  const settingsOf = (item: ExerciseLog) => loadOf(item)?.settings ?? lastSettings([...previous, session], item.exerciseId)
  // Charge inconnue : on la cherche avant la première série, comme pendant la séance de calibrage.
  const unknown = !!entry && usesWeight(EXERCISE_BY_ID.get(entry.exerciseId)!) && entry.done.length === 0 && targetOf(entry).kind === 'calibration'
  const approachOf = (item: ExerciseLog): Approach => {
    const exercise = EXERCISE_BY_ID.get(item.exerciseId)!
    const target = usesWeight(exercise) ? targetOf(item) : undefined
    const load = loadOf(item)
    // Charge à chercher, ou trouvée à l'instant : les séries d'essai ont déjà échauffé.
    if (!target || target.kind === 'calibration' || (load?.at ?? 0) >= session.startedAt) return []
    return target.weightKg === undefined ? [] : approachSets(exercise, target.weightKg, stepOf(exercise, load), bodyWeightKg)
  }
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
        false)
      }
      onClose={() => change(({ rest: _, ...workout }) => workout, false)}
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
  if (view === 'finish') return <Finish session={session} previous={previous} loads={loads} gameData={gameData} onBack={() => setView('list')} onClose={onClose} onBlockEnd={onBlockEnd} />

  if (view === 'quit') {
    return (
      <Quit
        done={done}
        onStay={() => setView('auto')}
        onPause={onClose}
        onFinish={() => setView('finish')}
        onDiscard={() => void discardSession(db, session.id).then(onClose)}
      />
    )
  }

  const header = (
    <header className="workout-head">
      <span className="head-start">
        <button type="button" onClick={() => setView('quit')}>Quitter</button>
        {(past.length > 0 || done > 0) && (
          <button type="button" aria-label="Revenir en arrière" onClick={goBack}>↶ Retour</button>
        )}
      </span>
      <span aria-label="Durée de la séance">{formatDuration(elapsedSeconds(session.startedAt, now))}</span>
      <button type="button" onClick={() => setView(view === 'list' ? 'auto' : 'list')}>
        {view === 'list' ? 'Fermer' : 'Déroulé'}
      </button>
      <div className="route" aria-hidden="true">
        {session.exercises.map((item, i) => (
          <i key={i} className={i === index ? 'current' : undefined}>
            <b style={{ width: `${item.skipped ? 100 : Math.min(1, item.done.length / item.sets) * 100}%` }} className={item.skipped ? 'skipped' : undefined} />
          </i>
        ))}
      </div>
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
              className={i === index ? 'row pictured current' : 'row pictured'}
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
              <MuscleMap exercise={EXERCISE_BY_ID.get(item.exerciseId)!} small />
              <span>
                {EXERCISE_BY_ID.get(item.exerciseId)!.name}
                <small className={isExerciseOver(item) ? 'dose' : ''}>
                  {item.done.length} / {item.sets} séries{item.skipped && ' · passé'}
                </small>
              </span>
            </button>
          ))}
          {session.cardio && <p>Cardio : {session.cardio.done ? 'fait' : 'à la fin'}.</p>}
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
        <p className="warning hint">L’écran peut se mettre en veille : le chrono restera juste.</p>
      ) : null}
      {rest}
      {!session.warmupDone ? (
        <>
          <h1>Échauffement</h1>
          {session.boss && <p className="target">Boss de fin de bloc : bats au moins un record, avec un geste propre, et il est vaincu.</p>}
          {previous.length === 0 && (
            <Card title="Ta première séance">
              <p>
                Le but n’est pas de forcer, mais de trouver tes charges. Je te dis quoi faire à chaque étape : tu fais une
                série légère, tu réponds à une question, et je règle la suite.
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
                {approachOf(entry).length > 0
                  ? 'Commence par les séries d’approche : je te donne les charges.'
                  : warmupInstruction(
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
      ) : index !== null && entry && unknown ? (
        <Calibrate
          key={`${index}-${entry.exerciseId}`}
          exercise={EXERCISE_BY_ID.get(entry.exerciseId)!}
          load={loadOf(entry)}
          settings={settingsOf(entry)}
          bodyWeightKg={bodyWeightKg}
          doneLabel="Garder et continuer"
          onReplace={() => setView('replace')}
          onSkip={() => {
            change((workout) => ({
              ...workout,
              exercises: workout.exercises.map((e, i) => (i === index ? { ...e, skipped: true } : e)),
            }))
            goNext()
          }}
          onFound={(found, last) => {
            const at = Date.now()
            void setStartingLoad(db, entry.exerciseId, found, session.date, at).then(() => {
              // La dernière série d'essai s'est faite à la bonne charge : elle compte.
              if (last && last.feeling !== 'dur' && last.weightKg === found.weightKg) {
                change((workout) => logSet(workout, index, { ...last, reps: TRIAL_REPS, at }))
              }
            })
          }}
        />
      ) : index !== null && entry ? (
        <CurrentExercise
          key={`${index}-${entry.exerciseId}-${session.undos ?? 0}`}
          session={session}
          index={index}
          history={exerciseHistory(previous, entry.exerciseId)}
          settings={settingsOf(entry)}
          load={loadOf(entry)}
          target={targetOf(entry)}
          approach={approachOf(entry)}
          change={change}
          onNext={goNext}
          onSheet={() => {
            setSheet([entry.exerciseId])
            setView('sheet')
          }}
          onReplace={() => setView('replace')}
        />
      ) : (
        <Cardio key={session.undos ?? 0} cardio={session.cardio!} change={change} />
      )}
    </>
  )
}

export function Workout({ gameData, onClose, onBlockEnd }: {
  gameData?: GameData
  onClose: () => void
  onBlockEnd: (sessionId: number) => void
}) {
  const data = useLiveQuery(async () => {
    const last = await db.sessions.orderBy('id').last()
    return {
      session: last && last.endedAt === undefined ? last : null,
      previous: await finishedSessions(db),
      bodyWeightKg: await latestWeight(db),
      loads: await db.loads.toArray(),
    }
  })
  if (!data?.session) return null
  return <Running session={data.session} previous={data.previous} loads={data.loads} gameData={gameData} bodyWeightKg={data.bodyWeightKg} onClose={onClose} onBlockEnd={onBlockEnd} />
}
