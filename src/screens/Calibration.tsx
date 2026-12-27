import { useLiveQuery } from 'dexie-react-hooks'
import { useLayoutEffect, useState } from 'react'
import { amountOf, Calibrate } from '../components/Calibrate'
import { MuscleMap } from '../components/MuscleMap'
import { Card } from '../components/Screen'
import { Voyage } from '../components/Voyage'
import { useLoads } from '../components/useLoads'
import { usePlan } from '../components/usePlan'
import { useWakeLock } from '../components/useWakeLock'
import { EXERCISE_BY_ID } from '../data/exercises'
import { db } from '../db/db'
import { finishCalibration, setStartingLoad } from '../db/loads'
import { formatDate, toIsoDate } from '../engines/dates'
import { isKnown, loadedExercises } from '../engines/loads'
import { calibrationMinutes, describeSession, WARMUP_MINUTES } from '../engines/program'
import { formatKg } from '../engines/progression'
import { QUEST_XP } from '../engines/quests'
import { sessionAfter } from '../engines/schedule'
import { lastSettings } from '../engines/workout'

/**
 * Séance de calibrage : trouver la charge de départ des exercices prévus ce jour-là, ou de tout le
 * programme quand aucune n'est prévue.
 * Rien n'est « en cours » : chaque charge trouvée est gardée, on quitte et on revient quand on veut.
 */
export function Calibration({ sessionId, onClose }: { sessionId?: number; onClose: () => void }) {
  const plan = usePlan()
  const data = useLoads()
  const [view, setView] = useState<'list' | 'exercise' | 'end'>('list')
  const [current, setCurrent] = useState<string>()
  const rewarded = useLiveQuery(() => db.quests.where('type').equals('calibrage').count())
  const [passed, setPassed] = useState<string[]>([])
  useWakeLock(true)

  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [view, current])

  if (!plan || !data) return null
  const pending = [...plan.missed, ...plan.upcoming]
  const session = sessionId === undefined ? pending.find((s) => s.calibration) : pending.find((s) => s.id === sessionId)
  const exercises = session?.calibration
    ? session.calibration.exerciseIds.map((id) => EXERCISE_BY_ID.get(id)!)
    : loadedExercises(plan.program, EXERCISE_BY_ID)
  const title = session?.calibration && session.calibration.parts > 1 ? `Séance de ${describeSession(plan.program, session).name.toLowerCase()}` : 'Séance de calibrage'
  const { loads, sessions, bodyWeightKg } = data
  const known = (id: string) => isKnown(id, loads, sessions)
  const done = exercises.filter(({ id }) => known(id)).length
  const next = (after: string[]) => exercises.find(({ id }) => !known(id) && !after.includes(id))?.id
  const open = (id: string | undefined) => {
    setCurrent(id)
    // Tout passé sans rien trouver : il n'y a pas de résultat à montrer.
    setView(id ? 'exercise' : done > 0 ? 'end' : 'list')
  }

  const head = (
    <header className="workout-head">
      <span className="head-start"><button type="button" onClick={onClose}>Quitter</button></span>
      <span aria-label="Charges trouvées">{done} / {exercises.length}</span>
      {view === 'exercise' ? <button type="button" onClick={() => setView('list')}>Liste</button> : <span />}
      <div className="route" aria-hidden="true">
        {exercises.map(({ id }) => (
          <i key={id} className={view === 'exercise' && id === current ? 'current' : undefined}>
            <b style={{ width: known(id) || passed.includes(id) ? '100%' : 0 }} className={known(id) ? undefined : 'skipped'} />
          </i>
        ))}
      </div>
    </header>
  )

  if (view === 'exercise' && current) {
    const load = loads.find(({ id }) => id === current)
    const leave = () => {
      const seen = [...passed, current]
      setPassed(seen)
      open(next(seen))
    }
    return (
      <>
        {head}
        <Calibrate
          key={current}
          exercise={EXERCISE_BY_ID.get(current)!}
          load={load}
          settings={load?.settings ?? lastSettings(sessions, current)}
          bodyWeightKg={bodyWeightKg}
          doneLabel="Exercice suivant"
          onSkip={leave}
          onFound={(found) =>
            void setStartingLoad(db, current, found, toIsoDate(new Date()), Date.now()).then(() => {
              const id = next([...passed, current])
              setCurrent(id)
              setView(id ? 'exercise' : 'end')
            })
          }
        />
      </>
    )
  }

  if (view === 'end') {
    const today = toIsoDate(new Date())
    const following = sessionAfter(pending, { date: today, plannedSessionId: session?.id }, plan.profile.trainingDays)
    const after = following && describeSession(plan.program, following)
    const missing = exercises.length - done
    return (
      <>
        <header className="hero victory-scene">
          <Voyage treasure />
          <h1>{missing === 0 ? 'Tes charges sont prêtes' : 'C’est noté'}</h1>
          {rewarded === 0 && <p>+{QUEST_XP.calibrage} XP pour ta séance de calibrage.</p>}
        </header>
        <Card title="Mes charges de départ" icon="haltere">
          <ul className="loads">
            {exercises.map((exercise) => {
              const load = loads.find(({ id }) => id === exercise.id)
              return (
                <li key={exercise.id}>
                  <span>{exercise.name}</span>
                  <b>{load?.weightKg !== undefined ? amountOf(exercise, load.weightKg) : known(exercise.id) ? 'déjà connue' : 'à trouver'}</b>
                </li>
              )
            })}
          </ul>
          {missing > 0 && (
            <p className="after-list">
              {following?.calibration
                ? 'Ce qui manque passe à ta prochaine séance de calibrage.'
                : 'Ce qui manque se trouvera de la même façon la première fois que tu feras l’exercice.'}
            </p>
          )}
        </Card>
        {following && after && (
          <Card title={following.calibration ? 'Ensuite' : session ? 'Ta première vraie séance' : 'Ta prochaine séance'} icon="carte">
            <p>
              <span className="date">{formatDate(following.date)}</span>
              {after.name} : {after.exercises} exercices, environ {after.minutes} minutes{following.calibration ? '' : ', avec ces charges'}.
            </p>
          </Card>
        )}
        <div className="dock">
          <div className="split">
            <button type="button" className="secondary" onClick={() => setView('list')}>Retour</button>
            <button type="button" className="primary" onClick={() => void finishCalibration(db, today, session?.id).then(onClose)}>Terminer</button>
          </div>
        </div>
      </>
    )
  }

  const upNext = next([])
  return (
    <>
      {head}
      <h1>{title}</h1>
      <p>
        Pas de séries à enchaîner aujourd’hui : tu apprends chaque machine et on cherche ton poids de départ, sans jamais forcer.
        Environ {calibrationMinutes(exercises.length)} minutes. Tu peux quitter à tout moment, ce qui est trouvé est gardé.
      </p>
      {done === 0 && (
        <Card title="Avant de commencer">
          <p>
            {WARMUP_MINUTES} minutes tranquilles sur un tapis (à plat, 5 km/h) ou un vélo. Prends de l’eau et une serviette, et active
            la sonnerie de ton iPhone pour entendre la fin des repos.
          </p>
        </Card>
      )}
      {exercises.map((exercise) => {
        const load = loads.find(({ id }) => id === exercise.id)
        return (
          <button key={exercise.id} type="button" className="row pictured" onClick={() => open(exercise.id)}>
            <MuscleMap exercise={exercise} small />
            <span>
              {exercise.name}
              <small className={known(exercise.id) ? 'dose' : ''}>
                {load?.weightKg !== undefined
                  ? `✓ ${amountOf(exercise, load.weightKg)}${load.maxKg ? ` · maximum estimé ${formatKg(load.maxKg)}` : ''}`
                  : known(exercise.id)
                    ? '✓ déjà connue par tes séances'
                    : load?.trials?.length
                      ? 'commencé'
                      : load?.guessKg !== undefined
                        ? `environ ${amountOf(exercise, load.guessKg)}, à vérifier`
                        : 'à trouver'}
              </small>
            </span>
          </button>
        )
      })}
      <div className="dock">
        {upNext && done > 0 ? (
          <div className="split">
            <button type="button" className="secondary" onClick={() => setView('end')}>Finir là</button>
            <button type="button" className="primary" onClick={() => open(upNext)}>Continuer</button>
          </div>
        ) : (
          <button type="button" className="primary" onClick={() => open(upNext)}>{upNext ? 'C’est parti' : 'Voir le résultat'}</button>
        )}
      </div>
    </>
  )
}
