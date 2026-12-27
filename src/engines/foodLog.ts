import { addDays } from './dates'
import type { HabitId, MealDay } from './mealDay'
import { HABIT_IDS } from './mealDay'
import { MIN_CALORIES, type Target } from './menu'
import { recipeNutrition, type Ingredient, type Recipe } from './nutrition'

// Repas notés et bilan de la semaine : des ordres de grandeur. Fonctions pures.

export const SLOTS = {
  'petit-dejeuner': 'Petit-déjeuner',
  dejeuner: 'Déjeuner',
  diner: 'Dîner',
  collation: 'Collation',
} as const
export type Slot = keyof typeof SLOTS
export const SLOT_IDS = Object.keys(SLOTS) as Slot[]
/** Repas attendus chaque jour. */
export const MAIN_SLOTS = ['dejeuner', 'diner'] as const satisfies readonly Slot[]
/** Repas facultatifs : ne pas en noter veut dire ne pas en avoir pris, jamais un oubli. */
export const OPTIONAL_SLOTS = ['petit-dejeuner', 'collation'] as const satisfies readonly Slot[]
export const isOptional = (slot: Slot) => (OPTIONAL_SLOTS as readonly Slot[]).includes(slot)

export interface MealLog {
  source: 'recette' | 'photo' | 'assiette'
  label: string
  calories: number
  protein: number
  /** Une vraie part de légumes dans l'assiette. */
  vegetables: boolean
}

const roundTo = (value: number, step: number) => Math.round(value / step) * step
/** Précision affichée : 50 kcal et 5 g. */
export const roundCalories = (value: number) => roundTo(value, 50)
export const roundProtein = (value: number) => roundTo(value, 5)

const NOT_VEGETABLES = ['pomme-de-terre', 'patate-douce', 'avocat', 'citron', 'banane', 'pomme', 'fruits-rouges']
const VEGETABLE_SHARE_G = 100

export function recipeLog(recipe: Recipe, ingredients: Record<string, Ingredient>, portion = 1): MealLog {
  const { kcal, protein } = recipeNutrition(recipe, ingredients)
  const vegetables = recipe.ingredients
    .filter(({ id }) => ['Fruits et légumes', 'Surgelés'].includes(ingredients[id].aisle) && !NOT_VEGETABLES.includes(id))
    .reduce((total, { qty }) => total + qty, 0)
  return {
    source: 'recette',
    label: recipe.name,
    calories: roundCalories(kcal * portion),
    protein: roundProtein(protein * portion),
    vegetables: vegetables * portion >= VEGETABLE_SHARE_G,
  }
}

// Estimation à la main, sans réseau : une assiette, trois parts, des extras.

export const SIZES = { petite: 'Petite', normale: 'Normale', grande: 'Grande' } as const
export type Size = keyof typeof SIZES
export const AMOUNTS = { rien: 'Rien', peu: 'Un peu', bien: 'Bonne part' } as const
export type Amount = keyof typeof AMOUNTS
export const EXTRAS = { gras: 'Friture, fromage ou sauce', sucre: 'Dessert ou pâtisserie', boisson: 'Soda ou alcool' } as const
export type Extra = keyof typeof EXTRAS

export interface Plate { size: Size; protein: Amount; starch: Amount; vegetables: Amount; extras: Extra[] }
export const DEFAULT_PLATE: Plate = { size: 'normale', protein: 'bien', starch: 'peu', vegetables: 'peu', extras: [] }

const SIZE_FACTOR: Record<Size, number> = { petite: 0.75, normale: 1, grande: 1.35 }
type Part = readonly [kcal: number, protein: number]
const NOTHING: Part = [0, 0]
/** Matière grasse de cuisson. */
const COOKING_KCAL = 50
const PARTS: Record<'protein' | 'starch' | 'vegetables', Record<Amount, Part>> = {
  protein: { rien: NOTHING, peu: [110, 14], bien: [220, 28] },
  starch: { rien: NOTHING, peu: [130, 4], bien: [270, 8] },
  vegetables: { rien: NOTHING, peu: [25, 1], bien: [60, 3] },
}
const EXTRA_PARTS: Record<Extra, Part> = { gras: [180, 4], sucre: [280, 4], boisson: [140, 0] }

export function plateLog(plate: Plate): MealLog {
  const parts = [PARTS.protein[plate.protein], PARTS.starch[plate.starch], PARTS.vegetables[plate.vegetables]]
  const extras = plate.extras.map((extra) => EXTRA_PARTS[extra])
  const sum = (list: Part[], index: 0 | 1) => list.reduce((total, part) => total + part[index], 0)
  const served = sum(parts, 0)
  const factor = SIZE_FACTOR[plate.size]
  return {
    source: 'assiette',
    label: 'Estimation à la main',
    calories: roundCalories((served > 0 ? served + COOKING_KCAL : 0) * factor + sum(extras, 0)),
    protein: roundProtein(sum(parts, 1) * factor + sum(extras, 1)),
    vegetables: plate.vegetables === 'bien',
  }
}

/** Repas notés d'un jour. `planned` : le dîner du menu, pour un dîner coché avant que les repas se notent. */
export function mealsOf(day: MealDay | undefined, planned?: MealLog): Partial<Record<Slot, MealLog>> {
  if (!day) return {}
  return { ...(day.dinnerDone && planned && { diner: planned }), ...day.meals }
}

/** Note, remplace ou efface (`null`) un repas. `planned` : c'est le dîner prévu au menu. */
export function withMeal(day: MealDay, slot: Slot, log: MealLog | null, planned = false): MealDay {
  const meals = { ...day.meals }
  if (log) meals[slot] = log
  else delete meals[slot]
  return { ...day, meals, ...(slot === 'diner' && { dinnerDone: log !== null && planned }) }
}

export type Verdict = 'dessous' | 'cible' | 'dessus'

export interface WeekNutrition {
  /** Au moins un repas noté. */
  started: boolean
  /** Repas principaux notés, sur ceux dont l'heure est passée. */
  logged: number
  expected: number
  /** Une journée type, moyenne des repas notés ; absente s'il n'y en a pas assez. */
  typical?: Target & { caloriesVerdict: Verdict; proteinReached: boolean }
  /** Jours avec un petit-déjeuner noté. */
  breakfasts: number
  /** Déjeuners et dîners avec une vraie part de légumes, sur ceux notés. */
  vegetables: { meals: number; logged: number }
  habits: Record<HabitId, number>
  highlight: string
}

/** Déjeuners et dîners notés, de chaque, avant de parler d'une journée type. */
const MIN_PER_SLOT = 2
const MARGIN = 0.15
const PROTEIN_REACHED = 0.9

const average = (values: number[]) => values.reduce((total, value) => total + value, 0) / values.length

/**
 * Bilan de la semaine qui commence le lundi `start`. Un déjeuner ou un dîner non noté n'est jamais compté comme zéro :
 * la journée type additionne leurs moyennes, sur les seuls jours où ils sont notés. Le petit-déjeuner et les
 * collations, facultatifs, sont répartis sur tous les jours où quelque chose est noté.
 */
export function weekNutrition(days: { date: string; day: MealDay; planned?: MealLog }[], needs: Target, start: string, today: string): WeekNutrition {
  const end = addDays(start, 6)
  const week = days
    .filter(({ date }) => date >= start && date <= end && date <= today)
    .map(({ date, day, planned }) => ({ date, habits: day.habits, meals: mealsOf(day, planned) }))
  const slots = (slot: Slot) => week.flatMap(({ meals }) => meals[slot] ?? [])
  const main = MAIN_SLOTS.map(slots)
  const logged = main.reduce((total, list) => total + list.length, 0)
  // La journée en cours n'a pas de repas manquant : seuls ceux déjà notés comptent.
  const past = Array.from({ length: 7 }, (_, index) => addDays(start, index)).filter((date) => date < today).length
  const now = week.find(({ date }) => date === today)
  const expected = past * MAIN_SLOTS.length + (now ? MAIN_SLOTS.filter((slot) => now.meals[slot]).length : 0)

  let typical: WeekNutrition['typical']
  if (main.every((list) => list.length >= MIN_PER_SLOT)) {
    const optional = OPTIONAL_SLOTS.flatMap(slots)
    const fed = week.filter(({ meals }) => Object.keys(meals).length > 0).length
    const total = (key: 'calories' | 'protein') =>
      main.reduce((sum, list) => sum + average(list.map((log) => log[key])), 0) + optional.reduce((sum, log) => sum + log[key], 0) / fed
    const calories = roundTo(total('calories'), 100)
    const protein = roundProtein(total('protein'))
    const ratio = total('calories') / Math.max(needs.calories, MIN_CALORIES)
    typical = {
      calories,
      protein,
      caloriesVerdict: ratio < 1 - MARGIN ? 'dessous' : ratio > 1 + MARGIN ? 'dessus' : 'cible',
      proteinReached: total('protein') >= needs.protein * PROTEIN_REACHED,
    }
  }
  const lunches = [...slots('dejeuner'), ...slots('diner')]
  const vegetables = { meals: lunches.filter((log) => log.vegetables).length, logged: lunches.length }
  const started = week.some(({ meals }) => Object.keys(meals).length > 0)

  return {
    started,
    logged,
    expected,
    ...(typical && { typical }),
    breakfasts: slots('petit-dejeuner').length,
    vegetables,
    habits: Object.fromEntries(HABIT_IDS.map((id) => [id, week.filter(({ habits }) => habits.includes(id)).length])) as Record<HabitId, number>,
    highlight: highlightOf(started, typical, vegetables),
  }
}

function highlightOf(started: boolean, typical: WeekNutrition['typical'], { meals, logged }: WeekNutrition['vegetables']): string {
  if (!started) return 'Rien de noté cette semaine, et ce n’est pas grave. Un seul repas suffit pour commencer.'
  if (!typical) return 'Encore quelques repas notés et je te donne une journée type. Il faut au moins deux déjeuners et deux dîners.'
  if (typical.caloriesVerdict === 'dessous') return 'Tes journées semblent légères. Si tout est bien noté, mange un peu plus : il faut du carburant pour progresser.'
  if (!typical.proteinReached) return 'Piste pour la semaine prochaine : une part de protéines en plus, à un repas ou en collation.'
  if (typical.caloriesVerdict === 'dessus') return 'Semaine généreuse, avec les protéines au rendez-vous. Un dessert ou une sauce en moins suffit à revenir vers ton repère.'
  if (logged > 0 && meals < logged / 2) return 'Calories et protéines sont dans tes repères. Ajoute des légumes midi et soir, et c’est complet.'
  return 'Belle semaine : calories, protéines et légumes sont au rendez-vous. Garde ce cap.'
}

/** Semaine à résumer d'office : celle en cours le dimanche, la précédente le lundi. */
export function nutritionReportDue(today: string, weekday: number): string | null {
  return weekday === 6 ? addDays(today, -6) : weekday === 0 ? addDays(today, -7) : null
}
