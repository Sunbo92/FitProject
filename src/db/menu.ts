import { MEAL_DATA } from '../data/meals'
import { addDays } from '../engines/dates'
import { generateMenu, MENU_DAYS, SLOTS, type Slot, type Target } from '../engines/menu'
import type { AppDatabase, WeeklyMenu } from './db'

export interface MenuSettings { target: Target; excluded: string[]; seed: number }

export const lastDay = (menu: WeeklyMenu): string => addDays(menu.weekStart, MENU_DAYS - 1)

/** Menus en cours et à venir, dans l'ordre. */
export async function loadMenus(db: AppDatabase, today: string): Promise<WeeklyMenu[]> {
  return db.weeklyMenus.where('weekStart').aboveOrEqual(addDays(today, 1 - MENU_DAYS)).sortBy('weekStart')
}

async function recentRecipes(db: AppDatabase, before: string): Promise<string[]> {
  const previous = await db.weeklyMenus.where('weekStart').below(before).last()
  return previous?.days.flatMap((day) => SLOTS.map((slot) => day[slot])) ?? []
}

/** Crée 7 jours de menus. Le début est repoussé s'il chevauche un menu existant. */
export async function createMenu(db: AppDatabase, start: string, { target, excluded, seed }: MenuSettings): Promise<number> {
  return db.transaction('rw', db.weeklyMenus, async () => {
    const last = await db.weeklyMenus.orderBy('weekStart').last()
    const weekStart = last && lastDay(last) >= start ? addDays(lastDay(last), 1) : start
    const recent = await recentRecipes(db, weekStart)
    const menu = generateMenu({ ...MEAL_DATA, target, excluded, seed, recent })
    return db.weeklyMenus.add({ weekStart, ...menu, bought: {} })
  })
}

/** Recompose les jours à partir d'aujourd'hui ; les jours passés et les achats restent. */
export async function regenerateMenu(db: AppDatabase, id: number, today: string, { target, excluded, seed }: MenuSettings): Promise<void> {
  await db.transaction('rw', db.weeklyMenus, async () => {
    const current = await db.weeklyMenus.get(id)
    if (!current) return
    const locked = current.days.filter((_, index) => addDays(current.weekStart, index) < today)
    const recent = await recentRecipes(db, current.weekStart)
    const menu = generateMenu({ ...MEAL_DATA, target, excluded, seed, locked, recent })
    await db.weeklyMenus.put({ ...current, ...menu })
  })
}

export async function replaceMeal(db: AppDatabase, id: number, dayIndex: number, slot: Slot, recipeId: string): Promise<void> {
  await db.weeklyMenus.where('id').equals(id).modify((menu) => {
    menu.days[dayIndex][slot] = recipeId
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
