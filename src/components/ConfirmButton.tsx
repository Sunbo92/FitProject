import { useState } from 'react'

/** Suppression en deux touches, pour éviter l'erreur de pouce. */
export function ConfirmButton({ label, confirm, onConfirm }: { label: string; confirm: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false)
  return (
    <button type="button" className={armed ? 'link warning' : 'link'} onClick={() => (armed ? onConfirm() : setArmed(true))} onBlur={() => setArmed(false)}>
      {armed ? confirm : label}
    </button>
  )
}
