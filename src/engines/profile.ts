import type { Constraint, Equipment } from './exercises'

export const GOALS = { perte: 'Perte de graisse', forme: 'Remise en forme', muscle: 'Prise de muscle' } as const
export const SEXES = { femme: 'Femme', homme: 'Homme' } as const
/** Aliments que l'on peut exclure ; les ingrédients des recettes les reprennent (champ `food`). */
export const FOODS = ['Poisson', 'Fruits de mer', 'Porc', 'Viande rouge', 'Volaille', 'Œufs', 'Produits laitiers', 'Gluten', 'Fruits à coque', 'Champignons', 'Vinaigrette'] as const
export const SESSION_MINUTES = [30, 45, 60] as const
/** Le poids du corps est toujours disponible, il n'est pas demandé. */
export const GYM_EQUIPMENT = ['machine', 'poulie', 'halteres', 'barre', 'cardio'] as const satisfies Equipment[]
/** Sans l'un d'eux, aucun exercice de tirage pour le dos n'est possible. */
const PULL_EQUIPMENT: Equipment[] = ['machine', 'poulie', 'halteres']

export const TONES = { bienveillant: 'Bienveillant', exigeant: 'Exigeant' } as const

/** Secondes ajoutées au repos conseillé. */
export const REST_ADJUSTS = [[-30, '30 s de moins'], [0, 'Conseillé'], [30, '30 s de plus']] as const

export type RestAdjust = (typeof REST_ADJUSTS)[number][0]
export type Tone = keyof typeof TONES
export type Goal = keyof typeof GOALS
export type Sex = keyof typeof SEXES
export type SessionMinutes = (typeof SESSION_MINUTES)[number]

/** Ce qui détermine le programme : s'il ne change pas, le programme reste en place. */
export interface TrainingSettings {
  goal: Goal
  /** 0 = lundi … 6 = dimanche, triés. */
  trainingDays: number[]
  sessionMinutes: SessionMinutes
  equipment: Equipment[]
  constraints: Constraint[]
}

export interface Profile extends TrainingSettings {
  id: number
  sex: Sex
  birthYear: number
  heightCm: number
  /** Dernier poids déclaré dans le questionnaire ; l'historique des pesées est dans `measures`. */
  weightKg: number
  /** Plus demandés ni affichés ; gardés pour ne pas perdre les réponses déjà données. */
  why?: string
  target?: string
  food: { servings: number; excluded: string[] }
  /** Date du dernier changement d'objectif ; absente s'il n'a jamais changé. */
  goalSince?: string
  /** Ton du coach, bienveillant par défaut. */
  tone?: Tone
  /** Repos plus court ou plus long que le conseil, appliqué aux séances suivantes. */
  restAdjust?: RestAdjust
}

export type BodyFields = Pick<Profile, 'birthYear' | 'heightCm' | 'weightKg'>

/** Message d'erreur par champ, vide si tout est plausible. */
export function checkBody(body: BodyFields, currentYear: number): Partial<Record<keyof BodyFields, string>> {
  const errors: Partial<Record<keyof BodyFields, string>> = {}
  const outside = (value: number, min: number, max: number) => !(value >= min && value <= max)
  if (!Number.isInteger(body.birthYear) || outside(body.birthYear, currentYear - 90, currentYear - 16)) {
    errors.birthYear = `Entre ${currentYear - 90} et ${currentYear - 16}`
  }
  if (outside(body.heightCm, 120, 230)) errors.heightCm = 'Entre 120 et 230 cm'
  if (outside(body.weightKg, 35, 250)) errors.weightKg = 'Entre 35 et 250 kg'
  return errors
}

export function canTrainWith(equipment: Equipment[]): boolean {
  return equipment.some((item) => PULL_EQUIPMENT.includes(item))
}

export function sameTraining(a: TrainingSettings, b: TrainingSettings): boolean {
  const key = (s: TrainingSettings) =>
    JSON.stringify([
      s.goal,
      s.sessionMinutes,
      [...s.trainingDays].sort(),
      [...s.equipment].sort(),
      [...s.constraints].sort(),
    ])
  return key(a) === key(b)
}
