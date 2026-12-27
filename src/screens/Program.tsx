import { useState } from 'react'
import { ExerciseLibrary } from '../components/ExerciseLibrary'
import { Card, Screen } from '../components/Screen'

export function Program() {
  const [library, setLibrary] = useState(false)
  if (library) return <ExerciseLibrary onClose={() => setLibrary(false)} />
  return (
    <Screen title="Programme">
      <Card title="Exercices">
        <p>Comment régler chaque machine, faire le geste et par quoi le remplacer.</p>
        <button type="button" className="primary" onClick={() => setLibrary(true)}>
          Voir les exercices
        </button>
      </Card>
      <Card title="Bientôt ici">
        <p>Ton calendrier de séances.</p>
      </Card>
    </Screen>
  )
}
