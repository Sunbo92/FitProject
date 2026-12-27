export const MUSCLE_GROUPS = {
  jambes: 'Jambes et fessiers',
  pectoraux: 'Pectoraux',
  dos: 'Dos',
  epaules: 'Épaules',
  bras: 'Bras',
  abdos: 'Abdos et gainage',
  cardio: 'Cardio',
} as const

export const EQUIPMENT = {
  machine: 'Machine',
  poulie: 'Poulie',
  halteres: 'Haltères',
  barre: 'Barre',
  'poids-du-corps': 'Poids du corps',
  cardio: 'Appareil cardio',
} as const

export const CONSTRAINTS = { dos: 'dos', genoux: 'genoux', epaules: 'épaules' } as const

export type MuscleGroup = keyof typeof MUSCLE_GROUPS
export type Equipment = keyof typeof EQUIPMENT
export type Constraint = keyof typeof CONSTRAINTS

export interface Exercise {
  id: string
  name: string
  group: MuscleGroup
  equipment: Equipment
  /** « reps » : séries de répétitions ; « time » : durée. */
  measure: 'reps' | 'time'
  /** Plusieurs articulations : repos plus long. */
  compound: boolean
  /** Les répétitions (ou secondes) se comptent de chaque côté. */
  perSide?: boolean
  /** Un seul haltère au lieu de deux. */
  singleDumbbell?: boolean
  /** Demande un pareur (ou une cage) quand la charge monte : jamais proposé par le coach, consultable dans la bibliothèque. */
  spotter?: true
  primary: string[]
  secondary: string[]
  /** Zones sensibles pour lesquelles l'exercice est à éviter. */
  contraindications: Constraint[]
  /** Identifiants d'exercices de remplacement, par ordre de préférence. */
  substitutes: string[]
  setup: string
  steps: string[]
  cautions: string[]
  mistakes: string[]
}

/** Minuscules sans accents ni ponctuation, pour une recherche tolérante. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/œ/g, 'oe')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Exercices du groupe choisi dont le nom, les muscles ou le matériel contiennent tous les mots cherchés. */
export function searchExercises(all: Exercise[], query: string, group: MuscleGroup | null): Exercise[] {
  const words = normalize(query).split(' ').filter(Boolean)
  return all.filter((exercise) => {
    if (group && exercise.group !== group) return false
    const text = normalize(
      [exercise.name, MUSCLE_GROUPS[exercise.group], EQUIPMENT[exercise.equipment], ...exercise.primary].join(' '),
    )
    return words.every((word) => text.includes(word))
  })
}
