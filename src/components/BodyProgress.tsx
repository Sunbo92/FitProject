import { useState, type FormEvent } from 'react'
import { db, type Measure } from '../db/db'
import { saveMeasure } from '../db/tracking'
import { formatDate } from '../engines/dates'
import { BODY_FIELDS, formatNumber, measurePoints, readMeasures, type BodyKey } from '../engines/tracking'
import { ConfirmButton } from './ConfirmButton'
import { Choices, Field } from './form'
import { LineChart } from './LineChart'
import { Card } from './Screen'

/** Les pas remplissent l'historique d'une ligne par jour : on n'en montre que les derniers. */
const RECENT_DAYS = 7

type Typed = Partial<Record<BodyKey, string>>

export function BodyProgress({ measures, today }: { measures: Measure[]; today: string }) {
  const [typed, setTyped] = useState<Typed>({})
  const [errors, setErrors] = useState<Typed>({})
  const [saved, setSaved] = useState(false)
  const [allDays, setAllDays] = useState(false)
  const [more, setMore] = useState(false)
  const [chosen, setChosen] = useState<BodyKey>('weightKg')
  const available = BODY_FIELDS.filter((f) => measurePoints(measures, f.key).length > 0)
  const field = available.find((f) => f.key === chosen) ?? available[0]

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const read = readMeasures(typed)
    setErrors(read.errors)
    if (Object.keys(read.errors).length > 0 || Object.keys(read.values).length === 0) return
    await saveMeasure(db, today, read.values)
    setTyped({})
    setSaved(true)
  }

  return (
    <>
      {field && (
        <Card title="Évolution">
          {available.length > 1 && (
            <Choices label="Mesure affichée" options={available.map((f) => [f.key, f.label] as const)} selected={[field.key]} onToggle={setChosen} />
          )}
          <LineChart key={field.key} points={measurePoints(measures, field.key)} label={field.label} format={(v) => `${formatNumber(v)} ${field.unit}`} />
        </Card>
      )}
      <Card title="Mesures du jour">
        <form onSubmit={(event) => void submit(event)} noValidate>
          {BODY_FIELDS.slice(0, more ? undefined : 2).map(({ key, label, unit, ...field }) => (
            <Field
              key={key}
              label={label}
              unit={unit}
              hint={'hint' in field ? field.hint : undefined}
              inputMode="decimal"
              value={typed[key] ?? ''}
              error={errors[key]}
              onChange={(event) => {
                setTyped({ ...typed, [key]: event.target.value })
                setSaved(false)
              }}
            />
          ))}
          <button type="button" className="link" onClick={() => setMore(!more)}>
            {more ? 'Moins de mesures' : 'Hanches, poitrine, bras, cuisse'}
          </button>
          <button type="submit" className="primary">Enregistrer</button>
          {saved && <p role="status" className="hint">C’est noté ✓</p>}
        </form>
        <p className="hint">Une pesée par semaine suffit, le matin, dans les mêmes conditions. Le poids varie d’un jour à l’autre : c’est la tendance qui compte.</p>
      </Card>
      {measures.length > 0 && (
        <Card title="Historique">
          {measures.toSorted((a, b) => b.date.localeCompare(a.date)).slice(0, allDays ? undefined : RECENT_DAYS).map((measure) => (
            <div key={measure.id} className="measure">
              <p>
                <span className="date">{formatDate(measure.date)}</span>
                {BODY_FIELDS.filter((f) => measure[f.key] !== undefined)
                  .map((f) => `${f.label} : ${formatNumber(measure[f.key]!)} ${f.unit}`)
                  .concat(measure.steps === undefined ? [] : `${measure.steps.toLocaleString('fr-FR')} pas`)
                  .join(' · ')}
              </p>
              <ConfirmButton label="Supprimer" confirm="Confirmer" onConfirm={() => void db.measures.delete(measure.id)} />
            </div>
          ))}
          {!allDays && measures.length > RECENT_DAYS && (
            <button type="button" className="link" onClick={() => setAllDays(true)}>Voir les {measures.length} jours</button>
          )}
        </Card>
      )}
    </>
  )
}
