import { bossBeaten, computeGame, XP, ACHIEVEMENTS, type Game, type GameData } from '../engines/game'
import { questTitle, QUEST_XP } from '../engines/quests'
import type { Workout } from '../engines/workout'
import { AchievementCard, LevelUp, XpBar } from './game'
import { Icon } from './Icon'
import { Card } from './Screen'

/** Ce que la séance apporte : le jeu avec elle, comparé au jeu sans elle. */
export function sessionRewards(data: GameData, session: Workout, now: number) {
  const before = computeGame(data)
  const after = computeGame({ ...data, sessions: [...data.sessions, { ...session, endedAt: now }] })
  return {
    before,
    after,
    leveledUp: after.level > before.level,
    achievements: after.achievements.filter((id) => !before.achievements.includes(id)),
  }
}

export type SessionRewards = ReturnType<typeof sessionRewards>

/** Identifiants à ne plus fêter sur Aujourd'hui. */
export const celebratedIds = ({ after, leveledUp, achievements }: SessionRewards) => [
  ...achievements,
  ...(leveledUp ? [`niveau-${after.level}`] : []),
]

function questLines(before: Game, after: Game, nameOf: (id: string) => string) {
  return after.quests
    .filter((state, i) => state.done && !before.quests[i]?.done)
    .map(({ quest }) => ({ label: questTitle(quest, nameOf), amount: QUEST_XP[quest.type] }))
}

export function Rewards({ rewards, nameOf }: { rewards: SessionRewards; nameOf: (exerciseId: string) => string }) {
  const { before, after, leveledUp, achievements } = rewards
  const report = after.reports.at(-1)!
  const { session } = report
  const quests = questLines(before, after, nameOf)
  const lines = [
    { label: session.express ? 'Séance express' : 'Séance terminée', amount: session.express ? XP.express : XP.session },
    { label: `${report.sets} ${report.sets > 1 ? 'séries validées' : 'série validée'}`, amount: report.sets * XP.set },
    ...(report.rewarded.length > 0
      ? [{ label: report.rewarded.length > 1 ? `${report.rewarded.length} records` : 'Record personnel', amount: report.rewarded.length * XP.record }]
      : []),
    ...quests.map(({ label, amount }) => ({ label: `Quête : ${label}`, amount })),
  ]
  return (
    <>
      {session.boss && (
        <section className={bossBeaten(report) ? 'card boss beaten' : 'card boss'}>
          <h2>
            <Icon name="couronne" />
            {bossBeaten(report) ? 'Boss vaincu !' : 'Le boss résiste'}
          </h2>
          <p>
            {bossBeaten(report)
              ? `${report.records.length > 1 ? `${report.records.length} records battus` : 'Un record battu'} : ton bloc de 4 semaines se termine en beauté.`
              : 'Pas de record cette fois, mais le bloc est terminé et l’XP est à toi. Revanche dans 4 semaines.'}
          </p>
        </section>
      )}
      {leveledUp && <LevelUp level={after} />}
      <Card title={`+${after.xp - before.xp} XP`} className="xp-total">
        <ul className="xp-lines">
          {lines.map(({ label, amount }) => (
            <li key={label}>
              <span>{label}</span>
              <span className="reward">+{amount}</span>
            </li>
          ))}
        </ul>
        <XpBar value={after.current} max={after.needed} label={`XP vers le niveau ${after.level + 1}`} />
      </Card>
      {ACHIEVEMENTS.filter((a) => achievements.includes(a.id)).map((a) => (
        <AchievementCard key={a.id} title={a.title} description={a.description} unlocked />
      ))}
    </>
  )
}
