import { useId, useState } from 'react'

const format = (value: number | undefined) => (value === undefined ? '' : String(value).replace('.', ','))

/** Grand champ numérique encadré de − et +. La saisie directe reste possible. */
export function Stepper({ label, value, step, onChange, tile = false }: {
  label: string
  value: number | undefined
  step: number
  /** En séance : le chiffre en très grand, les boutons dessous, à portée de pouce. */
  tile?: boolean
  onChange: (value: number | undefined) => void
}) {
  const id = useId()
  const [typed, setTyped] = useState<string | null>(null)
  const move = (delta: number) => {
    setTyped(null)
    onChange(Math.max(0, Math.round(((value ?? 0) + delta) * 100) / 100))
  }
  return (
    <div className={tile ? 'load-stepper tile' : 'load-stepper'}>
      <label htmlFor={id}>{label}</label>
      <button type="button" aria-label={`Moins : ${label}`} onClick={() => move(-step)}>−</button>
      <input
        id={id}
        inputMode="decimal"
        placeholder="?"
        value={typed ?? format(value)}
        onFocus={(event) => event.target.select()}
        onChange={(event) => {
          const text = event.target.value
          setTyped(text)
          const number = Number(text.replace(',', '.'))
          onChange(text.trim() === '' || !Number.isFinite(number) || number < 0 ? undefined : number)
        }}
        onBlur={() => setTyped(null)}
      />
      <button type="button" aria-label={`Plus : ${label}`} onClick={() => move(step)}>+</button>
    </div>
  )
}
