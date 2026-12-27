import type { Goal, Sex } from './profile'

// Calcul des besoins et valeurs des recettes. Fonctions pures.

export type Activity = 'leger' | 'modere'

export interface Body {
  sex: Sex
  age: number
  heightCm: number
  weightKg: number
  activity: Activity
  goal: Goal
}

export const ACTIVITY_FACTOR: Record<Activity, number> = { leger: 1.375, modere: 1.55 }
export const GOAL_ADJUSTMENT: Record<Goal, number> = { perte: -0.15, forme: 0, muscle: 0.1 }
export const PROTEIN_PER_KG: Record<Goal, number> = { perte: 1.8, forme: 1.6, muscle: 1.8 }

/** Métabolisme de base, formule de Mifflin-St Jeor (kcal par jour). */
export function basalMetabolism({ sex, age, heightCm, weightKg }: Body): number {
  return 10 * weightKg + 6.25 * heightCm - 5 * age + (sex === 'homme' ? 5 : -161)
}

export interface Needs {
  basal: number
  maintenance: number
  calories: number
  protein: number
}

export function dailyNeeds(body: Body): Needs {
  const basal = basalMetabolism(body)
  const maintenance = basal * ACTIVITY_FACTOR[body.activity]
  return {
    basal: Math.round(basal),
    maintenance: Math.round(maintenance),
    calories: Math.round(maintenance * (1 + GOAL_ADJUSTMENT[body.goal])),
    protein: Math.round(body.weightKg * PROTEIN_PER_KG[body.goal]),
  }
}

/** Activité déduite du nombre de séances par semaine. */
export const activityFor = (sessionsPerWeek: number): Activity => (sessionsPerWeek >= 4 ? 'modere' : 'leger')

export interface Ingredient {
  name: string
  aisle: string
  unit: string // 'g', 'ml' ou 'piece'
  kcal: number // pour 100 g ou 100 ml, ou par pièce
  protein: number
  food?: string // groupe excluable (voir FOODS)
}

export interface Recipe {
  id: string
  name: string
  meals: string[]
  minutes: number
  tags: string[]
  ingredients: { id: string; qty: number }[] // quantités pour 1 personne
  steps: string[]
}

/** Calories et protéines d'une portion, calculées depuis les ingrédients. */
export function recipeNutrition(recipe: Recipe, ingredients: Record<string, Ingredient>) {
  let kcal = 0
  let protein = 0
  for (const { id, qty } of recipe.ingredients) {
    const item = ingredients[id]
    if (!item) throw new Error(`Ingrédient inconnu : ${id}`)
    const factor = item.unit === 'piece' ? qty : qty / 100
    kcal += item.kcal * factor
    protein += item.protein * factor
  }
  return { kcal: Math.round(kcal), protein: Math.round(protein) }
}

export function isAllowed(recipe: Recipe, ingredients: Record<string, Ingredient>, excluded: string[]): boolean {
  return recipe.ingredients.every(({ id }) => !excluded.includes(ingredients[id].food ?? ''))
}

/** Quantité mesurable en cuisine : à la demi-pièce, ou au gramme près (5 g au-delà de 50 g). */
export function cookingQuantity(qty: number, unit: string): number {
  const step = unit === 'piece' ? 0.5 : qty >= 50 ? 5 : 1
  return Math.max(step, Math.round(qty / step) * step)
}

export function formatQuantity(qty: number, unit: string): string {
  if (unit !== 'piece' && qty >= 1000) {
    return `${(Math.round(qty / 10) / 100).toLocaleString('fr-FR')} ${unit === 'g' ? 'kg' : 'l'}`
  }
  const value = (Math.round(qty * 10) / 10).toLocaleString('fr-FR')
  return unit === 'piece' ? value : `${value} ${unit}`
}
