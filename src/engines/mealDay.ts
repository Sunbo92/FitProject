import { addDays, daysBetween } from './dates'
import { MAIN_SLOTS, type MealLog, type Slot } from './foodLog'
import type { Target } from './menu'

// La journée de repas : objectifs, habitudes et repères. Fonctions pures.

export const HABITS = {
  proteines: 'Des protéines à chaque repas',
  legumes: 'Des légumes midi et soir',
  eau: '1,5 litre d’eau',
} as const
export type HabitId = keyof typeof HABITS
export const HABIT_IDS = Object.keys(HABITS) as HabitId[]

export interface MealDay {
  habits: HabitId[]
  /** Le dîner prévu a été mangé. */
  dinnerDone: boolean
  /** Repas notés ; absent des journées enregistrées avant cette fonction. */
  meals?: Partial<Record<Slot, MealLog>>
}

const DAYS_BEFORE = 2
const DAYS_SHOWN = 7

/** Bande de jours : deux jours passés, aujourd'hui et la suite. */
export const dayStrip = (today: string): string[] =>
  Array.from({ length: DAYS_SHOWN }, (_, index) => addDays(today, index - DAYS_BEFORE))

export type OtherMeal = 'petit-dejeuner' | 'dejeuner'
export const OTHER_MEALS: Record<OtherMeal, { label: string; share: number }> = {
  'petit-dejeuner': { label: 'Petit-déjeuner', share: 0.4 },
  dejeuner: { label: 'Déjeuner', share: 0.6 },
}

const roundTo = (value: number, step: number) => Math.round(value / step) * step

/** Ce qu'il reste une fois le dîner compté, en ordre de grandeur (à 50 kcal et 5 g près). */
export function restOfDay(daily: Target, dinner: Target): Record<OtherMeal, Target> {
  const calories = Math.max(0, daily.calories - dinner.calories)
  const protein = Math.max(0, daily.protein - dinner.protein)
  const part = (meal: OtherMeal): Target => ({
    calories: roundTo(calories * OTHER_MEALS[meal].share, 50),
    protein: roundTo(protein * OTHER_MEALS[meal].share, 5),
  })
  return { 'petit-dejeuner': part('petit-dejeuner'), dejeuner: part('dejeuner') }
}

export interface Plate {
  text: string
  /** Groupes d'aliments excluables (`FOODS` du profil). */
  foods: string[]
}

/** Exemples d'assiettes sans aliment exclu, différents d'un jour à l'autre. */
export function examplePlates(plates: Plate[], excluded: string[], date: string, count = 2): string[] {
  const allowed = plates.filter((plate) => !plate.foods.some((food) => excluded.includes(food)))
  const start = daysBetween('2000-01-03', date) * count
  return Array.from({ length: Math.min(count, allowed.length) }, (_, index) =>
    allowed[(((start + index) % allowed.length) + allowed.length) % allowed.length].text)
}

/** Un point par habitude cochée et par déjeuner ou dîner noté, pour ne pas pousser aux repas facultatifs. */
export const mealPoints = (days: MealDay[]): number =>
  days.reduce((total, { habits, dinnerDone, meals = {} }) => {
    const logged = MAIN_SLOTS.filter((slot) => meals[slot] || (slot === 'diner' && dinnerDone)).length
    return total + habits.length + logged
  }, 0)

/** Un point par article acheté, quinze au plus par menu : des courses complètes ne noient pas les repas. */
const SHOPPING_POINTS = 15
export const shoppingPoints = (menus: { bought: Record<string, number> }[]): number =>
  menus.reduce((total, { bought }) => total + Math.min(SHOPPING_POINTS, Object.keys(bought).length), 0)
