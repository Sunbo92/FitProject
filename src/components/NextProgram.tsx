import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { db } from '../db/db'
import { createNextProgram, planNext } from '../db/program'
import { listDays } from '../engines/nextProgram'
import { isFullBody } from '../engines/program'
import { Card } from './Screen'

const Lines = ({ title, lines }: { title: string; lines: string[] }) =>
  lines.length > 0 && (
    <>
      <h3>{title}</h3>
      <ul>
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </>
  )

/** Fin du programme : la suite bâtie sur l'historique, expliquée exercice par exercice avant d'être lancée. */
export function NextProgram({ weeks, today }: { weeks: number; today: string }) {
  const [keepDays, setKeepDays] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const data = useLiveQuery(async () => {
    const profile = await db.profile.get(1)
    const plan = await planNext(db, today, keepDays)
    return plan && profile ? { plan, planned: profile.trainingDays } : null
  }, [today, keepDays])
  if (!data) return null
  const { plan, planned } = data
  const { days } = plan

  async function launch() {
    setBusy(true)
    setFailed(false)
    try {
      await createNextProgram(db, today, keepDays)
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }

  return (
    <Card title="Ta suite sur mesure">
      <p>
        Tes {weeks} semaines sont passées, bravo. J’ai relu tes séances exercice par exercice pour bâtir les {plan.program.weeks} suivantes
        {isFullBody(plan.trainingDays) ? ' : toujours en corps entier, avec des exercices que tu peux faire sans aide.' : ', avec des exercices que tu peux faire sans aide.'}
      </p>
      <Lines title="Ce qui change" lines={plan.changed} />
      {plan.changed.length === 0 && <p>Aucun exercice à changer : rien ne stagne assez pour ça.</p>}
      {plan.kept.length > 0 && (
        <details>
          <summary>Ce que je garde, et pourquoi</summary>
          <ul>
            {plan.kept.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
        </details>
      )}
      {days && (
        <>
          <h3>Tes jours</h3>
          <p>{days.applied ? `${days.reason} Le nouveau programme tombe le ${listDays(days.days)}.` : `Je garde le ${listDays(planned)}, comme prévu.`}</p>
          <button type="button" className="link" disabled={busy} onClick={() => setKeepDays(!keepDays)}>
            {days.applied ? `Garder le ${listDays(planned)}` : `Passer au ${listDays(days.days)}`}
          </button>
        </>
      )}
      <Lines title="À savoir" lines={plan.notes} />
      {failed && <p className="warning">Le programme n’a pas pu être créé. Réessaie.</p>}
      <button type="button" className="primary" disabled={busy} onClick={() => void launch()}>
        Lancer ce programme
      </button>
    </Card>
  )
}
