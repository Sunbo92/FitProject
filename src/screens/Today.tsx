import { LevelBadge, XpBar } from '../components/game'
import { Card, Screen } from '../components/Screen'

export function Today() {
  return (
    <Screen title="Aujourd'hui">
      {/* Emplacement niveau et XP : valeurs de départ, calculées plus tard depuis le journal d'XP. */}
      <div className="player">
        <LevelBadge level={1} />
        <XpBar value={0} max={100} />
      </div>
      <Card title="Prêt à commencer">
        <p>Ta séance du jour et le mot du coach s’afficheront ici.</p>
      </Card>
    </Screen>
  )
}
