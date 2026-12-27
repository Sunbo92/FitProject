import { useId } from 'react'
import type { CurrentPlan } from '../db/program'
import { Icon } from './Icon'
import { isDeloadWeek } from '../engines/program'

// Le décor de l'app : un programme est une ascension, chaque semaine un camp, la dernière le sommet.

/** Le sentier, du pied au sommet. */
const TRAIL: [number, number][] = [[52, 262], [118, 246], [180, 238], [146, 214], [200, 202], [262, 190], [222, 164], [268, 142], [250, 108]]

/** Point du sentier après la part `ratio` du chemin. */
function along(ratio: number): [number, number] {
  const lengths = TRAIL.slice(1).map(([x, y], i) => Math.hypot(x - TRAIL[i][0], y - TRAIL[i][1]))
  let left = Math.min(1, Math.max(0, ratio)) * lengths.reduce((a, b) => a + b, 0)
  for (const [i, length] of lengths.entries()) {
    if (left <= length) {
      const part = left / length
      return [TRAIL[i][0] + (TRAIL[i + 1][0] - TRAIL[i][0]) * part, TRAIL[i][1] + (TRAIL[i + 1][1] - TRAIL[i][1]) * part]
    }
    left -= length
  }
  return TRAIL[TRAIL.length - 1]
}

const timeOfDay = (hour: number) => (hour >= 5 && hour < 11 ? 'matin' : hour >= 11 && hour < 17 ? 'jour' : hour >= 17 && hour < 22 ? 'soir' : 'nuit')

const PINES = [[14, 288, 1], [40, 296, 1.3], [306, 284, 1], [336, 292, 1.5], [366, 286, 1.1]]

/** Paysage décoratif. `progress` place le marcheur sur le sentier ; absent, le sentier est vide. */
export function Summit({ progress }: { progress?: number }) {
  const id = useId()
  const line = TRAIL.map((point) => point.join(' ')).join('L')
  const [x, y] = along(progress ?? 0)
  return (
    <svg className={`summit ${timeOfDay(new Date().getHours())}`} viewBox="0 0 390 320" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}ciel`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="sky-top" />
          <stop offset="0.45" className="sky-mid" />
          <stop offset="0.8" className="sky-low" />
        </linearGradient>
        <linearGradient id={`${id}pied`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="foot-top" />
          <stop offset="1" className="foot-low" />
        </linearGradient>
      </defs>
      <rect width="390" height="320" fill={`url(#${id}ciel)`} />
      <g className="stars">
        {[[30, 30], [88, 62], [150, 24], [206, 52], [262, 20], [318, 66], [360, 34], [62, 104], [338, 112]].map(([cx, cy]) => (
          <circle key={cx} cx={cx} cy={cy} r="1.3" />
        ))}
      </g>
      <circle className="sun" cx="108" cy="166" r="30" />
      <path className="far" d="M0 214l34-26 26 14 44-44 30 24 26-14 40 38 60-52 44 40 40-34 46 38v120H0z" />
      <path className="near" d="M0 248l46-30 40 18 40-28 60 44 204-60v120H0z" />
      {/* Le sommet : une face à l'ombre, une face éclairée, la neige en haut. */}
      <path className="rock" d="M58 290L148 186l22 10 46-60 14 4 20-34 26 30 14-2 40 62 18 6 42 88z" />
      <path className="lit" d="M250 106l-20 34-14-4-46 60-22-10L58 290h84l50-46 6-38 34-26 2-34z" />
      <path className="snow" d="M250 106l-20 34-9-3-13 17 14-3 10 8 10-14 9 10 8-14 11 8 14-4-8-11z" />
      <path className="trail" d={`M${line}`} pathLength="1" />
      {progress !== undefined && (
        <path className="trail walked" d={`M${line}`} pathLength="1" strokeDasharray={`${Math.min(1, progress)} 1`} />
      )}
      <path className="flag" d="M250 108V84l15 5-15 6" />
      <path d="M0 278c60-22 130-8 190-10s130-16 200-2v54H0z" fill={`url(#${id}pied)`} />
      {PINES.map(([px, py, size]) => (
        <path key={px} className="pine" d="M0 0l-9 0 6-9h-4l5-8h-3l5-10 5 10h-3l5 8h-4l6 9z" transform={`translate(${px} ${py}) scale(${size})`} />
      ))}
      {progress !== undefined && (
        <g className="walker" transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`}>
          <circle className="halo" r="11" />
          <circle r="6" />
        </g>
      )}
    </svg>
  )
}

/** Part du programme déjà faite, de 0 à 1. */
export function programProgress(plan: CurrentPlan): number {
  const own = plan.all.filter((session) => session.programId === plan.program.id)
  return own.length === 0 ? 0 : own.filter((session) => session.status === 'done').length / own.length
}

/** Les semaines du programme comme les camps d'une ascension ; un boss garde chaque fin de bloc. */
export function Camps({ weeks, current }: { weeks: number; current: number }) {
  return (
    <ol className="camps" aria-label="Semaines du programme">
      {Array.from({ length: weeks }, (_, i) => i + 1).map((week) => (
        <li
          key={week}
          className={week < current ? 'past' : week === current ? 'now' : undefined}
          aria-label={`Semaine ${week}${isDeloadWeek(week) ? ', boss' : ''}`}
          aria-current={week === current ? 'step' : undefined}
        >
          {isDeloadWeek(week) ? <Icon name="couronne" /> : week}
        </li>
      ))}
    </ol>
  )
}
