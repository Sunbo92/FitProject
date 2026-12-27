// Briques visuelles du jeu. Affichage seul : les règles (XP, niveaux, quêtes) sont dans src/engines.
import type { Gauge, Level } from '../engines/game'
import { Icon } from './Icon'

export function LevelBadge({ level }: { level: number }) {
  return (
    <span className="level" aria-label={`Niveau ${level}`}>
      <small>NIV.</small>
      {level}
    </span>
  )
}

export function XpBar({ value, max, label = 'XP' }: { value: number; max: number; label?: string }) {
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0
  return (
    <div className="xp">
      <div className="xp-track" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={value}>
        <div style={{ width: `${ratio * 100}%` }} />
      </div>
      <span>
        {value} / {max} {label}
      </span>
    </div>
  )
}

export function QuestCard({ title, reward, value, target }: { title: string; reward: number; value: number; target: number }) {
  return (
    <section className={value >= target ? 'quest done' : 'quest'}>
      <div className="quest-head">
        <h3>
          {value >= target && <Icon name="coche" />}
          {title}
        </h3>
        <span className="reward">+{reward} XP</span>
      </div>
      <XpBar value={value} max={target} label="fait" />
    </section>
  )
}

export function AchievementCard({ title, description, unlocked }: { title: string; description: string; unlocked: boolean }) {
  return (
    <section className={unlocked ? 'card achievement' : 'card achievement locked'}>
      <span className="medal" aria-hidden="true">
        <Icon name={unlocked ? 'etoile' : 'cadenas'} />
      </span>
      <div>
        <h2>{title}</h2>
        <p>{description}</p>
      </div>
    </section>
  )
}

/** Niveau, rang et barre d'XP du personnage. */
export function PlayerBar({ level }: { level: Level }) {
  return (
    <div className="player">
      <LevelBadge level={level.level} />
      <div className="player-info">
        <strong>{level.rank}</strong>
        <XpBar value={level.current} max={level.needed} />
      </div>
    </div>
  )
}

export function GaugeRow({ label, gauge, unit, source }: { label: string; gauge: Gauge; unit?: string; source?: string }) {
  return (
    <div className="gauge">
      <span>{label}</span>
      <b>niv. {gauge.level}</b>
      <div
        className="xp-track"
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={gauge.max}
        aria-valuenow={gauge.value}
      >
        <div style={{ width: `${(gauge.value / gauge.max) * 100}%` }} />
      </div>
      {unit && (
        <small>
          {gauge.value} / {gauge.max} {unit}
          {source && ` : ${source}`}
        </small>
      )}
    </div>
  )
}

export function LevelUp({ level }: { level: Pick<Level, 'level' | 'rank'> }) {
  return (
    <section className="card level-up" role="status">
      <LevelBadge level={level.level} />
      <div>
        <h2>Niveau {level.level} atteint !</h2>
        <p>Rang : {level.rank}</p>
      </div>
    </section>
  )
}
