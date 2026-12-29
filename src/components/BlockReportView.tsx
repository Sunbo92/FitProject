import { useLiveQuery } from 'dexie-react-hooks'
import { EXERCISE_BY_ID } from '../data/exercises'
import { db } from '../db/db'
import { loadPlan } from '../db/program'
import { finishedSessions } from '../db/workout'
import { blockReport, nextBlockSettings, type Change } from '../engines/block'
import { formatDate, toIsoDate } from '../engines/dates'
import { isGuidedPhase } from '../engines/program'
import { formatNumber, formatValue } from '../engines/tracking'
import { Card, Screen } from './Screen'

const measured = ({ from, to }: Change, unit: string) => {
  const delta = Math.round((to - from) * 10) / 10
  return `${formatNumber(to)} ${unit} (${delta > 0 ? '+' : delta < 0 ? '−' : ''}${formatNumber(Math.abs(delta))})`
}

/** Écran du bloc qui se termine avec la séance boss `sessionId`. */
export function BlockReportView({ sessionId, onClose }: { sessionId: number; onClose: () => void }) {
  const data = useLiveQuery(async () => {
    const sessions = await finishedSessions(db)
    const boss = sessions.find((s) => s.id === sessionId)
    const report = boss && blockReport(sessions, await db.measures.toArray(), boss.startedAt, EXERCISE_BY_ID)
    if (!boss || !report) return null
    const planned = boss.plannedSessionId === undefined ? undefined : await db.plannedSessions.get(boss.plannedSessionId)
    const program = planned && (await db.programs.get(planned.programId))
    const plan = await loadPlan(db, toIsoDate(new Date()))
    // Réglages que le coach a faits en fermant ce bloc, notés à l'heure de fin du boss.
    const tunings = (await db.decisions.toArray()).filter((d) => d.auto && d.at === boss.endedAt).map((d) => d.label)
    const next = nextBlockSettings({
      report,
      programOver: Boolean(program && planned.week >= program.weeks),
      weeklyGoal: plan?.profile.trainingDays.length ?? 2,
      freeWeights: !isGuidedPhase(sessions.length),
      tunings,
      sessions: sessions.filter((s) => s.startedAt <= boss.startedAt),
      library: EXERCISE_BY_ID,
    })
    return { report, next }
  }, [sessionId])

  if (data === undefined) return null
  if (data === null) return <button type="button" className="secondary" onClick={onClose}>Retour</button>
  const { report, next } = data
  const versus = (previous?: number) => (previous === undefined ? '' : ` (bloc précédent : ${previous})`)
  return (
    <Screen title={`Bilan du bloc ${report.number}`}>
      <p>Jusqu’au boss du {formatDate(report.to)}.</p>
      <Card title="Assiduité">
        <p>
          {report.sessions} séance{report.sessions > 1 && 's'}
          {versus(report.previousSessions)}
        </p>
        <p>
          {report.records} record{report.records > 1 && 's'} personnel{report.records > 1 && 's'}
          {versus(report.previousRecords)}
        </p>
      </Card>
      <Card title="Charges">
        {report.loads.length > 0 ? (
          <ul>
            {report.loads.map(({ exerciseId, unit, from, to }) => (
              <li key={exerciseId}>
                {EXERCISE_BY_ID.get(exerciseId)!.name} : {formatValue(from, unit)} → {formatValue(to, unit)}
              </li>
            ))}
          </ul>
        ) : (
          <p>Pas de charge en hausse sur ce bloc : le geste et la régularité se construisent d’abord.</p>
        )}
        {report.loads.length > 0 && report.steady > 0 && <p>Stables : {report.steady} exercice{report.steady > 1 && 's'}.</p>}
      </Card>
      <Card title="Corps">
        {report.weightKg && <p>Poids : {measured(report.weightKg, 'kg')}</p>}
        {report.waistCm && <p>Tour de taille : {measured(report.waistCm, 'cm')}</p>}
        {!report.weightKg && !report.waistCm && <p>Ajoute une pesée et ton tour de taille dans Progression pour les comparer au prochain bilan.</p>}
      </Card>
      <Card title="Pour la suite">
        <ul>
          {next.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </Card>
      <div className="dock">
        <button type="button" className="primary" onClick={onClose}>Continuer</button>
      </div>
    </Screen>
  )
}
