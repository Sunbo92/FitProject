import { useState } from 'react'
import { db } from '../db/db'
import { postponeSession, restoreDates, type PreviousDates } from '../db/program'
import { toIsoDate } from '../engines/dates'

/** Report en un geste, annulable tant qu'on reste sur l'écran. */
export function usePostpone() {
  const [previous, setPrevious] = useState<PreviousDates>([])
  return {
    previous,
    run: (id: number) => void postponeSession(db, id, toIsoDate(new Date())).then(setPrevious),
    undo: () => void restoreDates(db, previous).then(() => setPrevious([])),
  }
}

export function PostponeNotice({ previous, undo }: ReturnType<typeof usePostpone>) {
  if (previous.length === 0) return null
  return (
    <>
      <p role="status" className="hint">
        {previous.length === 1 ? 'Séance reportée.' : `Séance reportée, ${previous.length} séances décalées.`}
      </p>
      <button type="button" className="link" onClick={undo}>
        Annuler le report
      </button>
    </>
  )
}
