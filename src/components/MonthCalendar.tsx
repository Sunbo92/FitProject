import { useState } from 'react'
import type { PlannedSession } from '../db/db'
import type { CurrentPlan } from '../db/program'
import { formatDate, toIsoDate, WEEKDAYS } from '../engines/dates'
import { describeSession, type SessionTemplate } from '../engines/program'
import { addMonths, monthGrid } from '../engines/schedule'
import { Card } from './Screen'

type State = 'planned' | 'done' | 'missed'
const LABELS: Record<State, string> = { planned: 'prévue', done: 'faite', missed: 'manquée' }

export function MonthCalendar({ plan, onOpen, onCalibrate }: {
  plan: CurrentPlan
  onOpen: (template: SessionTemplate) => void
  onCalibrate: (sessionId: number) => void
}) {
  const today = toIsoDate(new Date())
  const [month, setMonth] = useState(today.slice(0, 7))
  const [selected, setSelected] = useState<string | null>(null)
  const stateOf = (session: PlannedSession): State =>
    session.status === 'done' ? 'done' : session.date < today ? 'missed' : 'planned'
  const on = (date: string) => plan.all.filter((session) => session.date === date)
  const title = new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01`))
  const show = (next: string) => {
    setMonth(next)
    setSelected(null)
  }
  return (
    <Card title="Calendrier">
      <div className="month-head">
        <button type="button" aria-label="Mois précédent" onClick={() => show(addMonths(month, -1))}>
          ‹
        </button>
        <strong>{title}</strong>
        <button type="button" aria-label="Mois suivant" onClick={() => show(addMonths(month, 1))}>
          ›
        </button>
      </div>
      <div className="month">
        {WEEKDAYS.map((day) => (
          <span key={day} aria-hidden="true">
            {day[0]}
          </span>
        ))}
        {monthGrid(month).map((date, i) => {
          if (!date) return <span key={i} />
          const [session] = on(date)
          const state = session && stateOf(session)
          return (
            <button
              key={date}
              type="button"
              className={[state, session?.calibration && 'calibration', date === today && 'today'].filter(Boolean).join(' ')}
              aria-label={`${formatDate(date)}${state ? `, ${session.calibration ? 'séance de calibrage' : 'séance'} ${LABELS[state]}` : ''}`}
              aria-pressed={selected === date}
              onClick={() => setSelected(date)}
            >
              {Number(date.slice(8))}
            </button>
          )
        })}
      </div>
      {selected &&
        on(selected).map((session) => {
          // Les séances d'un ancien programme s'affichent sans détail à ouvrir.
          const own = plan.program.id === session.programId
          const { name, template } = describeSession(plan.program, session)
          const open =
            own && session.calibration
              ? session.status === 'planned' ? () => onCalibrate(session.id) : undefined
              : own && template ? () => onOpen(template) : undefined
          const text = (
            <>
              <span className="date">{formatDate(selected)}</span>
              <small>
                {own || session.calibration ? name : 'Séance'} · {LABELS[stateOf(session)]}
              </small>
            </>
          )
          return open ? (
            <button key={session.id} type="button" className="row" onClick={open}>
              {text}
            </button>
          ) : (
            <p key={session.id}>{text}</p>
          )
        })}
      {selected && on(selected).length === 0 && <p>Repos ce jour-là.</p>}
      <ul className="legend" aria-label="Légende">
        <li className="planned">Prévue</li>
        {plan.all.some((session) => session.calibration) && <li className="calibration">Calibrage</li>}
        <li className="done">Faite</li>
        <li className="missed">À rattraper</li>
      </ul>
    </Card>
  )
}
