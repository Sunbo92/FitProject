import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppDatabase } from './db'
import { RECIPE_BY_ID } from '../data/meals'
import { withMeal } from '../engines/foodLog'
import { createMenu, loadMenus, loadTaste, proposeAgain, trainingDates, regenerateMenu, replaceDinner, setBought, setInStock, updateMealDay } from './menu'

const MONDAY = '2001-01-01'
const settings = { target: { calories: 700, protein: 50 }, excluded: [], seed: 1 }

describe('menus enregistrés', () => {
  let db: AppDatabase
  beforeEach(() => {
    db = new AppDatabase('test-menus')
  })
  afterEach(() => db.delete())

  it('prévoit les soirs restants, un seul menu par semaine, et masque la semaine finie', async () => {
    const id = await createMenu(db, MONDAY, '2001-01-03', settings)
    expect(await createMenu(db, MONDAY, '2001-01-03', settings)).toBe(id)
    await createMenu(db, '2001-01-08', '2001-01-03', settings)
    const menus = await loadMenus(db, '2001-01-05')
    expect(menus.map((menu) => menu.weekStart)).toEqual([MONDAY, '2001-01-08'])
    expect(menus[0].dinners.map((dinner) => dinner.date)).toEqual(['2001-01-03', '2001-01-04', '2001-01-05'])
    expect((await loadMenus(db, '2001-01-06')).map((menu) => menu.weekStart)).toEqual(['2001-01-08'])
  })

  it('refaire le menu garde les dîners passés et les achats', async () => {
    const id = await createMenu(db, MONDAY, MONDAY, settings)
    await setBought(db, id, 'riz', 300)
    const before = (await db.weeklyMenus.get(id))!
    await regenerateMenu(db, id, '2001-01-03', { ...settings, seed: 2 })
    const after = (await db.weeklyMenus.get(id))!
    expect(after.dinners.slice(0, 2)).toEqual(before.dinners.slice(0, 2))
    expect(after.dinners.slice(2)).not.toEqual(before.dinners.slice(2))
    expect(after.dinners).toHaveLength(5)
    expect(after.bought).toEqual({ riz: 300 })
  })

  it('retient les recettes changées et cuisinées', async () => {
    const WEEK_2 = '2001-01-08'
    const ids = [await createMenu(db, MONDAY, MONDAY, settings), await createMenu(db, WEEK_2, MONDAY, settings)]
    await replaceDinner(db, ids[0], MONDAY, 'fajitas-poulet', 1)
    await replaceDinner(db, ids[0], MONDAY, 'chili-tofu-haricots-rouges', 1)
    await replaceDinner(db, ids[1], WEEK_2, 'fajitas-poulet', 1)
    expect((await loadTaste(db)).aside).toEqual([])
    await replaceDinner(db, ids[1], WEEK_2, 'chili-tofu-haricots-rouges', 1)
    expect((await loadTaste(db)).aside).toEqual(['fajitas-poulet'])
    await regenerateMenu(db, ids[1], WEEK_2, settings)
    expect((await db.weeklyMenus.get(ids[1]))!.dinners.map(({ recipeId }) => recipeId)).not.toContain('fajitas-poulet')
    expect((await loadTaste(db)).aside).toEqual(['fajitas-poulet'])
    await proposeAgain(db, 'fajitas-poulet')
    // Dîner coché avant que les repas se notent, puis recette notée par son nom.
    await updateMealDay(db, MONDAY, (day) => ({ ...day, dinnerDone: true }))
    const label = RECIPE_BY_ID.get('fajitas-poulet')!.name
    await updateMealDay(db, '2001-01-02', (day) => withMeal(day, 'dejeuner', { source: 'recette', label, calories: 1, protein: 1, vegetables: true }))
    expect(await loadTaste(db)).toEqual({ aside: [], made: { 'chili-tofu-haricots-rouges': 1, 'fajitas-poulet': 1 } })
  })

  it('lit les jours de séance du programme en cours et ceux déjà faits', () => {
    const at = (date: string, programId: number, status: 'planned' | 'done') => ({ id: 1, templateKey: 'a', week: 1, date, programId, status })
    const plan = { program: { id: 2 }, all: [at('a', 1, 'done'), at('b', 1, 'planned'), at('c', 2, 'planned')] }
    expect(trainingDates(plan as Parameters<typeof trainingDates>[0])).toEqual(['a', 'c'])
  })

  it('remplace un dîner, coche, décoche et range en stock', async () => {
    const id = await createMenu(db, MONDAY, MONDAY, settings)
    await replaceDinner(db, id, '2001-01-03', 'fajitas-poulet', 1.25)
    await setBought(db, id, 'riz', 300)
    await setBought(db, id, 'riz', 0)
    await setInStock(db, 'curry', true)
    await setInStock(db, 'miel', true)
    await setInStock(db, 'miel', false)
    const menu = (await db.weeklyMenus.get(id))!
    expect(menu.dinners[2]).toEqual({ date: '2001-01-03', recipeId: 'fajitas-poulet', portion: 1.25 })
    expect(menu.bought).toEqual({})
    expect(await db.pantry.toArray()).toEqual([{ id: 'curry' }])
  })
})

describe('journée de repas enregistrée', () => {
  it('garde les habitudes et le dîner cochés le même jour', async () => {
    const db = new AppDatabase('test-journee')
    await Promise.all([
      updateMealDay(db, MONDAY, (day) => ({ ...day, habits: [...day.habits, 'eau'] })),
      updateMealDay(db, MONDAY, (day) => ({ ...day, dinnerDone: true })),
    ])
    expect(await db.mealDays.toArray()).toEqual([{ id: MONDAY, habits: ['eau'], dinnerDone: true }])
    const lunch = { source: 'assiette' as const, label: 'x', calories: 500, protein: 30, vegetables: true }
    await updateMealDay(db, MONDAY, (day) => withMeal(day, 'dejeuner', lunch))
    await updateMealDay(db, MONDAY, (day) => ({ ...day, habits: [] }))
    expect(await db.mealDays.get(MONDAY)).toEqual({ id: MONDAY, habits: [], dinnerDone: true, meals: { dejeuner: lunch } })
    await db.delete()
  })
})

describe('passage de la version 2', () => {
  it('garde les dîners du lundi au vendredi et les achats, sans perdre le reste', async () => {
    const old = new Dexie('test-migration')
    old.version(2).stores({ profile: 'id', measures: '++id, date', weeklyMenus: '++id, weekStart', pantry: 'id' })
    const days = (prefix: string) => Array.from({ length: 7 }, (_, i) => ({ 'petit-dejeuner': 'x', dejeuner: 'x', collation: 'x', diner: `${prefix}${i}` }))
    // Dimanche : une seule semaine. Puis dimanche suivant, dont le lundi ouvre une autre semaine.
    await old.table('weeklyMenus').bulkAdd([
      { weekStart: '2000-12-31', days: days('a'), portion: 1.25, bought: { riz: 300 } },
      { weekStart: '2001-01-10', days: days('b'), portion: 1, bought: {} },
    ])
    await old.table('measures').add({ date: MONDAY, weightKg: 70 })
    old.close()

    const db = new AppDatabase('test-migration')
    const menus = await db.weeklyMenus.orderBy('weekStart').toArray()
    expect(menus.map((menu) => [menu.weekStart, menu.dinners.map((dinner) => dinner.recipeId).join()])).toEqual([
      [MONDAY, 'a1,a2,a3,a4,a5'],
      ['2001-01-08', 'b0,b1,b2'],
      ['2001-01-15', 'b5,b6'],
    ])
    expect(menus[0]).toMatchObject({ bought: { riz: 300 }, dinners: [{ date: MONDAY, portion: 1.25 }, {}, {}, {}, {}] })
    expect(menus[0]).not.toHaveProperty('days')
    expect(await db.measures.count()).toBe(1)
    await db.delete()
  })
})
