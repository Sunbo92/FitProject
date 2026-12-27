import { useState } from 'react'
import { CalendarExport } from '../components/CalendarExport'
import { ExerciseLibrary } from '../components/ExerciseLibrary'
import { MonthCalendar } from '../components/MonthCalendar'
import { PostponeNotice, usePostpone } from '../components/postpone'
import { Card, Screen } from '../components/Screen'
import { SessionDetail } from '../components/SessionDetail'
import { Route } from '../components/Voyage'
import { usePlan } from '../components/usePlan'
import { db } from '../db/db'
import { createProgram, type CurrentPlan } from '../db/program'
import { formatDate, toIsoDate } from '../engines/dates'
import { GOALS } from '../engines/profile'
import { isDeloadWeek, type SessionTemplate } from '../engines/program'
import type { ScreenProps } from './types'

function Plan({ plan, onOpen }: { plan: CurrentPlan; onOpen: (template: SessionTemplate) => void }) {
  const { profile, program, upcoming, missed } = plan
  const templateOf = (key: string) => program.templates.find((template) => template.key === key)!
  const pending = [...missed, ...upcoming]
  const week = pending[0]?.week
  const today = toIsoDate(new Date())
  const postpone = usePostpone()
  return (
    <>
      {week !== undefined && <Route weeks={program.weeks} current={week} />}
      <p>
        {GOALS[profile.goal]} · {profile.trainingDays.length} séances par semaine · {program.weeks} semaines.{' '}
        {program.guided
          ? 'On commence surtout sur des machines guidées, plus sûres pour apprendre les gestes.'
          : 'Tu connais les gestes : les poids libres arrivent.'}
      </p>
      {week === undefined ? (
        <Card title="Programme terminé">
          <p>Tes {program.weeks} semaines sont passées. On enchaîne avec la suite.</p>
          <button type="button" className="primary" onClick={() => void createProgram(db, profile, today, today)}>
            Créer la suite
          </button>
        </Card>
      ) : (
        <Card title={`Semaine ${week} sur ${program.weeks}${isDeloadWeek(week) ? ' · allégée' : ''}`}>
          {pending
            .filter((session) => session.week === week)
            .map((session) => {
              const template = templateOf(session.templateKey)
              return (
                <div key={session.id} className="meal">
                  <button type="button" className="row" onClick={() => onOpen(template)}>
                    <span className="date">{formatDate(session.date)}</span>
                    <small>
                      {template.name} · {template.exercises.length} exercices · {template.estimatedMinutes} min
                    </small>
                    {session.date < today && <small className="warning">À rattraper</small>}
                  </button>
                  <button type="button" className="change" onClick={() => postpone.run(session.id)}>
                    Reporter
                  </button>
                </div>
              )
            })}
          <PostponeNotice {...postpone} />
        </Card>
      )}
      <MonthCalendar plan={plan} onOpen={onOpen} />
      {pending.length > 0 && <CalendarExport plan={plan} />}
      <Card title="Tes séances types">
        <p>Elles s’enchaînent dans cet ordre, puis on recommence.</p>
        {program.templates.map((template) => (
          <button key={template.key} type="button" className="row" onClick={() => onOpen(template)}>
            {template.name}
            <small>
              {template.exercises.length} exercices · {template.estimatedMinutes} min
            </small>
          </button>
        ))}
      </Card>
    </>
  )
}

export function Program({ onQuestionnaire, onStart }: ScreenProps) {
  const [library, setLibrary] = useState(false)
  const [opened, setOpened] = useState<SessionTemplate | null>(null)
  const plan = usePlan()
  if (library) return <ExerciseLibrary onClose={() => setLibrary(false)} />
  if (opened) return <SessionDetail template={opened} onBack={() => setOpened(null)} onStart={onStart} />
  return (
    <Screen title="Programme">
      {plan && <Plan plan={plan} onOpen={setOpened} />}
      {plan === null && (
        <Card title="Pas encore de programme">
          <p>Réponds à quelques questions et je prépare tes 8 premières semaines.</p>
          <button type="button" className="primary" onClick={onQuestionnaire}>
            Créer mon programme
          </button>
        </Card>
      )}
      <Card title="Exercices" icon="haltere">
        <p>Comment régler chaque machine, faire le geste et par quoi le remplacer.</p>
        <button type="button" className="secondary" onClick={() => setLibrary(true)}>
          Voir les exercices
        </button>
      </Card>
    </Screen>
  )
}
