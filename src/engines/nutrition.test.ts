import { describe, expect, it } from 'vitest'
import ingredients from '../data/ingredients.json'
import recipes from '../data/recipes.json'
import { FOODS } from './profile'
import { activityFor, basalMetabolism, cookingQuantity, dailyNeeds, formatQuantity, isAllowed, recipeNutrition, type Body, type Ingredient, type Recipe } from './nutrition'

const table: Record<string, Ingredient> = ingredients
const all: Recipe[] = recipes

// Valeurs d'exemple arbitraires.
const body: Body = { sex: 'homme', age: 30, heightCm: 180, weightKg: 80, activity: 'leger', goal: 'perte' }

describe('besoins', () => {
  it('suit la formule de Mifflin-St Jeor', () => {
    expect(basalMetabolism(body)).toBe(1780)
    expect(basalMetabolism({ ...body, sex: 'femme' })).toBe(1614)
  })

  it('déduit l’activité du nombre de séances', () => {
    expect([2, 3, 4].map(activityFor)).toEqual(['leger', 'leger', 'modere'])
  })

  it('applique l’activité, l’objectif et les protéines', () => {
    expect(dailyNeeds(body)).toEqual({ basal: 1780, maintenance: 2448, calories: 2080, protein: 144 })
    expect(dailyNeeds({ ...body, goal: 'forme' }).calories).toBe(2448)
    expect(dailyNeeds({ ...body, goal: 'muscle' }).calories).toBe(2692)
  })
})

// Fourchettes par portion : kcal min, kcal max, protéines min.
const RANGES: Record<string, [number, number, number]> = {
  'petit-dejeuner': [300, 500, 18],
  dejeuner: [400, 700, 30],
  diner: [400, 700, 30],
  collation: [100, 300, 8],
}

describe('recettes', () => {
  it('forment une base d’environ 50 recettes aux identifiants uniques', () => {
    expect(all.length).toBeGreaterThanOrEqual(50)
    expect(new Set(all.map((r) => r.id)).size).toBe(all.length)
    for (const meal of Object.keys(RANGES)) expect(all.filter((r) => r.meals.includes(meal)).length).toBeGreaterThanOrEqual(8)
  })

  it.each(all)('$name : complète et cohérente', (recipe) => {
    expect(recipe.minutes).toBeGreaterThan(0)
    expect(recipe.minutes).toBeLessThanOrEqual(30)
    expect(recipe.steps.length).toBeGreaterThanOrEqual(1)
    expect(recipe.ingredients.every((i) => i.qty > 0)).toBe(true)
    const { kcal, protein } = recipeNutrition(recipe, table)
    const vegetarian = recipe.tags.includes('végétarien')
    for (const meal of recipe.meals) {
      const [min, max, minProtein] = RANGES[meal]
      expect(kcal).toBeGreaterThanOrEqual(min)
      expect(kcal).toBeLessThanOrEqual(max)
      expect(protein).toBeGreaterThanOrEqual(vegetarian ? Math.min(minProtein, 20) : minProtein)
    }
    if (vegetarian) {
      const meats = recipe.ingredients.filter((i) => ['Boucherie', 'Poissonnerie'].includes(table[i.id].aisle) || i.id === 'thon')
      expect(meats).toEqual([])
    }
    expect(JSON.stringify(recipe).toLowerCase()).not.toContain('vinaig')
  })
})

describe('aliments exclus', () => {
  it('portent les mêmes libellés que le questionnaire', () => {
    for (const { food } of Object.values(table)) if (food) expect(FOODS).toContain(food)
  })

  it('écartent les recettes concernées', () => {
    const left = all.filter((r) => isAllowed(r, table, ['Porc', 'Poisson']))
    expect(left.length).toBeLessThan(all.length)
    expect(left.flatMap((r) => r.ingredients).filter((i) => ['porc', 'jambon', 'thon', 'saumon', 'cabillaud'].includes(i.id))).toEqual([])
  })
})

describe('quantités', () => {
  it('s’arrondissent à ce qui se mesure en cuisine', () => {
    expect([[6.75, 'piece'], [2.25, 'piece'], [337.5, 'g'], [11.25, 'ml'], [0.3, 'g']].map(([qty, unit]) => cookingQuantity(qty as number, unit as string)))
      .toEqual([7, 2.5, 340, 11, 1])
  })

  it('s’écrivent à la française', () => {
    expect(formatQuantity(1.5, 'piece')).toBe('1,5')
    expect(formatQuantity(120, 'g')).toBe('120 g')
    expect(formatQuantity(1350, 'g')).toBe('1,35 kg')
    expect(formatQuantity(1800, 'ml')).toBe('1,8 l')
  })
})
