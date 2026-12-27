import { Card, Screen } from '../components/Screen'
import { StorageStatus } from '../components/StorageStatus'
import { WakeLockTest } from '../components/WakeLockTest'

export function Profile() {
  return (
    <Screen title="Profil">
      <Card title="Écran allumé">
        <WakeLockTest />
      </Card>
      <Card title="Données">
        <StorageStatus />
      </Card>
    </Screen>
  )
}
