import { useLiveQuery } from 'dexie-react-hooks'
import { useState, type ChangeEvent } from 'react'
import { exportBackup, importBackup, readBackup } from '../db/backup'
import { db } from '../db/db'
import { finishedSessions } from '../db/workout'
import { backupDue, backupFileName, type Backup } from '../engines/backup'
import { formatDate, toIsoDate } from '../engines/dates'
import { Card } from './Screen'

/** Propre à ce téléphone : ne fait pas partie de la sauvegarde elle-même. */
const LAST_KEY = 'fitcoach.lastBackup'

/** Feuille de partage de l'iPhone (Fichiers, iCloud Drive), sinon téléchargement. Faux si annulé. */
async function deliver(file: File): Promise<boolean> {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return true
    } catch (error) {
      if (error instanceof Error && error.name === 'AbortError') return false
    }
  }
  const url = URL.createObjectURL(file)
  const link = document.createElement('a')
  link.href = url
  link.download = file.name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return true
}

function useBackup() {
  const [last, setLast] = useState(() => localStorage.getItem(LAST_KEY))
  // Préparé à l'avance : iOS n'ouvre le partage que dans la foulée de l'appui.
  const backup = useLiveQuery(() => exportBackup(db, new Date().toISOString()))
  const save = async () => {
    if (!backup) return
    const today = toIsoDate(new Date())
    const file = new File([JSON.stringify(backup)], backupFileName(today), { type: 'application/json' })
    if (!(await deliver(file))) return
    localStorage.setItem(LAST_KEY, today)
    setLast(today)
  }
  return { last, save, ready: backup !== undefined }
}

/** Rappel mensuel sur Aujourd'hui. */
export function BackupReminder() {
  const { last, save, ready } = useBackup()
  const sessions = useLiveQuery(() => finishedSessions(db))
  const first = sessions?.map((session) => session.date).sort()[0]
  if (!backupDue(toIsoDate(new Date()), first, last)) return null
  return (
    <Card title="Sauvegarde tes données">
      <p>Elles n’existent que sur ce téléphone. Garde une copie dans Fichiers ou iCloud Drive.</p>
      <button type="button" className="secondary" disabled={!ready} onClick={() => void save()}>
        Sauvegarder
      </button>
    </Card>
  )
}

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count > 1 ? many : one}`

function contents({ tables }: Backup): string {
  const sessions = (tables.sessions ?? []).filter((session) => session.endedAt !== undefined).length
  return `${plural(sessions, 'séance')}, ${plural(tables.measures?.length ?? 0, 'mesure')}, ${plural(tables.weeklyMenus?.length ?? 0, 'menu')}`
}

/** Choix du fichier, aperçu, puis remplacement après confirmation. */
export function RestoreBackup() {
  const [chosen, setChosen] = useState<{ backup: Backup; current: string } | null>(null)
  const [message, setMessage] = useState('')

  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target
    const file = input.files?.[0]
    if (!file) return
    setMessage('')
    try {
      const backup = await readBackup(db, await file.text())
      setChosen({ backup, current: contents(await exportBackup(db, '')) })
    } catch (error) {
      setChosen(null)
      setMessage(error instanceof Error ? error.message : 'Impossible de lire ce fichier.')
    }
    input.value = ''
  }

  const restore = async () => {
    if (!chosen) return
    try {
      await importBackup(db, chosen.backup)
      const date = toIsoDate(new Date(chosen.backup.exportedAt))
      localStorage.setItem(LAST_KEY, date)
      setMessage('Sauvegarde restaurée.')
    } catch {
      setMessage('La restauration a échoué. Tes données n’ont pas changé.')
    }
    setChosen(null)
  }

  if (chosen) {
    return (
      <div role="group" aria-label="Confirmer la restauration">
        <p>
          Sauvegarde du {formatDate(toIsoDate(new Date(chosen.backup.exportedAt)))} : {contents(chosen.backup)}.
        </p>
        <p className="warning">Elle remplacera tout ce qui est sur ce téléphone ({chosen.current}).</p>
        <div className="actions">
          <button type="button" className="secondary" onClick={() => setChosen(null)}>Annuler</button>
          <button type="button" className="primary" onClick={() => void restore()}>Remplacer</button>
        </div>
      </div>
    )
  }
  return (
    <>
      <label className="secondary file">
        Restaurer une sauvegarde
        <input type="file" accept=".json,application/json" onChange={(event) => void choose(event)} />
      </label>
      {message && <p role="status">{message}</p>}
    </>
  )
}

export function BackupControls() {
  const { last, save, ready } = useBackup()
  return (
    <>
      <p>{last ? `Dernière sauvegarde : ${formatDate(last)}.` : 'Aucune sauvegarde pour l’instant.'}</p>
      <button type="button" className="primary spaced" disabled={!ready} onClick={() => void save()}>
        Sauvegarder mes données
      </button>
      <p className="hint">Sans tes photos de repas ni ta clé Claude, qui restent sur ce téléphone.</p>
      <RestoreBackup />
    </>
  )
}
