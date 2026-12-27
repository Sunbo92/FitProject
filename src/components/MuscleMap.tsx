import type { Exercise } from '../engines/exercises'

// Silhouette de face et de dos : montre d'un coup d'œil ce que l'exercice travaille.
// Une moitié est dessinée, l'autre est son reflet.

type View = 'front' | 'back'
type Region =
  | 'epaule' | 'pectoral' | 'bras' | 'avantBras' | 'abdos' | 'oblique' | 'cuisse' | 'jambe'
  | 'epauleArriere' | 'hautDos' | 'dorsal' | 'lombaires' | 'triceps' | 'fessier' | 'ischio' | 'mollet'

const SHAPES: Record<View, [Region | null, string][]> = {
  front: [
    [null, 'M30 17h3.2l1 4 6 2.5-4 1.5H30z'],
    ['epaule', 'M40.5 23.5c5-.5 8.5 3 8.5 8.5-1 2-3 2-4.5 1-3-2-5-5-6-8z'],
    ['pectoral', 'M30.7 26.5l7-.7c2 3.5 4 6 5.8 8-2 5-8.5 6-12.8 4z'],
    ['bras', 'M44.8 35c1.7 1 3.5.7 4.7-.5 2.7 4.5 3.2 9.5 2.7 14-1.7 1.7-3.7 1.5-5 .5-2.2-4-2.7-9-2.4-14z'],
    ['avantBras', 'M47.3 51c1.7 1 3.7.7 5.2-.5 2 5.5 2.5 11 2 17.5h-3.2c-2.3-5-3.7-10.5-4-17z'],
    [null, 'M51.5 69.5h3.2c1 3 .5 5.5-1 6.5-1.7-1-2.5-3.5-2.2-6.5z'],
    ['abdos', 'M30.7 40c2.3.5 4.5.3 6.3-.3l-.5 17.3-5.8 7z'],
    ['oblique', 'M38.3 39.2c1.7-.7 3.2-1.7 4.2-3 .3 7-.5 12-1.5 17l-3.2 3z'],
    ['cuisse', 'M30.9 66l9.9-11c4 9 4.5 20 2.7 32-2.5 2-6 2-8 .5-3-7-4.4-14-4.6-21.5z'],
    ['jambe', 'M35.7 90.5c2.3 1 5 1 7.5 0 1.5 8 .5 15-1.7 22h-4c-2-7-2.5-14-1.8-22z'],
    [null, 'M37.3 114.5h4.5l3 4.5h-7.5z'],
  ],
  back: [
    ['hautDos', 'M30.7 17H33l1.2 4 6 2.5c-2 5-5.5 8.5-9.5 11.5z'],
    ['epauleArriere', 'M41.2 23.5c5 0 8 3.5 7.8 8.5-1 2-3 2-4.5 1-2.5-1.5-4.2-4-5-6.5z'],
    ['dorsal', 'M38.5 28.5c1.5 3 3.5 5 5 6.5 0 6-1.5 11-4 15.5l-8.8-6V37c3.5-2.5 6-5 7.8-8.5z'],
    ['triceps', 'M44.8 35c1.7 1 3.5.7 4.7-.5 2.7 4.5 3.2 9.5 2.7 14-1.7 1.7-3.7 1.5-5 .5-2.2-4-2.7-9-2.4-14z'],
    ['avantBras', 'M47.3 51c1.7 1 3.7.7 5.2-.5 2 5.5 2.5 11 2 17.5h-3.2c-2.3-5-3.7-10.5-4-17z'],
    [null, 'M51.5 69.5h3.2c1 3 .5 5.5-1 6.5-1.7-1-2.5-3.5-2.2-6.5z'],
    ['lombaires', 'M30.7 46.5l8 5.5-.5 3-7.5 3z'],
    ['fessier', 'M30.7 60l9.3-4c3.5 5 4 10 3 14.5-4 3-9 2.5-12.3-.5z'],
    ['ischio', 'M31.2 72.5c3.5 2 8 2.2 11.8 0 1.2 5 1.2 10 .2 15-2.5 1.5-5.5 1.5-7.5 0-2.5-5-4-10-4.5-15z'],
    ['mollet', 'M35.7 90c2.3 1 5 1 7.5 0 1.5 8 .5 15.5-1.7 22.5h-4c-2-7-2.5-14.5-1.8-22.5z'],
    [null, 'M37.3 114.5h4.5l2 4.5h-7.5z'],
  ],
}

/** Noms de muscles des fiches → zones du dessin. */
const MUSCLES: Record<string, [View, Region]> = {
  Quadriceps: ['front', 'cuisse'],
  'Intérieur des cuisses': ['front', 'cuisse'],
  Pectoraux: ['front', 'pectoral'],
  'Haut des pectoraux': ['front', 'pectoral'],
  Épaules: ['front', 'epaule'],
  'Côté des épaules': ['front', 'epaule'],
  Biceps: ['front', 'bras'],
  'Avant-bras': ['front', 'avantBras'],
  Abdominaux: ['front', 'abdos'],
  Obliques: ['front', 'oblique'],
  Fessiers: ['back', 'fessier'],
  'Fessiers (côté de la hanche)': ['back', 'fessier'],
  'Ischio-jambiers': ['back', 'ischio'],
  Mollets: ['back', 'mollet'],
  'Grand dorsal': ['back', 'dorsal'],
  'Milieu du dos': ['back', 'dorsal'],
  Lombaires: ['back', 'lombaires'],
  'Arrière des épaules': ['back', 'epauleArriere'],
  'Haut du dos': ['back', 'hautDos'],
  'Coiffe des rotateurs': ['back', 'epauleArriere'],
  Triceps: ['back', 'triceps'],
}

function Figure({ view, primary, secondary }: { view: View; primary: string[]; secondary: string[] }) {
  const zones = (names: string[]) => names.flatMap((name) => (MUSCLES[name]?.[0] === view ? [MUSCLES[name][1]] : []))
  const [main, help] = [zones(primary), zones(secondary)]
  const half = SHAPES[view].map(([region, d]) => (
    <path key={d} d={d} className={region && main.includes(region) ? 'main' : region && help.includes(region) ? 'help' : undefined} />
  ))
  return (
    <svg viewBox="4 1 52 119">
      <ellipse cx="30" cy="9.5" rx="5.5" ry="6.5" />
      <g>{half}</g>
      <g transform="translate(60) scale(-1 1)">{half}</g>
    </svg>
  )
}

const HEART = 'M30 78C12 64 10 54 13 47c4-8 14-7 17 1 3-8 13-9 17-1 3 7 1 17-17 31z'

/** Les deux vues sur une fiche ; en vignette, celle du muscle principal. */
export function MuscleMap({ exercise: { primary, secondary, group }, small = false }: { exercise: Exercise; small?: boolean }) {
  const main = MUSCLES[primary[0]]?.[0] ?? 'front'
  const views: View[] = small ? [main] : ['front', 'back']
  return (
    <span className={small ? 'muscles small' : 'muscles'} aria-hidden="true">
      {group === 'cardio' ? (
        <svg viewBox="4 38 52 44">
          <path d={HEART} className="main" />
        </svg>
      ) : (
        views.map((view) => <Figure key={view} view={view} primary={primary} secondary={secondary} />)
      )}
    </span>
  )
}
