import { useState } from 'react'
import { formatDate } from '../engines/dates'

const WIDTH = 320
const HEIGHT = 160
const LEFT = 38
const RIGHT = 10
const TOP = 10
const BOTTOM = 22

const short = (date: string) => `${date.slice(8)}/${date.slice(5, 7)}`

/** Courbe d'une seule série, espacée selon les dates. Toucher un point affiche sa valeur. */
export function LineChart({ points, label, format }: {
  points: { date: string; value: number }[]
  label: string
  format: (value: number) => string
}) {
  const [picked, setPicked] = useState<number | null>(null)
  if (points.length === 0) return null
  const index = picked !== null && picked < points.length ? picked : points.length - 1
  const shown = points[index]

  const values = points.map((p) => p.value)
  const low = Math.min(...values)
  const high = Math.max(...values)
  const pad = Math.max((high - low) * 0.15, 1)
  const [min, max] = [Math.max(0, low - pad), high + pad]
  const first = Date.parse(points[0].date)
  const span = Date.parse(points[points.length - 1].date) - first
  const x = (date: string) => (span ? LEFT + ((Date.parse(date) - first) / span) * (WIDTH - LEFT - RIGHT) : (LEFT + WIDTH - RIGHT) / 2)
  const y = (value: number) => TOP + (1 - (value - min) / (max - min)) * (HEIGHT - TOP - BOTTOM)
  const xs = points.map((p) => x(p.date))

  return (
    <figure className="chart">
      <figcaption aria-live="polite">
        <strong>{format(shown.value)}</strong> <span>{formatDate(shown.date)}</span>
      </figcaption>
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={`${label} : ${points.length} valeurs, de ${format(points[0].value)} à ${format(points[points.length - 1].value)}`}>
        {[low, (low + high) / 2, high].filter((v, i, all) => all.indexOf(v) === i).map((v) => (
          <g key={v}>
            <line className="grid" x1={LEFT} x2={WIDTH - RIGHT} y1={y(v)} y2={y(v)} />
            <text x={LEFT - 6} y={y(v) + 3} textAnchor="end">{String(Math.round(v * 10) / 10).replace('.', ',')}</text>
          </g>
        ))}
        <text x={xs[0]} y={HEIGHT - 6} textAnchor={span ? 'start' : 'middle'}>{short(points[0].date)}</text>
        {span > 0 && <text x={WIDTH - RIGHT} y={HEIGHT - 6} textAnchor="end">{short(points[points.length - 1].date)}</text>}
        <line className="cursor" x1={xs[index]} x2={xs[index]} y1={TOP} y2={HEIGHT - BOTTOM} />
        <polyline points={points.map((p, i) => `${xs[i]},${y(p.value)}`).join(' ')} />
        {points.map((p, i) => (
          <circle key={i} cx={xs[i]} cy={y(p.value)} r={i === index ? 6 : 4} />
        ))}
        {/* Zones de toucher : chaque point prend tout l'espace jusqu'à mi-chemin de ses voisins. */}
        {xs.map((center, i) => {
          const from = i === 0 ? 0 : (xs[i - 1] + center) / 2
          const to = i === xs.length - 1 ? WIDTH : (xs[i + 1] + center) / 2
          return <rect key={i} x={from} y={0} width={Math.max(0, to - from)} height={HEIGHT} onPointerDown={() => setPicked(i)} />
        })}
      </svg>
    </figure>
  )
}
