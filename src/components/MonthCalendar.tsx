import { useState } from 'react'
import type { PlannedSession } from '../db/db'
import type { CurrentPlan } from '../db/program'
import { formatDate, toIsoDate, WEEKDAYS } from '../engines/dates'
import type { SessionTemplate } from '../engines/program'
import { addMonths, monthGrid } from '../engines/schedule'
import { Card } from './Screen'

type State = 'planned' | 'done' | 'missed'
const LABELS: Record<State, string> = { planned: 'prévue', done: 'faite', missed: 'manquée' }

export function MonthCalendar({ plan, onOpen }: { plan: CurrentPlan; onOpen: (template: SessionTemplate) => void }) {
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
              className={[state, date === today && 'today'].filter(Boolean).join(' ')}
              aria-label={`${formatDate(date)}${state ? `, séance ${LABELS[state]}` : ''}`}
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
          const template = plan.program.id === session.programId
            ? plan.program.templates.find((item) => item.key === session.templateKey)
            : undefined
          const text = (
            <>
              <span className="date">{formatDate(selected)}</span>
              <small>
                {template?.name ?? 'Séance'} · {LABELS[stateOf(session)]}
              </small>
            </>
          )
          return template ? (
            <button key={session.id} type="button" className="row" onClick={() => onOpen(template)}>
              {text}
            </button>
          ) : (
            <p key={session.id}>{text}</p>
          )
        })}
      {selected && on(selected).length === 0 && <p>Repos ce jour-là.</p>}
      <ul className="legend" aria-label="Légende">
        <li className="planned">Prévue</li>
        <li className="done">Faite</li>
        <li className="missed">À rattraper</li>
      </ul>
    </Card>
  )
}
