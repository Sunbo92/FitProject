// Icônes dessinées pour l'app, à l'encre et en aplats de couleur, sur une grille de 32.
// Chaque forme : son tracé, puis sa couleur (classes `.icon` de styles.css). « trait » suit la couleur du texte.
type Tone = 'cream' | 'red' | 'gold' | 'brown' | 'blue' | 'dark' | 'line' | 'line-red' | 'line-gold' | 'trait'

const ICONS = {
  navire: [
    ['M14 3v18', 'line'],
    ['M16 5c6 2 8.5 7 8.5 13H16z', 'red'],
    ['M12.5 8C8 10 6 13.5 5.5 18h7z', 'cream'],
    ['M3 20.5h26c-.5 4-2.5 6.5-5 8H9c-3-1.5-5.5-4-6-8z', 'brown'],
  ],
  carte: [
    ['M3 7l9-3 8 3 9-3v21l-9 3-8-3-9 3z', 'cream'],
    ['M7.5 21c2-5 5 0 7-3s2-4 4-4', 'line'],
    ['M21 9.5l5 5M26 9.5l-5 5', 'line-red'],
  ],
  longuevue: [
    ['M3 20.5l8-5 4 6.5-8 5z', 'red'],
    ['M10.5 14l8.5-5.5 5 8.5-8.5 5z', 'brown'],
    ['M18 7.5L25 3l5.5 9.5-7 4z', 'gold'],
  ],
  repas: [
    ['M11 18l-4.5 4.5a3 3 0 1 0-1 5 3 3 0 1 0 5-1L15 22z', 'cream'],
    ['M20 4c6 0 9.5 5 8.5 11.5C27.5 22 22 25.5 16.5 25 11.5 24.5 8 21 8 16 8 9 13.5 4 20 4z', 'brown'],
    ['M14 14c.5-2.5 2.5-4.5 5-5', 'line'],
  ],
  profil: [
    ['M4 20C8 17 6 6 16 6s8 11 12 14c-7 4-17 4-24 0z', 'dark'],
    ['M4 20c7 4 17 4 24 0l1 4.5c-8 4-18 4-26 0z', 'gold'],
    ['M16 10l1.3 2.7 3 .4-2.2 2 .6 3-2.7-1.5-2.7 1.5.6-3-2.2-2 3-.4z', 'cream'],
  ],
  coffre: [
    ['M4 15c0-6 2.5-9.5 7-9.5h10c4.5 0 7 3.5 7 9.5z', 'brown'],
    ['M4 15h24v12H4z', 'brown'],
    ['M13 12.5h6v7.5h-6z', 'gold'],
  ],
  crane: [
    ['M16 3.5c7.5 0 11.5 4.5 11.5 10.5 0 3.5-2 6-4.5 7.5v6.5H9v-6.5c-2.5-1.5-4.5-4-4.5-7.5C4.5 8 8.5 3.5 16 3.5z', 'cream'],
    ['M8.5 13.5c1.5-2 4.5-2 5.5 0s-1 4.5-3 4.5-3.5-2.5-2.5-4.5zM23.5 13.5c-1.5-2-4.5-2-5.5 0s1 4.5 3 4.5 3.5-2.5 2.5-4.5z', 'dark'],
    ['M13.5 28v-4M18.5 28v-4', 'line'],
  ],
  etoile: [['M16 3.5l3.8 7.8 8.6 1.2-6.2 6 1.5 8.5-7.7-4-7.7 4 1.5-8.5-6.2-6 8.6-1.2z', 'gold']],
  cadenas: [
    ['M10 15v-4.5a6 6 0 0 1 12 0V15', 'line'],
    ['M6 14.5h20v13H6z', 'cream'],
    ['M16 19.5v3.5', 'line'],
  ],
  coche: [['M6 17l7 7L26 8.5', 'trait']],
  coeur: [['M16 27.5C5 20 2.5 14.5 4.5 10c2-4.5 9-5 11.5.5 2.5-5.5 9.5-5 11.5-.5 2 4.5-.5 10-11.5 17.5z', 'red']],
  courbe: [['M3 22.5l9-10 6 4.5 4-5.5-3.5-2.5L29 5l-.5 10.5-3-2.5-6.5 9.5-6.5-4.5-5.5 7z', 'gold']],
  chaussure: [
    ['M8.5 6h10v11c6 1 9.5 3 9.5 8.5H6.5z', 'brown'],
    ['M7 3.5h13v5H7z', 'gold'],
    ['M5.5 25h23v3.5h-23z', 'dark'],
  ],
  panier: [
    ['M8 4h16c4 7 4 17 0 24H8C4 21 4 11 8 4z', 'brown'],
    ['M5.5 11h21M5.5 21h21', 'line-gold'],
  ],
  chrono: [
    ['M8 4h16c0 7-3 9-6 12 3 3 6 5 6 12H8c0-7 3-9 6-12-3-3-6-5-6-12z', 'cream'],
    ['M10.5 27c1-5 10-5 11 0z', 'gold'],
    ['M6 4h20M6 28h20', 'line'],
  ],
  haltere: [
    ['M2.5 12h27v8h-27z', 'dark'],
    ['M6 7h6v18H6zM20 7h6v18h-6z', 'red'],
    ['M12 14h8v4h-8z', 'cream'],
  ],
} as const satisfies Record<string, readonly (readonly [string, Tone])[]>

export type IconName = keyof typeof ICONS

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 32 32" aria-hidden="true">
      {ICONS[name].map(([d, tone]) => (
        <path key={d} d={d} className={tone} />
      ))}
    </svg>
  )
}
