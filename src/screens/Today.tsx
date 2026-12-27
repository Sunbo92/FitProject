import { Card, Screen } from '../components/Screen'

export function Today() {
  return (
    <Screen title="Aujourd'hui">
      <Card title="Prêt à commencer">
        <p>Ta séance du jour et le mot du coach s’afficheront ici.</p>
      </Card>
    </Screen>
  )
}
