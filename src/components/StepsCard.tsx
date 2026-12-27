import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type FormEvent } from 'react'
import { db } from '../db/db'
import { saveMeasure } from '../db/tracking'
import { readSteps, STEP_GOAL } from '../engines/steps'
import { XpBar } from './game'
import { Field } from './form'
import { Card } from './Screen'

const NO_STEPS_YET = 'Pas encore de pas aujourd’hui ? Le raccourci ne copie alors rien : marche un peu et relance-le.'

export function StepsCard({ today }: { today: string }) {
  const steps = useLiveQuery(async () => (await db.measures.where('date').equals(today).first())?.steps ?? 0, [today])
  const [typing, setTyping] = useState(false)
  const [typed, setTyped] = useState('')
  const [message, setMessage] = useState('')

  const save = async (text: string, refused: string) => {
    const read = readSteps(text)
    if (read === null) {
      setMessage(refused)
      return false
    }
    await saveMeasure(db, today, { steps: read })
    setMessage(`${read.toLocaleString('fr-FR')} pas notés ✓`)
    return true
  }

  const paste = async () => {
    let text: string
    try {
      text = await navigator.clipboard.readText()
    } catch {
      setTyping(true)
      setMessage(`Rien n’a été collé. Touche « Coller mes pas » puis la bulle « Coller », ou colle le nombre dans le champ. ${NO_STEPS_YET}`)
      return
    }
    // Un total à zéro n'apprend rien : il n'écrase pas ce qui est déjà noté.
    if (!text.trim() || readSteps(text) === 0) {
      setMessage(`Il n’y a rien à coller. Lance ton raccourci, puis reviens ici. ${NO_STEPS_YET}`)
      return
    }
    await save(text, `Ce que tu as copié n’est pas un nombre de pas. Lance ton raccourci, puis reviens ici. ${NO_STEPS_YET}`)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (await save(typed, 'Écris seulement le nombre de pas.')) {
      setTyped('')
      setTyping(false)
    }
  }

  if (steps === undefined) return null
  return (
    <Card title="Pas du jour" icon="chaussure">
      <XpBar value={steps} max={STEP_GOAL} label="pas" />
      {steps >= STEP_GOAL && <p className="hint">Objectif du jour atteint ✓</p>}
      <button type="button" className="secondary spaced" onClick={() => void paste()}>
        Coller mes pas
      </button>
      {typing ? (
        <form onSubmit={(event) => void submit(event)} noValidate>
          <Field label="Nombre de pas" inputMode="numeric" value={typed} onChange={(event) => setTyped(event.target.value)} />
          <button type="submit" className="primary">Enregistrer</button>
        </form>
      ) : (
        <button type="button" className="link" onClick={() => setTyping(true)}>
          Saisir à la main
        </button>
      )}
      {message && <p role="status" className="hint">{message}</p>}
      <details>
        <summary>Préparer le raccourci</summary>
        <ol>
          <li>Dans l’app Raccourcis, touche + et cherche « santé ».</li>
          <li>Ajoute « Rechercher des échantillons de l’app Santé ». Type : Steps. Date de début : est aujourd’hui. Grouper par : Jour. Désactive « Fichier manquant ».</li>
          <li>Ajoute « Calculer les statistiques » et choisis Somme.</li>
          <li>Ajoute « Copier dans le presse-papiers ».</li>
          <li>Ensuite : lance le raccourci, reviens ici et touche « Coller mes pas ».</li>
        </ol>
      </details>
    </Card>
  )
}
