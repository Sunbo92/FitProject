import { useEffect, useState } from 'react'
import { BlockReportView } from './components/BlockReportView'
import { TabBar, type TabId } from './components/TabBar'
import { UpdateBanner } from './components/UpdateBanner'
import { useGame } from './components/useGame'
import { usePlan } from './components/usePlan'
import { useToday } from './components/useToday'
import { db } from './db/db'
import { activeSession, startSession } from './db/workout'
import type { SessionTemplate } from './engines/program'
import type { Form } from './engines/workout'
import { Calibration } from './screens/Calibration'
import { FormCheck } from './screens/FormCheck'
import { Meals } from './screens/Meals'
import { Profile } from './screens/Profile'
import { Program } from './screens/Program'
import { Progress } from './screens/Progress'
import { Questionnaire } from './screens/Questionnaire'
import { Today } from './screens/Today'
import type { ScreenProps } from './screens/types'
import { Workout } from './screens/Workout'

/** iOS peut fermer l'app en arrière-plan : une séance récente se rouvre toute seule. */
const RESUME_MS = 3 * 3600_000

const SCREENS: Record<TabId, (props: ScreenProps) => React.JSX.Element> = {
  today: Today,
  program: Program,
  progress: Progress,
  meals: Meals,
  profile: Profile,
}

export function App() {
  const today = useToday()
  const [tab, setTab] = useState<TabId>('today')
  const [questionnaire, setQuestionnaire] = useState(false)
  const [workout, setWorkout] = useState(false)
  /** Séance choisie, en attente de la forme du jour. */
  const [asking, setAsking] = useState<{ template: SessionTemplate; express: boolean }>()
  const [calibration, setCalibration] = useState<{ sessionId?: number }>()
  /** Séance boss qu'on vient de terminer : son bilan de bloc s'affiche. */
  const [blockEnd, setBlockEnd] = useState<number | null>(null)
  const plan = usePlan()
  const gameState = useGame()
  const Screen = SCREENS[tab]

  useEffect(() => {
    void activeSession(db).then((session) => {
      if (session && Date.now() - session.startedAt < RESUME_MS) setWorkout(true)
    })
  }, [])

  const start = async (form: Form) => {
    if (!asking) return
    await startSession(db, asking.template, today, Date.now(), asking.express, form)
    setAsking(undefined)
    setWorkout(true)
    window.scrollTo(0, 0)
  }

  if (workout) {
    return (
      <main className="fullscreen">
        <Workout
          gameData={gameState?.data}
          onBlockEnd={setBlockEnd}
          onClose={() => {
            setWorkout(false)
            setTab('today')
            window.scrollTo(0, 0)
          }}
        />
      </main>
    )
  }

  if (asking) {
    return (
      <main className="fullscreen">
        <FormCheck {...asking} onCancel={() => setAsking(undefined)} onStart={start} />
      </main>
    )
  }

  if (calibration) {
    return (
      <main className="fullscreen">
        <Calibration
          sessionId={calibration.sessionId}
          onClose={() => {
            setCalibration(undefined)
            setTab('today')
            window.scrollTo(0, 0)
          }}
        />
      </main>
    )
  }

  if (blockEnd !== null) {
    return (
      <main className="fullscreen">
        <BlockReportView
          sessionId={blockEnd}
          onClose={() => {
            setBlockEnd(null)
            window.scrollTo(0, 0)
          }}
        />
      </main>
    )
  }

  if (questionnaire) {
    return (
      <main className="fullscreen">
        <Questionnaire
          profile={plan?.profile}
          onCancel={() => setQuestionnaire(false)}
          onSaved={() => {
            setQuestionnaire(false)
            setTab('program')
          }}
        />
      </main>
    )
  }
  return (
    <>
      <UpdateBanner />
      <main>
        <Screen
          onQuestionnaire={() => setQuestionnaire(true)}
          onStart={(template, express) => {
            setAsking({ template, express })
            window.scrollTo(0, 0)
          }}
          onResume={() => setWorkout(true)}
          onCalibrate={(sessionId) => setCalibration({ sessionId })}
          gameState={gameState}
        />
      </main>
      <TabBar
        current={tab}
        onSelect={(next) => {
          setTab(next)
          window.scrollTo(0, 0)
        }}
      />
    </>
  )
}
