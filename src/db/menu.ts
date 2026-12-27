import { MEAL_DATA, RECIPE_BY_ID } from '../data/meals'
import { addDays } from '../engines/dates'
import { recipeLog } from '../engines/foodLog'
import type { MealDay } from '../engines/mealDay'
import { dinnerDates, generateMenu, mondayOf, type Target } from '../engines/menu'
import type { AppDatabase, WeeklyMenu } from './db'

export interface MenuSettings { target: Target; excluded: string[]; seed: number }

/** Menus qui ont encore un dîner à venir, dans l'ordre. */
export async function loadMenus(db: AppDatabase, today: string): Promise<WeeklyMenu[]> {
  const menus = await db.weeklyMenus.where('weekStart').aboveOrEqual(mondayOf(today)).sortBy('weekStart')
  return menus.filter((menu) => menu.dinners.some((dinner) => dinner.date >= today))
}

async function recentRecipes(db: AppDatabase, monday: string): Promise<string[]> {
  const previous = await db.weeklyMenus.where('weekStart').equals(addDays(monday, -7)).first()
  return previous?.dinners.map((dinner) => dinner.recipeId) ?? []
}

/** Crée les dîners de la semaine à partir d'aujourd'hui, ou rend le menu déjà prévu. */
export async function createMenu(db: AppDatabase, monday: string, today: string, { target, excluded, seed }: MenuSettings): Promise<number> {
  return db.transaction('rw', db.weeklyMenus, async () => {
    const existing = await db.weeklyMenus.where('weekStart').equals(monday).first()
    if (existing) return existing.id
    const recent = await recentRecipes(db, monday)
    const menu = generateMenu({ ...MEAL_DATA, dates: dinnerDates(monday, today), target, excluded, seed, recent })
    return db.weeklyMenus.add({ weekStart: monday, ...menu, bought: {} })
  })
}

/** Recompose les dîners à partir d'aujourd'hui ; les dîners passés et les achats restent. */
export async function regenerateMenu(db: AppDatabase, id: number, today: string, { target, excluded, seed }: MenuSettings): Promise<void> {
  await db.transaction('rw', db.weeklyMenus, async () => {
    const current = await db.weeklyMenus.get(id)
    if (!current) return
    const locked = current.dinners.filter((dinner) => dinner.date < today)
    const dates = current.dinners.map((dinner) => dinner.date)
    // Les dîners remplacés sont évités, sinon la même combinaison pourrait revenir.
    const recent = [...(await recentRecipes(db, current.weekStart)), ...current.dinners.map((dinner) => dinner.recipeId)]
    const menu = generateMenu({ ...MEAL_DATA, dates, target, excluded, seed, locked, recent })
    await db.weeklyMenus.put({ ...current, ...menu })
  })
}

export async function replaceDinner(db: AppDatabase, id: number, date: string, recipeId: string, portion: number): Promise<void> {
  await db.weeklyMenus.where('id').equals(id).modify((menu) => {
    menu.dinners = menu.dinners.map((dinner) => (dinner.date === date ? { date, recipeId, portion } : dinner))
  })
}

/** `quantity` à 0 décoche l'article. */
export async function setBought(db: AppDatabase, id: number, ingredientId: string, quantity: number): Promise<void> {
  await db.weeklyMenus.where('id').equals(id).modify((menu) => {
    if (quantity > 0) menu.bought[ingredientId] = quantity
    else delete menu.bought[ingredientId]
  })
}

export async function setInStock(db: AppDatabase, ingredientId: string, inStock: boolean): Promise<void> {
  if (inStock) await db.pantry.put({ id: ingredientId })
  else await db.pantry.delete(ingredientId)
}

/** Menus qui peuvent couvrir les jours à partir de `date`, dîners passés compris. */
export const loadMenusFrom = (db: AppDatabase, date: string): Promise<WeeklyMenu[]> =>
  db.weeklyMenus.where('weekStart').aboveOrEqual(mondayOf(date)).sortBy('weekStart')

/** Modifie une journée : habitudes, dîner fait, repas notés. */
export async function updateMealDay(db: AppDatabase, date: string, change: (day: MealDay) => MealDay): Promise<void> {
  await db.transaction('rw', db.mealDays, async () => {
    const day: MealDay = (await db.mealDays.get(date)) ?? { habits: [], dinnerDone: false }
    await db.mealDays.put({ ...change(day), id: date })
  })
}

/** Journées de `from` à `to`, avec le dîner prévu au menu ce jour-là. */
export async function loadMealDays(db: AppDatabase, from: string, to: string) {
  const [days, menus] = await Promise.all([db.mealDays.where('id').between(from, to, true, true).toArray(), loadMenusFrom(db, from)])
  return days.map((day) => {
    const dinner = menus.flatMap((menu) => menu.dinners).find(({ date }) => date === day.id)
    const recipe = dinner && RECIPE_BY_ID.get(dinner.recipeId)
    return { date: day.id, day, ...(recipe && { planned: recipeLog(recipe, MEAL_DATA.ingredients, dinner.portion) }) }
  })
}
