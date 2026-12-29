import { EXERCISE_BY_ID } from '../data/exercises'
import { db } from '../db/db'
import { markCelebrated, markReportRead } from '../db/game'
import type { CurrentPlan } from '../db/program'
import { coachMessage, reportDue, weekReport } from '../engines/coach'
import { addDays, formatDate } from '../engines/dates'
import { ACHIEVEMENTS } from '../engines/game'
import { describeSession } from '../engines/program'
import { sessionLoad } from '../engines/recovery'
import { QUEST_XP, questTitle } from '../engines/quests'
import { formatNumber, weekStart } from '../engines/tracking'
import { CoachParrot } from './Crew'
import { AchievementCard, LevelUp, QuestCard } from './game'
import { Card } from './Screen'
import type { GameState } from './useGame'
import { useRecovery } from './useRecovery'

export const exerciseName = (id: string) => EXERCISE_BY_ID.get(id)?.name ?? id

const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`

/** Niveau et succès gagnés hors d'une séance (pesée, quête, bilan), annoncés une seule fois. */
export function Celebration({ state: { data, game, celebrated } }: { state: GameState }) {
  const achievements = ACHIEVEMENTS.filter((a) => game.achievements.includes(a.id) && !celebrated.includes(a.id))
  const levelId = `niveau-${game.level}`
  const newLevel = game.level > 1 && !celebrated.includes(levelId)
  if (achievements.length === 0 && !newLevel) return null
  return (
    <>
      {newLevel && <LevelUp level={game} />}
      {achievements.map((a) => (
        <AchievementCard key={a.id} title={a.title} description={a.description} unlocked />
      ))}
      <button
        type="button"
        className="secondary celebrate"
        onClick={() => void markCelebrated(db, [...achievements.map((a) => a.id), ...(newLevel ? [levelId] : [])], data.today)}
      >
        Continuer
      </button>
    </>
  )
}

export function CoachCard({ state: { data, game }, plan }: { state: GameState; plan: CurrentPlan }) {
  // La même séance que celle proposée sur Aujourd'hui.
  const pending = [...plan.missed, ...plan.upcoming]
  const [next] = pending
  const recovery = useRecovery()
  const load = next && recovery ? sessionLoad(next, recovery) : { boss: false, deload: false }
  const message = coachMessage({
    today: data.today,
    game,
    goal: plan.profile.goal,
    tone: plan.profile.tone,
    measures: data.measures,
    library: data.library,
    ...(next && {
      next: {
        date: next.date,
        name: describeSession(plan.program, next).name,
        deload: load.deload,
        boss: load.boss,
        calibration: !!next.calibration,
      },
    }),
  })
  return (
    <div className="coach">
      <CoachParrot />
      <Card title="Le mot du coach">
        <p>{message.text}</p>
      </Card>
    </div>
  )
}

export function QuestBoard({ state: { game } }: { state: GameState }) {
  const { quests, streak } = game
  if (quests.length === 0) return null
  return (
    <section className="card quests">
      <h2 className="section">
        Quêtes de la semaine
        {streak.current > 0 && <span className="streak">{plural(streak.current, 'semaine réussie', 'semaines d’affilée')}</span>}
      </h2>
      {quests.map(({ quest, value }) => (
        <QuestCard
          key={quest.type}
          title={questTitle(quest, exerciseName)}
          reward={QUEST_XP[quest.type]}
          value={Math.min(value, quest.target)}
          target={quest.target}
        />
      ))}
    </section>
  )
}

const signed = (value: number, unit: string) => `${value > 0 ? '+' : value < 0 ? '−' : ''}${formatNumber(Math.abs(value))} ${unit}`

export function WeekReportCard({ state: { data, game }, plan }: { state: GameState; plan: CurrentPlan }) {
  const read = data.quests.filter((q) => q.type === 'bilan').map((q) => q.period)
  const start = reportDue(game, read, data.today)
  if (!start) return null
  const report = weekReport(game, data.measures, start, data.library, plan.profile.goal)
  const following = addDays(start, 7)
  const planned = plan.all.filter((s) => s.programId === plan.program.id && weekStart(s.date) === following).length
  return (
    <Card title="Bilan de la semaine" icon="coffre">
      <p className="date">Semaine du {formatDate(start)}</p>
      <p className="target">{report.highlight}</p>
      <ul>
        <li>
          Séances : {report.sessions} sur {report.target}
          {report.success ? ', semaine réussie ✓' : report.joker ? ', ton joker du mois protège ta série' : ''}
        </li>
        {report.volumeKg > 0 && <li>{report.volumeKg.toLocaleString('fr-FR')} kg soulevés</li>}
        {report.cardioMinutes > 0 && <li>{report.cardioMinutes} minutes de cardio</li>}
        {report.records.length > 0 && <li>{plural(report.records.length, 'record', 'records')} : {report.records.map(exerciseName).join(', ')}</li>}
        {report.boss && <li>{report.boss === 'beaten' ? 'Boss de fin de bloc vaincu' : 'Boss affronté, revanche dans 4 semaines'}</li>}
        {report.weightDelta !== undefined && <li>Poids : {signed(report.weightDelta, 'kg')}</li>}
        {report.waistDelta !== undefined && <li>Tour de taille : {signed(report.waistDelta, 'cm')}</li>}
        <li>{report.xp} XP gagnés</li>
      </ul>
      {planned > 0 && (
        <p className="after-list">
          {following > data.today ? 'La semaine prochaine' : 'Cette semaine'} : {plural(planned, 'séance', 'séances')} au programme.
        </p>
      )}
      <button type="button" className="secondary" onClick={() => void markReportRead(db, start)}>
        C’est lu : +{QUEST_XP.bilan} XP
      </button>
    </Card>
  )
}
