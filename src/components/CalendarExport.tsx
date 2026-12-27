import { useState } from 'react'
import type { CurrentPlan } from '../db/program'
import { ALERT_MINUTES, buildIcs } from '../engines/schedule'
import { Card } from './Screen'

/** Les rappels passent par le Calendrier de l'iPhone : une app web ne peut pas en programmer seule. */
export function CalendarExport({ plan }: { plan: CurrentPlan }) {
  const [time, setTime] = useState('18:00')
  const download = () => {
    const events = plan.upcoming.map((session) => {
      const template = plan.program.templates.find((item) => item.key === session.templateKey)
      return {
        uid: `${session.programId}-${session.id}`,
        date: session.date,
        title: `Sport : ${template?.name ?? 'séance'}`,
        minutes: template?.estimatedMinutes ?? 60,
      }
    })
    const url = URL.createObjectURL(new Blob([buildIcs(events, time, new Date())], { type: 'text/calendar' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'seances.ics'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  }
  return (
    <Card title="Rappels">
      <p>
        Ajoute tes séances au Calendrier de l’iPhone, avec une alerte {ALERT_MINUTES} minutes avant. Choisis un calendrier
        « Sport » à part : après un report, supprime-le et recommence.
      </p>
      <div className="field">
        <label htmlFor="session-time">Heure habituelle</label>
        <input id="session-time" type="time" value={time} onChange={(event) => setTime(event.target.value)} />
      </div>
      <button type="button" className="secondary" disabled={!time || plan.upcoming.length === 0} onClick={download}>
        Ajouter au Calendrier
      </button>
    </Card>
  )
}
