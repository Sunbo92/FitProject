import { useLayoutEffect, useState } from 'react'
import { EXERCISE_BY_ID } from '../data/exercises'
import { db, type Session } from '../db/db'
import { deleteSession } from '../db/tracking'
import { formatDate } from '../engines/dates'
import type { Week } from '../engines/game'
import { attendance, formatNumber, formatSet, unitOf, weekStart } from '../engines/tracking'
import { FEELINGS, summarize } from '../engines/workout'
import { ConfirmButton } from './ConfirmButton'
import { Card } from './Screen'

const facts = (session: Session) => {
  const { seconds, sets, volumeKg } = summarize(session, [], session.endedAt!)
  return [`${Math.max(1, Math.round(seconds / 60))} min`, `${sets} séries`, ...(volumeKg ? [`${volumeKg.toLocaleString('fr-FR')} kg soulevés`] : [])].join(' · ')
}

interface Props {
  sessions: Session[]
  today: string
  /** Objectif de la semaine en cours. */
  goal?: number
  /** Semaines du jeu : chacune garde l'objectif qu'elle avait. */
  weeks?: Week[]
}

function Attendance({ sessions, today, goal, weeks: played = [] }: Props) {
  const weeks = attendance(sessions, today).map((week) => {
    const known = played.find(({ start }) => start === week.start)
    // Les séances de calibrage comptent aussi : le jeu les connaît.
    return { ...week, done: known?.done ?? week.done, target: week.start === weekStart(today) ? goal : (known?.target ?? goal) }
  })
  const current = weeks.at(-1)?.done ?? 0
  const top = Math.max(1, ...weeks.map((w) => Math.max(w.done, w.target ?? 0)))
  return (
    <Card title="Assiduité">
      <p>
        Cette semaine : <strong>{current}</strong>
        {goal ? ` sur ${goal} ${goal > 1 ? 'séances prévues' : 'séance prévue'}` : current > 1 ? ' séances' : ' séance'}.
        {goal && current >= goal ? ' Objectif tenu ✓' : ''}
      </p>
      <ol className="weeks" aria-label="Séances par semaine">
        {weeks.map(({ start, done, target }) => (
          <li key={start} aria-label={`Semaine du ${formatDate(start)} : ${done}`}>
            <b>{done}</b>
            <div className="bar-track">
              <div className={target && done >= target ? 'full' : undefined} style={{ height: `${(done / top) * 100}%` }} />
            </div>
            <small>{start === weekStart(today) ? 'auj.' : `${start.slice(8)}/${start.slice(5, 7)}`}</small>
          </li>
        ))}
      </ol>
    </Card>
  )
}

function Detail({ session, onBack }: { session: Session; onBack: () => void }) {
  const feeling = (value: Session['feeling']) => FEELINGS.find(([key]) => key === value)?.[1].toLowerCase()
  return (
    <>
      <button type="button" className="back" onClick={onBack}>‹ Toutes les séances</button>
      <h2 className="date">{formatDate(session.date)}</h2>
      <p>
        {session.name}{session.express && ' (express)'} · {facts(session)}
        {session.feeling && ` · ressenti ${feeling(session.feeling)}`}
        {session.calories !== undefined && ` · ${session.calories} kcal`}
      </p>
      {session.exercises.filter((e) => e.done.length > 0).map((entry, i) => {
        const exercise = EXERCISE_BY_ID.get(entry.exerciseId)!
        return (
          <Card key={i} title={exercise.name}>
            <p>{entry.done.map((set) => formatSet(set, unitOf(exercise))).join(' · ')}</p>
          </Card>
        )
      })}
      {session.cardio?.done && (
        <Card title={EXERCISE_BY_ID.get(session.cardio.exerciseId)!.name}>
          <p>{formatNumber(session.cardio.minutes)} minutes</p>
        </Card>
      )}
      <ConfirmButton
        label="Supprimer cette séance"
        confirm="Toucher encore pour supprimer définitivement"
        onConfirm={() => void deleteSession(db, session.id).then(onBack)}
      />
    </>
  )
}

export function SessionHistory(props: Props) {
  const { sessions } = props
  const [openedId, setOpenedId] = useState<number | null>(null)
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [openedId])
  const opened = sessions.find((s) => s.id === openedId)
  if (opened) return <Detail session={opened} onBack={() => setOpenedId(null)} />
  return (
    <>
      <Attendance {...props} />
      {sessions.length === 0 && <p>Ta première séance terminée apparaîtra ici.</p>}
      {sessions.toSorted((a, b) => b.startedAt - a.startedAt).map((session) => (
        <button key={session.id} type="button" className="row" onClick={() => setOpenedId(session.id)}>
          <span className="date">{formatDate(session.date)}</span>
          <small>{session.name}{session.express && ' (express)'}</small>
          <small>{facts(session)}</small>
        </button>
      ))}
    </>
  )
}
