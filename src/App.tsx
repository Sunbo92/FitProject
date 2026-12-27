import { useState } from 'react'
import { TabBar, type TabId } from './components/TabBar'
import { UpdateBanner } from './components/UpdateBanner'
import { usePlan } from './components/usePlan'
import { Meals } from './screens/Meals'
import { Profile } from './screens/Profile'
import { Program } from './screens/Program'
import { Progress } from './screens/Progress'
import { Questionnaire } from './screens/Questionnaire'
import { Today } from './screens/Today'
import type { ScreenProps } from './screens/types'

const SCREENS: Record<TabId, (props: ScreenProps) => React.JSX.Element> = {
  today: Today,
  program: Program,
  progress: Progress,
  meals: Meals,
  profile: Profile,
}

export function App() {
  const [tab, setTab] = useState<TabId>('today')
  const [questionnaire, setQuestionnaire] = useState(false)
  const plan = usePlan()
  const Screen = SCREENS[tab]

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
        <Screen onQuestionnaire={() => setQuestionnaire(true)} />
      </main>
      <TabBar current={tab} onSelect={setTab} />
    </>
  )
}
