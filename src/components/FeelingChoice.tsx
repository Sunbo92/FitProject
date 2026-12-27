import type { Exercise } from '../engines/exercises'
import { FEELINGS, type Feeling } from '../engines/workout'

/** Repère concret pour répondre sans hésiter : ce qu'il restait en réserve. */
const RESERVE: Record<Feeling, string> = { facile: '5 ou plus', correct: '2 à 4', dur: '0 ou 1' }

export function FeelingChoice({ value, onSelect, reserve = false }: {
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

export const reserveQuestion = (exercise: Exercise) =>
  exercise.measure === 'time'
    ? 'Tu aurais pu tenir encore ?'
    : 'Combien de répétitions propres aurais-tu pu faire en plus ?'
