import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { EXERCISE_BY_ID } from '../data/exercises'
import { db } from '../db/db'
import { applyAdvice, canApply, postponeAdvice, type ApplicableAction } from '../db/decisions'
import { loadRecovery } from '../db/recovery'
import { advise, type Advice } from '../engines/advisor'
import type { AdaptiveNeeds } from '../engines/energy'
import type { Profile } from '../engines/profile'
import { sessionLoad } from '../engines/recovery'
import { CoachParrot } from './Crew'
import { Card } from './Screen'

const SHOWN = 2

/** Un conseil, avec son bouton quand l'app sait l'appliquer. Le programme en cours s'adapte, sans repartir de la semaine 1. */
function AdviceItem({ advice, today, onApplied }: { advice: Advice; today: string; onApplied: (label: string) => void }) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const { action } = advice

  async function apply(action: ApplicableAction) {
    setBusy(true)
    setFailed(false)
    try {
      onApplied(await applyAdvice(db, { ...advice, action }, today))
    } catch {
      setFailed(true)
    }
    setBusy(false)
  }

  return (
    <div>
      <h3>{advice.title}</h3>
      <p>{advice.text}</p>
      {canApply(action) && (
        <>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => void apply(action)}
          >
            {advice.actionLabel}
          </button>
          {failed && <p className="warning">Le réglage n’a pas pu être appliqué. Réessaie.</p>}
        </>
      )}
      <button type="button" className="link" disabled={busy} onClick={() => void postponeAdvice(db, advice, today)}>
        {action ? 'Plus tard' : 'Compris'}
      </button>
    </div>
  )
}

/** Ce que le coach a remarqué dans l'historique réel : au plus deux conseils, les plus importants d'abord. */
export function CoachAdvice({ profile, needs, today }: { profile: Profile; needs?: AdaptiveNeeds; today: string }) {
  const days = profile.trainingDays.join()
  const [applied, setApplied] = useState<string>()
  const advices = useLiveQuery(async () => {
    const [sessions, measures, decisions, program] = await Promise.all([
      db.sessions.toArray(), db.measures.toArray(), db.decisions.toArray(), db.programs.orderBy('id').last(),
    ])
    const recovery = await loadRecovery(db, today)
    const due = recovery.planned.find((s) => s.status === 'planned' && !s.calibration)
    return advise({
      today,
      goal: profile.goal,
      trainingDays: profile.trainingDays,
      sessionMinutes: profile.sessionMinutes,
      sessions,
      weighIns: measures.filter((m) => m.weightKg !== undefined).map((m) => m.date),
      library: EXERCISE_BY_ID,
      energy: needs,
      decisions,
      templates: program?.templates,
      equipment: profile.equipment,
      constraints: profile.constraints,
      programStart: program?.startDate,
      next: due && sessionLoad(due, recovery),
    })
  }, [today, days, profile.goal, profile.sessionMinutes, needs?.note, profile.equipment.join(), profile.constraints.join()])
  if (!advices || (advices.length === 0 && !applied)) return null
  return (
    <Card title="Ce que j’ai remarqué">
      <CoachParrot />
      {applied && <p role="status">C’est fait ✓ {applied}.</p>}
      {advices.slice(0, SHOWN).map((advice) => (
        <AdviceItem key={advice.id} advice={advice} today={today} onApplied={setApplied} />
      ))}
    </Card>
  )
}
