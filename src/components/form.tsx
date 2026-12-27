import { useId, type InputHTMLAttributes, type ReactNode } from 'react'

/** Boutons à bascule : un seul choix ou plusieurs, selon ce que fait `onToggle`. */
export function Choices<T extends string | number>({ label, options, selected, onToggle, segmented = false }: {
  label: string
  options: readonly (readonly [T, string])[]
  selected: readonly T[]
  onToggle: (value: T) => void
  /** Sous-onglets d'un écran : une seule barre, parts égales. */
  segmented?: boolean
}) {
  return (
    <div className={segmented ? 'segments' : 'chips'} role="group" aria-label={label}>
      {options.map(([value, text]) => (
        <button key={value} type="button" aria-pressed={selected.includes(value)} onClick={() => onToggle(value)}>
          {text}
        </button>
      ))}
    </div>
  )
}

export function Field({ label, error, unit, hint, ...input }: { label: string; error?: string; unit?: string; hint?: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId()
  return (
    <div className="field">
      <label htmlFor={id}>
        {label}
        {unit && ` (${unit})`}
      </label>
      <input id={id} aria-invalid={Boolean(error)} aria-describedby={error ? `${id}-erreur` : hint ? `${id}-aide` : undefined} {...input} />
      {hint && !error && <small id={`${id}-aide`} className="hint">{hint}</small>}
      {error && (
        <small id={`${id}-erreur`} className="warning">
          {error}
        </small>
      )}
    </div>
  )
}

export function Question({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="question">
      <h2>{title}</h2>
      {hint && <p>{hint}</p>}
      {children}
    </section>
  )
}

export function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value]
}
