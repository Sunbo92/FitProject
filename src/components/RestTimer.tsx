import { useEffect, useRef } from 'react'
import { formatDuration } from '../engines/clock'
import { beep } from './beep'
import { useNow } from './useNow'

/** Au-delà, on revient dans l'app trop tard pour que le signal ait un sens. */
const LATE_MS = 5000

export function RestTimer({ endsAt, seconds, onAdjust, onClose }: {
  endsAt: number
  seconds: number
  onAdjust: (deltaSeconds: number) => void
  onClose: () => void
}) {
  const now = useNow()
  const left = Math.max(0, Math.ceil((endsAt - now) / 1000))
  const rang = useRef<number | null>(null)

  useEffect(() => {
    if (left > 0 || rang.current === endsAt) return
    rang.current = endsAt
    if (Date.now() - endsAt < LATE_MS) beep()
  }, [left, endsAt])

  if (left === 0) {
    return (
      <button type="button" className="rest over" onClick={onClose}>
        <strong>Repos terminé</strong>
        <span>À toi de jouer. Touche pour fermer.</span>
      </button>
    )
  }
  return (
    <section className="rest" aria-label="Repos">
      <div className="rest-row">
        <strong role="timer" aria-label="Repos restant">{formatDuration(left)}</strong>
        <button type="button" onClick={() => onAdjust(-15)}>−15 s</button>
        <button type="button" onClick={() => onAdjust(30)}>+30 s</button>
        <button type="button" onClick={onClose}>Passer le repos</button>
      </div>
      <div className="rest-track">
        <div style={{ width: `${Math.min(100, (left / seconds) * 100)}%` }} />
      </div>
    </section>
  )
}
