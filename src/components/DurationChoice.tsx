import { SESSION_MINUTES } from '../engines/profile'
import { Choices } from './form'

/** Temps disponible aujourd'hui : on ne propose que de raccourcir la durée du programme. */
export function DurationChoice({ full, value, onChange }: {
  full: number
  value: number
  onChange: (minutes: number) => void
}) {
  const options = SESSION_MINUTES.filter((minutes) => minutes <= full)
  if (options.length < 2) return null
  return (
    <Choices
      label="Temps disponible"
      options={options.map((minutes) => [minutes, `${minutes} min`] as const)}
      selected={[value]}
      onToggle={onChange}
    />
  )
}
