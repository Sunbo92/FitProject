import { EXERCISE_BY_ID } from '../data/exercises'
import { CONSTRAINTS, EQUIPMENT, MUSCLE_GROUPS, type Exercise } from '../engines/exercises'
import { MuscleMap } from './MuscleMap'
import { Card, Screen } from './Screen'

function Bullets({ items }: { items: string[] }) {
  return (
    <ul>
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}

export function ExerciseSheet({ exercise, onOpen, onBack }: { exercise: Exercise; onOpen: (id: string) => void; onBack: () => void }) {
  return (
    <Screen title={exercise.name}>
      <p>
        {MUSCLE_GROUPS[exercise.group]} · {EQUIPMENT[exercise.equipment]}
      </p>
      <div className="anatomy">
        <MuscleMap exercise={exercise} />
        <dl>
          <dt className="main">Travaille</dt>
          <dd>{exercise.primary.join(', ')}</dd>
          {exercise.secondary.length > 0 && (
            <>
              <dt className="help">Aide</dt>
              <dd>{exercise.secondary.join(', ')}</dd>
            </>
          )}
        </dl>
      </div>
      {/* Seul contenu hors de l'app : il demande le réseau. */}
      <a
        className="secondary"
        href={`https://www.youtube.com/results?search_query=${encodeURIComponent(`${exercise.name} musculation exécution`)}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        Voir en vidéo
      </a>
      {exercise.contraindications.length > 0 && (
        <p className="warning">
          À éviter en cas de problème : {exercise.contraindications.map((c) => CONSTRAINTS[c]).join(', ')}.
        </p>
      )}
      {exercise.spotter && (
        <p className="warning">
          Demande quelqu’un pour t’assurer quand la charge monte. Ton programme ne le propose pas : préfère un remplacement ci-dessous.
        </p>
      )}
      <Card title="Réglage">
        <p>{exercise.setup}</p>
      </Card>
      <Card title="Exécution">
        <ol>
          {exercise.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </Card>
      <Card title="Points de vigilance">
        <Bullets items={exercise.cautions} />
      </Card>
      <Card title="Erreurs courantes">
        <Bullets items={exercise.mistakes} />
      </Card>
      <Card title="Si la place est prise">
        {exercise.substitutes.map((id) => {
          const substitute = EXERCISE_BY_ID.get(id)!
          return (
            <button key={id} type="button" className="row" onClick={() => onOpen(id)}>
              {substitute.name}
              <small>{EQUIPMENT[substitute.equipment]}</small>
            </button>
          )
        })}
      </Card>
      <p>En cas de douleur, arrête-toi. Demande l’avis d’un médecin avant de débuter et si la douleur persiste.</p>
      <div className="dock">
        <button type="button" className="secondary" onClick={onBack}>
          Retour
        </button>
      </div>
    </Screen>
  )
}
