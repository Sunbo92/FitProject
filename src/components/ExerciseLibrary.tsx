import { useLayoutEffect, useRef, useState } from 'react'
import { EXERCISE_BY_ID, EXERCISES } from '../data/exercises'
import { EQUIPMENT, MUSCLE_GROUPS, searchExercises, type MuscleGroup } from '../engines/exercises'
import { ExerciseSheet } from './ExerciseSheet'
import { MuscleMap } from './MuscleMap'
import { Screen } from './Screen'

const GROUPS = Object.keys(MUSCLE_GROUPS) as MuscleGroup[]

export function ExerciseLibrary({ onClose }: { onClose: () => void }) {
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<MuscleGroup | null>(null)
  // Fiches ouvertes à la suite (un remplacement depuis une fiche) : « Retour » remonte d'un cran.
  const [opened, setOpened] = useState<string[]>([])
  const listScroll = useRef(0)
  const current = opened.length > 0 ? EXERCISE_BY_ID.get(opened[opened.length - 1]) : undefined
  const found = searchExercises(EXERCISES, query, group)

  useLayoutEffect(() => {
    window.scrollTo(0, opened.length > 0 ? 0 : listScroll.current)
  }, [opened])

  function open(id: string) {
    if (opened.length === 0) listScroll.current = window.scrollY
    setOpened([...opened, id])
  }

  if (current) {
    return <ExerciseSheet exercise={current} onOpen={open} onBack={() => setOpened(opened.slice(0, -1))} />
  }

  return (
    <Screen title="Exercices">
      <input
        type="search"
        className="search"
        placeholder="Chercher un exercice"
        aria-label="Chercher un exercice"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <div className="chips">
        {[null, ...GROUPS].map((id) => (
          <button key={id ?? 'tous'} type="button" aria-pressed={group === id} onClick={() => setGroup(id)}>
            {id ? MUSCLE_GROUPS[id] : 'Tous'}
          </button>
        ))}
      </div>
      <p aria-live="polite">
        {found.length} exercice{found.length > 1 ? 's' : ''}
      </p>
      {found.map((exercise) => (
        <button key={exercise.id} type="button" className="row pictured" onClick={() => open(exercise.id)}>
          <MuscleMap exercise={exercise} small />
          <span>
            {exercise.name}
            <small>
              {MUSCLE_GROUPS[exercise.group]} · {EQUIPMENT[exercise.equipment]}
            </small>
          </span>
        </button>
      ))}
      <div className="dock">
        <button type="button" className="secondary" onClick={onClose}>
          Retour au programme
        </button>
      </div>
    </Screen>
  )
}
