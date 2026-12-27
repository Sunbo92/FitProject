import { useId } from 'react'
import type { CurrentPlan } from '../db/program'
import { isDeloadWeek } from '../engines/program'
import { PirateBody } from './Crew'
import { Icon } from './Icon'

// Le décor de l'app : un programme est une traversée, chaque semaine une île, la dernière le trésor.
// Dessins originaux : ne reprendre aucun personnage, emblème ou objet d'une œuvre existante.

type Point = [number, number]

/** La route, en deux courbes, du port à l'île au trésor. */
const ROUTE: [Point, Point, Point, Point][] = [
  [[84, 246], [160, 268], [246, 244], [192, 218]],
  [[192, 218], [146, 196], [206, 184], [276, 184]],
]

/** Point de la route après la part `ratio` du chemin. */
function along(ratio: number): Point {
  const position = Math.min(1, Math.max(0, ratio)) * ROUTE.length
  const index = Math.min(ROUTE.length - 1, Math.floor(position))
  const t = position - index
  const weights = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t ** 2 * (1 - t), t ** 3]
  const axis = (i: 0 | 1) => ROUTE[index].reduce((sum, point, k) => sum + point[i] * weights[k], 0)
  return [axis(0), axis(1)]
}

const timeOfDay = (hour: number) => (hour >= 5 && hour < 11 ? 'matin' : hour >= 11 && hour < 17 ? 'jour' : hour >= 17 && hour < 22 ? 'soir' : 'nuit')

/** Le navire de l'app, ancré sur sa ligne de flottaison. Son emblème : un haltère sur deux os. */
function Ship() {
  return (
    <g className="ship">
      <path className="line" d="M-6-14v-78M26-14v-50" />
      <path className="red" d="M-6-92l-22 4 6 5-6 6 22-3z" />
      <path className="cream" d="M-34-74c18 7 38 7 54 0 8 16 7 33 0 46-17-6-37-6-54 0 6-15 6-31 0-46z" />
      <path className="red" d="M22-62c12 2 20 0 26-3 3 12 2 24-3 33-8-3-17-3-24 0 4-10 4-20 1-30z" />
      <path className="emblem" d="M-20-51H8M-16-60v18M4-60v18" />
      <path className="brown" d="M-46-30h20l3 10h46l24-10c-2 18-10 30-22 34h-48c-14-4-22-16-23-34z" />
      <path className="gold" d="M-45-20l22 8h46l20-7-3 8-17 6h-46l-19-7z" />
      <path className="dark" d="M-41-26h9v5h-9z" />
      <path className="foam" d="M-52 4c8-6 14-6 20 0 8-6 16-6 24 0 8-6 16-6 24 0 8-6 18-6 30 0-8 7-90 7-98 0z" />
    </g>
  )
}

/** Un coffre ouvert, débordant d'or. */
function Chest() {
  return (
    <g className="chest">
      <path className="brown" d="M-44-34c-6-30 8-44 26-44h40c18 0 30 14 24 44z" />
      <path className="gold" d="M-46-26c4-16 14-14 18-22 8-8 14 0 20-6 8-6 14 4 22 2 10-2 14 10 22 12 8 4 8 10 10 14z" />
      <path className="line" d="M-26-34a6 6 0 1 0 .1 0M4-38a6 6 0 1 0 .1 0M26-32a5 5 0 1 0 .1 0" />
      <path className="brown" d="M-48-28h96l-5 34h-86z" />
      <path className="gold" d="M-9-34H9v18H-9zM-48-28h12l3 34h-10zM36-28h12l-5 34H33z" />
      <path className="dark" d="M-2-28h4v7h-4z" />
    </g>
  )
}

const CLOUD = 'M0 0c-16 0-18-20-3-22 0-16 22-20 28-8 8-12 30-8 30 8 16-4 24 20 6 22z'
const RAYS = Array.from({ length: 12 }, (_, i) => (i * Math.PI) / 6)

/**
 * Scène marine. `progress` place le navire sur la route ; absent, il attend au port.
 * `treasure` : arrivée de fin de séance, avec le butin au premier plan.
 */
export function Voyage({ progress = 0, treasure = false, rank = 0 }: { progress?: number; treasure?: boolean; rank?: number }) {
  const id = useId()
  const [x, y] = treasure ? [70, 214] : along(progress)
  // Plus le navire est loin, plus il est petit.
  const size = treasure ? 0.6 : 0.55 + ((y - 184) / 66) * 0.42
  const route = ROUTE.map(([, a, b, end]) => `C${a} ${b} ${end}`).join('')
  return (
    <svg className={`voyage ${timeOfDay(new Date().getHours())}`} viewBox="0 0 390 320" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <linearGradient id={`${id}ciel`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="sky-top" />
          <stop offset="0.53" className="sky-low" />
        </linearGradient>
        <linearGradient id={`${id}mer`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className="sea-far" />
          <stop offset="1" className="sea-near" />
        </linearGradient>
      </defs>
      <rect width="390" height="320" fill={`url(#${id}ciel)`} />
      <g className="rays" transform="translate(300 150)">
        {RAYS.map((angle) => (
          <path key={angle} d={`M0 0L${(420 * Math.cos(angle)).toFixed(1)} ${(420 * Math.sin(angle)).toFixed(1)}L${(420 * Math.cos(angle + 0.26)).toFixed(1)} ${(420 * Math.sin(angle + 0.26)).toFixed(1)}z`} />
        ))}
      </g>
      <g className="stars">
        {[[26, 24], [92, 14], [170, 30], [236, 16], [352, 22], [190, 74], [330, 60]].map(([cx, cy]) => (
          <circle key={cx} cx={cx} cy={cy} r="1.6" />
        ))}
      </g>
      <circle className="sun" cx="300" cy="118" r="26" />
      <path className="cloud" d={CLOUD} transform="translate(-14 168) scale(1.05)" />
      <path className="cloud" d={CLOUD} transform="translate(128 168) scale(1.05)" />
      <path className="cloud" d={CLOUD} transform="translate(340 146) scale(.9)" />
      <path d="M0 168h390v152H0z" fill={`url(#${id}mer)`} />
      <path className="line" d="M0 168h390" />
      <path className="wave" d="M24 186q10-6 20 0t20 0M150 180q8-5 16 0t16 0M338 206q10-6 20 0t20 0M96 214q10-6 20 0t20 0M276 252q12-7 24 0t24 0M20 268q12-7 24 0t24 0" />
      {/* L'île au trésor */}
      <g transform="translate(316 182)">
        <path className="foam" d="M-52 4c20-8 92-8 108 0-14 8-92 8-108 0z" />
        <path className="sand" d="M-46 2c10-20 26-26 48-26 24 0 38 8 48 26-22 5-74 5-96 0z" />
        <path className="line" d="M6-20c-2-16 0-28 8-40" />
        <path className="leaf" d="M14-60c-14-10-26-4-30 6 10-6 20-6 30-6zM14-60c-6-14-18-16-26-12 12 0 20 4 26 12zM14-60c12-10 26-4 30 8-10-8-20-8-30-8zM14-60c2-14 14-18 24-14-12 2-18 6-24 14z" />
        <path className="cross" d="M-24-14l12 9M-12-14l-12 9" />
      </g>
      {/* Le monstre qui garde la mi-parcours */}
      <g className="monster" transform="translate(262 232)">
        <path d="M-22 6c-4-22 0-34 12-36 10-1 14 10 6 14-4-6-8 0-8 22zM8 6c0-26 8-40 22-38 10 2 10 14 1 15-6-4-12 4-11 23zM34 6c2-12 8-18 15-16 6 3 3 10-2 9-3 0-4 3-4 7z" />
        <path className="foam" d="M-32 6c12-6 74-6 86 0-14 7-74 7-86 0z" />
      </g>
      {!treasure && <path className="route" d={`M${ROUTE[0][0]}${route}`} pathLength="100" />}
      {!treasure && progress > 0 && (
        <path className="route sailed" d={`M${ROUTE[0][0]}${route}`} pathLength="100" strokeDasharray={`${Math.min(1, progress) * 100} 100`} />
      )}
      <g transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${size.toFixed(2)})`}>
        <Ship />
      </g>
      <path className="swell" d="M0 286q24-16 48 0t48 0 48 0 48 0 48 0 48 0 48 0 48 0 48 0v40H0z" />
      {treasure && (
        <>
          <g transform="translate(76 128) scale(.82)">
            <PirateBody rank={rank} />
          </g>
          <g transform="translate(310 304) scale(1.05)">
            <Chest />
          </g>
        </>
      )}
    </svg>
  )
}

/** Part du programme déjà faite, de 0 à 1. */
export function programProgress(plan: CurrentPlan): number {
  const own = plan.all.filter((session) => session.programId === plan.program.id)
  return own.length === 0 ? 0 : own.filter((session) => session.status === 'done').length / own.length
}

/** Les semaines du programme sur la carte au trésor ; un boss garde chaque fin de bloc. */
export function Route({ weeks, current }: { weeks: number; current: number }) {
  return (
    <ol className="stops" aria-label="Semaines du programme">
      {Array.from({ length: weeks }, (_, i) => i + 1).map((week) => (
        <li
          key={week}
          className={week < current ? 'past' : week === current ? 'now' : undefined}
          aria-label={`Semaine ${week}${isDeloadWeek(week) ? ', boss' : ''}`}
          aria-current={week === current ? 'step' : undefined}
        >
          {isDeloadWeek(week) ? <Icon name="crane" /> : week}
        </li>
      ))}
    </ol>
  )
}
