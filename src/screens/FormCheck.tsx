import { useState } from 'react'
import { Screen } from '../components/Screen'
import { useRecovery } from '../components/useRecovery'
import type { SessionTemplate } from '../engines/program'
import { lightReason, sessionLoad } from '../engines/recovery'
import { FORMS, type Form } from '../engines/workout'

/** La question posée au lancement d'une séance : la réponse « à plat » la lance allégée. */
export function FormCheck({ template, express, onCancel, onStart }: {
  template: SessionTemplate
  express: boolean
  onCancel: () => void
  onStart: (form: Form) => Promise<void>
}) {
  const [busy, setBusy] = useState(false)
  const recovery = useRecovery()
  // La séance lancée sera la prochaine prévue avec ce contenu, comme dans `startSession`.
  const planned = recovery?.planned.find((s) => s.status === 'planned' && s.templateKey === template.key)
  const load = recovery && sessionLoad(planned, recovery, { express })
  const effect: Record<Form, string> = {
    forme: 'On suit le plan.',
    moyen: 'On suit le plan. Si une série coince, je baisse la charge.',
    plat: load?.deload ? 'La séance est déjà allégée, tu es au bon endroit.' : 'Séance allégée : une série de moins, charges un cran en dessous.',
  }
  return (
    <Screen title="Ta forme du jour">
      <p>
        {template.name}
        {express && ', version express'}. Dis-moi comment tu te sens, j’adapte la séance.
      </p>
      {load?.reason && <p className="target">{lightReason(load.reason)}</p>}
      {load?.boss && (
        <p className="target">Jour de boss. À plat, la séance sera allégée et le boss ne sera pas tenté : pour le jouer en forme, reporte plutôt la séance.</p>
      )}
      {!load?.deload && <p>Une séance allégée compte autant qu’une autre, et tes prochaines charges n’en souffrent pas.</p>}
      <div className="dock forms">
        {FORMS.map(([form, label]) => (
          <button
            key={form}
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => {
              setBusy(true)
              void onStart(form).finally(() => setBusy(false))
            }}
          >
            <strong>{label}</strong>
            <small>{effect[form]}</small>
          </button>
        ))}
        <button type="button" className="link" disabled={busy} onClick={onCancel}>
          Retour
        </button>
      </div>
    </Screen>
  )
}
