// Icônes dessinées pour l'app, au trait, sur une grille de 24.
const PATHS = {
  boussole: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M15.5 8.5l-2 5-5 2 2-5z',
  carte: 'M3 6l6-2.5 6 2.5 6-2.5V18l-6 2.5L9 18l-6 2.5zM9 3.5V18M15 6v14.5',
  courbe: 'M4 20h16M5 15l4.5-5 3.5 3 6-8M19 9V5h-4',
  repas: 'M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21V3c-2 1-3 4-3 9h3',
  profil: 'M12 11.5a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4.5 20.5c1-7 14-7 15 0',
  sommet: 'M2.5 19.5 9.5 7l4 6.5L16 10l5.5 9.5zM9.5 7V3l4 1.5-4 1.5',
  couronne: 'M4 18.5h16M4.5 15 3 7l5 3.5L12 5l4 5.5L21 7l-1.5 8z',
  etoile: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.1 1 5.9-5.2-2.8-5.2 2.8 1-5.9-4.3-4.1 5.9-.8z',
  cadenas: 'M6 11h12v9H6zM8.5 11V7.5a3.5 3.5 0 0 1 7 0V11',
  coche: 'M5 12.5l4.5 4.5L19 7.5',
  coeur: 'M12 20C4 14 3 10.5 4 8c1.5-3.5 6-3.5 8 0 2-3.5 6.5-3.5 8 0 1 2.5 0 6-8 12z',
  chaussure: 'M3 17.5h18v-2.5c-1-2-5-2-7.5-5L11 6 8.5 8C7 9 5 8.5 4 7c-1 3-1 6-1 10.5zM3 14.5h11M11.5 10l2-1.5',
  panier: 'M3 9h18l-2 11H5zM8 9l3-6M16 9l-3-6M9.5 13v3.5M14.5 13v3.5',
  chrono: 'M12 21a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15M12 10v3.5l2 1.5M9.5 3h5M12 3v3',
  haltere: 'M3 10v4M6 7v10M18 7v10M21 10v4M6 12h12',
} as const

export type IconName = keyof typeof PATHS

export function Icon({ name }: { name: IconName }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  )
}
