import { useEffect, useState } from 'react'
import { elapsedSeconds, formatDuration } from '../engines/clock'
import { useWakeLock, type WakeLockState } from './useWakeLock'

const LABELS: Record<WakeLockState, string> = {
  off: 'Inactif',
  active: 'Actif : l’écran doit rester allumé',
  unsupported: 'Non disponible sur cet appareil',
  refused: 'Refusé par l’iPhone (mode économie d’énergie ?)',
}

export function WakeLockTest() {
  const [start, setStart] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const state = useWakeLock(start !== null)

  useEffect(() => {
    if (start === null) return
    const timer = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(timer)
  }, [start])

  return (
    <>
      <p>Lance l’essai, pose le téléphone sans le toucher pendant 3 minutes, puis regarde s’il est resté allumé.</p>
      <p className="timer">{formatDuration(start === null ? 0 : elapsedSeconds(start, now))}</p>
      <p role="status">{LABELS[state]}</p>
      <button
        type="button"
        className="primary"
        onClick={() => {
          const time = Date.now()
          setNow(time)
          setStart(start === null ? time : null)
        }}
      >
        {start === null ? 'Lancer l’essai' : 'Arrêter'}
      </button>
    </>
  )
}
