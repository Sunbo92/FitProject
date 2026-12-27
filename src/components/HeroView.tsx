import { MUSCLE_GROUPS, type MuscleGroup } from '../engines/exercises'
import { ACHIEVEMENTS, ATTRIBUTES, type AttributeId, type Game } from '../engines/game'
import { AchievementCard, GaugeRow, PlayerBar } from './game'
import { Card } from './Screen'

/** Fiche du personnage : niveau, attributs, muscles et succès. */
export function HeroView({ game }: { game: Game }) {
  const { streak, strength, achievements } = game
  const muscles = (Object.keys(MUSCLE_GROUPS) as MuscleGroup[]).filter((group) => group !== 'cardio')
  return (
    <>
      <PlayerBar level={game} />
      <Card title="En bref">
        <p>
          {game.xp.toLocaleString('fr-FR')} XP au total · série en cours : {streak.current} {streak.current > 1 ? 'semaines' : 'semaine'} · meilleure
          série : {streak.best}
        </p>
        {strength !== null && (
          <p>
            Score de force : <strong className="record">{strength}</strong>. 100 correspond à tes débuts, 110 veut dire 10 % de mieux.
          </p>
        )}
      </Card>
      <Card title="Attributs">
        {(Object.keys(ATTRIBUTES) as AttributeId[]).map((id) => (
          <GaugeRow key={id} label={ATTRIBUTES[id].label} gauge={game.attributes[id]} unit={ATTRIBUTES[id].unit} />
        ))}
      </Card>
      <Card title="Muscles">
        {muscles.map((group) => (
          <GaugeRow key={group} label={MUSCLE_GROUPS[group]} gauge={game.muscles[group] ?? { level: 1, value: 0, max: 1 }} />
        ))}
        <p className="hint">Chaque série validée fait progresser le muscle travaillé.</p>
      </Card>
      <h2 className="section">
        Succès
        <span className="streak">
          {achievements.length} sur {ACHIEVEMENTS.length}
        </span>
      </h2>
      {ACHIEVEMENTS.toSorted((a, b) => Number(achievements.includes(b.id)) - Number(achievements.includes(a.id))).map((a) => (
        <AchievementCard key={a.id} title={a.title} description={a.description} unlocked={achievements.includes(a.id)} />
      ))}
    </>
  )
}
