import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppDatabase } from './db'
import { createMenu, loadMenus, regenerateMenu, replaceMeal, setBought, setInStock } from './menu'

const MONDAY = '2001-01-01'
const settings = { target: { calories: 2000, protein: 130 }, excluded: [], seed: 1 }

describe('menus enregistrés', () => {
  let db: AppDatabase
  beforeEach(() => {
    db = new AppDatabase('test-menus')
  })
  afterEach(() => db.delete())

  it('enchaîne les menus sans chevauchement et oublie ceux qui sont finis', async () => {
    await createMenu(db, MONDAY, settings)
    await createMenu(db, '2001-01-03', settings)
    expect((await loadMenus(db, '2001-01-07')).map((menu) => menu.weekStart)).toEqual([MONDAY, '2001-01-08'])
    expect((await loadMenus(db, '2001-01-08')).map((menu) => menu.weekStart)).toEqual(['2001-01-08'])
  })

  it('refaire le menu garde les jours passés et les achats', async () => {
    const id = await createMenu(db, MONDAY, settings)
    await setBought(db, id, 'riz', 300)
    const before = (await db.weeklyMenus.get(id))!
    await regenerateMenu(db, id, '2001-01-04', { ...settings, seed: 2 })
    const after = (await db.weeklyMenus.get(id))!
    expect(after.days.slice(0, 3)).toEqual(before.days.slice(0, 3))
    expect(after.days.slice(3)).not.toEqual(before.days.slice(3))
    expect(after.bought).toEqual({ riz: 300 })
  })

  it('remplace un repas, coche, décoche et range en stock', async () => {
    const id = await createMenu(db, MONDAY, settings)
    await replaceMeal(db, id, 2, 'diner', 'fajitas-poulet')
    await setBought(db, id, 'riz', 300)
    await setBought(db, id, 'riz', 0)
    await setInStock(db, 'curry', true)
    await setInStock(db, 'miel', true)
    await setInStock(db, 'miel', false)
    const menu = (await db.weeklyMenus.get(id))!
    expect(menu.days[2].diner).toBe('fajitas-poulet')
    expect(menu.bought).toEqual({})
    expect(await db.pantry.toArray()).toEqual([{ id: 'curry' }])
  })
})
