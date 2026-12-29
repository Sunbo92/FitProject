import { useLiveQuery } from 'dexie-react-hooks'
import { useLayoutEffect } from 'react'
import { EXERCISE_BY_ID } from '../data/exercises'
import { db } from '../db/db'
import type { CurrentPlan } from '../db/program'
import { formatPause, groupProgress, realRhythm, typicalSession, type AdviceId } from '../engines/advisor'
import { formatDate } from '../engines/dates'
import type { AdaptiveNeeds } from '../engines/energy'
import { MUSCLE_GROUPS } from '../engines/exercises'
import { Card, Screen } from './Screen'
import { useNeeds } from './useNeeds'

const decimal = (value: number) => String(value).replace('.', ',')

function Fact({ label, value, detail }: { label: string; value?: string; detail: string }) {
  return (
    <li>
      {label} : <strong>{value ?? 'pas encore assez de recul'}</strong>
      <br />
      <small>{detail}</small>
    </li>
  )
}

function slope(needs?: AdaptiveNeeds): string | undefined {
  const trend = needs?.trendKgPerWeek
  if (trend === undefined) return undefined
  if (trend === 0) return 'stable'
  return `${trend < 0 ? '−' : '+'}${decimal(Math.abs(trend))} kg par semaine`
}

/** Conseils sans réglage à appliquer : leur bouton dit « Compris ». */
const INFO: AdviceId[] = ['energie', 'cardio', 'pesee', 'pauses']

/** Tout ce que le coach a déduit de l'historique, et les réponses données à ses conseils. */
export function KnowledgePage({ plan, today, onBack }: { plan: CurrentPlan; today: string; onBack: () => void }) {
  const needs = useNeeds(plan.profile)
  const data = useLiveQuery(async () => {
    const [sessions, decisions] = await Promise.all([db.sessions.toArray(), db.decisions.orderBy('date').reverse().toArray()])
    return { sessions, decisions }
  }, [])

  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  if (!data) return null
  const rhythm = realRhythm(data.sessions, today)
  const typical = typicalSession(data.sessions)
  const groups = groupProgress(data.sessions, EXERCISE_BY_ID)
  const { profile } = plan
  const percent = (ratio: number) => `${ratio >= 0 ? '+' : '−'}${Math.abs(Math.round(ratio * 100))} %`
  return (
    <Screen title="Ce que je sais de toi">
      <Card title="Tes séances">
        <ul>
          <Fact
            label="Rythme réel"
            value={rhythm === null ? undefined : `${decimal(rhythm)} par semaine`}
            detail={`${profile.trainingDays.length} prévues. Calculé sur 4 semaines, à partir de 3 semaines d’historique.`}
          />
          <Fact
            label="Durée habituelle"
            value={typical ? `${typical.minutes} min` : undefined}
            detail={`${profile.sessionMinutes} min prévues. Il me faut 3 séances complètes.`}
          />
          <Fact
            label="Pause entre deux séries"
            value={typical?.pauses ? formatPause(typical.pauses.real) : undefined}
            detail={typical?.pauses ? `${formatPause(typical.pauses.planned)} conseillées.` : 'Il me faut une dizaine de séries enchaînées.'}
          />
        </ul>
      </Card>
      <Card title="Ton corps">
        <ul>
          <Fact label="Évolution du poids" value={slope(needs)} detail="Sur 4 semaines, avec au moins 3 pesées espacées de 2 semaines." />
          <Fact
            label="Pas par jour"
            value={needs?.stepsPerDay === undefined ? undefined : needs.stepsPerDay.toLocaleString('fr-FR')}
            detail="Moyenne sur 2 semaines, avec au moins 5 jours notés."
          />
          <Fact
            label="Facteur d’activité"
            value={needs ? decimal(needs.activityFactor) : undefined}
            detail="Ta dépense au repos est multipliée par ce chiffre, d’après tes séances et tes pas."
          />
        </ul>
      </Card>
      <Card title="Tes muscles">
        {groups.length === 0 ? (
          <p>Il me faut 4 séances sur un même exercice avec charge pour comparer.</p>
        ) : (
          <>
            <p>Force gagnée sur tes 8 dernières séances de chaque exercice, du plus fort au plus faible.</p>
            <ul>
              {groups.map(({ group, progress }) => (
                <li key={group}>
                  {MUSCLE_GROUPS[group]} : <strong>{percent(progress)}</strong>
                </li>
              ))}
            </ul>
          </>
        )}
      </Card>
      <Card title="Journal des décisions">
        {data.decisions.length === 0 ? (
          <p>Rien pour l’instant. Tes réponses à mes conseils s’écriront ici.</p>
        ) : (
          <ul>
            {data.decisions.map((decision) => (
              <li key={decision.id}>
                {formatDate(decision.date)} · {decision.auto ? 'Réglé en fin de bloc' : decision.choice === 'applied' ? 'Appliqué' : INFO.includes(decision.adviceId) ? 'Lu' : 'Remis à plus tard'}
                <br />
                <small>{decision.label}</small>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <div className="dock">
        <button type="button" className="secondary" onClick={onBack}>Retour</button>
      </div>
    </Screen>
  )
}
