import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { BlockReportView } from '../components/BlockReportView'
import { BodyProgress } from '../components/BodyProgress'
import { ExerciseProgress } from '../components/ExerciseProgress'
import { Choices } from '../components/form'
import { HeroView } from '../components/HeroView'
import { Screen } from '../components/Screen'
import { SessionHistory } from '../components/SessionHistory'
import { usePlan } from '../components/usePlan'
import { db } from '../db/db'
import { finishedSessions } from '../db/workout'
import { formatDate, toIsoDate } from '../engines/dates'
import type { ScreenProps } from './types'

const VIEWS = [['sessions', 'Séances'], ['exercises', 'Exercices'], ['body', 'Corps'], ['hero', 'Héros']] as const

export function Progress({ gameState }: ScreenProps) {
  const [view, setView] = useState<(typeof VIEWS)[number][0]>('sessions')
  const plan = usePlan()
  const sessions = useLiveQuery(() => finishedSessions(db))
  const measures = useLiveQuery(() => db.measures.toArray())
  const today = toIsoDate(new Date())
  const [blockId, setBlockId] = useState<number | null>(null)
  if (blockId !== null) return <BlockReportView sessionId={blockId} onClose={() => setBlockId(null)} />
  const bosses = sessions?.filter((s) => s.boss).toSorted((a, b) => a.startedAt - b.startedAt) ?? []
  return (
    <Screen title="Progression">
      <Choices segmented label="Affichage" options={VIEWS} selected={[view]} onToggle={setView} />
      {view === 'sessions' && bosses.map((boss, i) => (
        <button key={boss.id} type="button" className="row" onClick={() => setBlockId(boss.id)}>
          Bilan du bloc {i + 1}
          <small className="date">{formatDate(boss.date)}</small>
        </button>
      )).toReversed()}
      {sessions && view === 'sessions' && <SessionHistory sessions={sessions} today={today} weeks={gameState?.game.weeks} goal={gameState?.game.quests.find(({ quest }) => quest.type === 'semaine')?.quest.target ?? plan?.profile.trainingDays.length} />}
      {sessions && view === 'exercises' && <ExerciseProgress sessions={sessions} />}
      {measures && view === 'body' && <BodyProgress measures={measures} today={today} />}
      {gameState && view === 'hero' && <HeroView game={gameState.game} />}
    </Screen>
  )
}
