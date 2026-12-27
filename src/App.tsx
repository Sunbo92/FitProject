import { useState } from 'react'
import { TabBar, type TabId } from './components/TabBar'
import { UpdateBanner } from './components/UpdateBanner'
import { Profile } from './screens/Profile'
import { Program } from './screens/Program'
import { Progress } from './screens/Progress'
import { Meals } from './screens/Meals'
import { Today } from './screens/Today'

const SCREENS: Record<TabId, () => React.JSX.Element> = {
  today: Today,
  program: Program,
  progress: Progress,
  meals: Meals,
  profile: Profile,
}

export function App() {
  const [tab, setTab] = useState<TabId>('today')
  const Screen = SCREENS[tab]
  return (
    <>
      <UpdateBanner />
      <main>
        <Screen />
      </main>
      <TabBar current={tab} onSelect={setTab} />
    </>
  )
}
