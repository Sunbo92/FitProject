import { describe, expect, it } from 'vitest'
import { MEAL_DATA, RECIPE_BY_ID } from '../data/meals'
import { addDays } from './dates'
import { DEFAULT_PLATE, mealsOf, nutritionReportDue, plateLog, recipeLog, weekNutrition, withMeal, type MealLog, type Slot } from './foodLog'
import type { MealDay } from './mealDay'

const MONDAY = '2001-01-01'
const SUNDAY = '2001-01-07'
const NEEDS = { calories: 2000, protein: 130 }
const log = (calories: number, protein: number, vegetables = true): MealLog => ({ source: 'assiette', label: 'x', calories, protein, vegetables })
const day = (index: number, meals: Partial<Record<Slot, MealLog>>, extra: Partial<MealDay> = {}) =>
  ({ date: addDays(MONDAY, index), day: { habits: [], dinnerDone: false, meals, ...extra } })
const full = { 'petit-dejeuner': log(400, 30), dejeuner: log(800, 50), diner: log(700, 50) }

describe('repas noté', () => {
  it('reprend les valeurs d’une recette, à la portion mangée', () => {
    for (const recipe of MEAL_DATA.recipes) {
      const one = recipeLog(recipe, MEAL_DATA.ingredients)
      expect(one.calories).toBeGreaterThan(0)
      expect(recipeLog(recipe, MEAL_DATA.ingredients, 2).calories).toBeGreaterThan(one.calories)
    }
    expect(recipeLog(RECIPE_BY_ID.get('porridge-banane-skyr')!, MEAL_DATA.ingredients).vegetables).toBe(false)
  })

  it('estime une assiette en chiffres ronds, plus grande donc plus riche', () => {
    const normal = plateLog(DEFAULT_PLATE)
    expect(normal).toMatchObject({ calories: 450, protein: 35, vegetables: false })
    expect(plateLog({ ...DEFAULT_PLATE, size: 'grande' }).calories).toBeGreaterThan(normal.calories)
    expect(plateLog({ ...DEFAULT_PLATE, vegetables: 'bien' }).vegetables).toBe(true)
    expect(plateLog({ size: 'normale', protein: 'rien', starch: 'rien', vegetables: 'rien', extras: [] }).calories).toBe(0)
    // Les extras ne dépendent pas de la taille de l'assiette.
    expect(plateLog({ size: 'grande', protein: 'rien', starch: 'rien', vegetables: 'rien', extras: ['sucre'] }).calories).toBe(300)
  })

  it('garde le dîner prévu et le dîner noté cohérents', () => {
    const empty: MealDay = { habits: ['eau'], dinnerDone: false }
    const done = withMeal(empty, 'diner', log(700, 50), true)
    expect(done).toMatchObject({ habits: ['eau'], dinnerDone: true, meals: { diner: { calories: 700 } } })
    expect(withMeal(done, 'diner', log(900, 20)).dinnerDone).toBe(false)
    expect(withMeal(done, 'diner', null)).toEqual({ habits: ['eau'], dinnerDone: false, meals: {} })
    expect(withMeal(done, 'dejeuner', log(500, 30)).dinnerDone).toBe(true)
  })

  it('retrouve un dîner coché avant que les repas se notent', () => {
    const planned = log(600, 40)
    expect(mealsOf({ habits: [], dinnerDone: true }, planned)).toEqual({ diner: planned })
    expect(mealsOf({ habits: [], dinnerDone: false }, planned)).toEqual({})
    expect(mealsOf(undefined, planned)).toEqual({})
  })
})

describe('bilan nutrition de la semaine', () => {
  it('sans rien de noté, ne juge pas', () => {
    const week = weekNutrition([], NEEDS, MONDAY, SUNDAY)
    expect(week).toMatchObject({ started: false, logged: 0, expected: 12 })
    expect(week.typical).toBeUndefined()
  })

  it('un repas oublié est signalé, jamais compté comme zéro', () => {
    const { dejeuner, ...noLunch } = full
    const breakfast = { 'petit-dejeuner': full['petit-dejeuner'] }
    const week = weekNutrition([day(0, full), day(1, noLunch), day(2, { ...breakfast, dejeuner })], NEEDS, MONDAY, SUNDAY)
    expect(week).toMatchObject({ logged: 4, expected: 12 })
    expect(week.typical).toEqual({ calories: 1900, protein: 130, caloriesVerdict: 'cible', proteinReached: true })
    expect(week.highlight).toContain('Belle semaine')
  })

  it('le petit-déjeuner est facultatif : ni oubli, ni blocage, ni repas supposé', () => {
    const { dejeuner, diner } = full
    const without = weekNutrition([day(0, { dejeuner, diner }), day(1, { dejeuner, diner })], NEEDS, MONDAY, addDays(MONDAY, 2))
    expect(without).toMatchObject({ logged: 4, expected: 4, breakfasts: 0, typical: { calories: 1500, protein: 100 } })
    const sometimes = weekNutrition([day(0, full), day(1, { dejeuner, diner })], NEEDS, MONDAY, addDays(MONDAY, 2))
    expect(sometimes).toMatchObject({ logged: 4, expected: 4, breakfasts: 1, typical: { calories: 1700 } })
  })

  it('attend deux déjeuners et deux dîners avant de donner une journée type', () => {
    const week = weekNutrition([day(0, full), day(1, { dejeuner: full.dejeuner })], NEEDS, MONDAY, SUNDAY)
    expect(week.typical).toBeUndefined()
    expect(week.highlight).toContain('Encore quelques repas')
  })

  it('répartit les collations sur les jours notés', () => {
    const week = weekNutrition([day(0, { ...full, collation: log(400, 10) }), day(1, full)], NEEDS, MONDAY, SUNDAY)
    expect(week.typical!.calories).toBe(2100)
  })

  it('la journée en cours et les autres semaines ne créent pas de repas manquant', () => {
    const days = [day(-1, full), day(0, full), day(1, { dejeuner: full.dejeuner }), day(7, full)]
    expect(weekNutrition(days, NEEDS, MONDAY, addDays(MONDAY, 1))).toMatchObject({ logged: 3, expected: 3 })
    expect(weekNutrition(days, NEEDS, MONDAY, addDays(MONDAY, 10))).toMatchObject({ logged: 3, expected: 14 })
  })

  it.each([
    [log(200, 45), 'dessous', 'légères'],
    [log(650, 20), 'cible', 'protéines en plus'],
    [log(900, 50), 'dessus', 'généreuse'],
    [log(650, 45, false), 'cible', 'légumes'],
  ])('conseille selon la semaine (%o)', (meal, verdict, text) => {
    const meals = { 'petit-dejeuner': meal, dejeuner: meal, diner: meal }
    const week = weekNutrition([day(0, meals), day(1, meals)], NEEDS, MONDAY, SUNDAY)
    expect(week.typical!.caloriesVerdict).toBe(verdict)
    expect(week.highlight).toContain(text)
  })

  it('compte habitudes et légumes', () => {
    const week = weekNutrition([day(0, full, { habits: ['eau'] }), day(1, { diner: log(1, 1, false) }, { habits: ['eau', 'legumes'] })], NEEDS, MONDAY, SUNDAY)
    expect(week.habits).toEqual({ eau: 2, legumes: 1, proteines: 0 })
    expect(week.vegetables).toEqual({ meals: 2, logged: 3 })
  })

  it('se montre d’office le dimanche et le lundi', () => {
    expect(nutritionReportDue(SUNDAY, 6)).toBe(MONDAY)
    expect(nutritionReportDue('2001-01-08', 0)).toBe(MONDAY)
    expect(nutritionReportDue('2001-01-09', 1)).toBeNull()
  })
})
