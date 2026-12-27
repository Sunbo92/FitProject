import { describe, expect, it } from 'vitest'
import ingredientsJson from '../data/ingredients.json'
import recipesJson from '../data/recipes.json'
import {
  AISLES, alternatives, candidatesFor, dayNutrition, generateMenu, isOnTarget, MAX_USES, menuTarget,
  roundForShopping, shoppingList, SLOTS, WEEKLY_LIMITS, type Menu, type MenuData, type Target,
} from './menu'
import { dailyNeeds, isAllowed, type Body } from './nutrition'
import { FOODS } from './profile'

const data: MenuData = { recipes: recipesJson, ingredients: ingredientsJson }
const recipe = (id: string) => data.recipes.find((item) => item.id === id)!
const ids = (menu: Menu) => menu.days.flatMap((day) => SLOTS.map((slot) => day[slot]))
const uses = (menu: Menu) => Math.max(...ids(menu).map((id) => ids(menu).filter((other) => other === id).length))
const offTarget = (menu: Menu, target: Target) => menu.days.filter((day) => !isOnTarget(dayNutrition(day, menu.portion, data), target))

// Corps d'exemple arbitraires, du plus léger au plus lourd.
const BODIES = (['femme', 'homme'] as const).flatMap((sex) =>
  ([[155, 50], [165, 65], [175, 80], [185, 95]] as const).flatMap(([heightCm, weightKg]) =>
    [25, 55].map((age) => ({ sex, heightCm, weightKg, age }))))
const TARGETS = BODIES.flatMap((body) =>
  (['perte', 'forme', 'muscle'] as const).flatMap((goal) =>
    (['leger', 'modere'] as const).map((activity) => {
      const full: Body = { ...body, goal, activity }
      return { name: `${body.sex} ${body.weightKg} kg ${body.age} ans, ${goal}, ${activity}`, target: menuTarget(dailyNeeds(full)) }
    })))
const TARGET: Target = { calories: 2080, protein: 144 }

describe('menu de la semaine', () => {
  it.each(TARGETS)('$name : 7 jours dans la cible, aucun plat plus de deux fois', ({ target }) => {
    const menu = generateMenu({ ...data, target, excluded: [], seed: 1 })
    expect(menu.days).toHaveLength(7)
    expect(offTarget(menu, target)).toEqual([])
    expect(uses(menu)).toBeLessThanOrEqual(MAX_USES)
    for (const { ingredients, meals } of WEEKLY_LIMITS) {
      expect(ids(menu).filter((id) => recipe(id).ingredients.some((item) => ingredients.includes(item.id))).length).toBeLessThanOrEqual(meals)
    }
    for (const day of menu.days) {
      expect(day.dejeuner).not.toBe(day.diner)
      for (const slot of SLOTS) expect(recipe(day[slot]).meals).toContain(slot)
    }
  })

  it.each(FOODS)('sans %s : l’aliment est absent et la cible tenue', (food) => {
    const menu = generateMenu({ ...data, target: TARGET, excluded: [food], seed: 2 })
    expect(ids(menu).filter((id) => !isAllowed(recipe(id), data.ingredients, [food]))).toEqual([])
    expect(offTarget(menu, TARGET)).toEqual([])
  })

  it('reste possible quand tout est exclu, sans aliment interdit', () => {
    const excluded = [...FOODS]
    const menu = generateMenu({ ...data, target: TARGET, excluded, seed: 3 })
    expect(ids(menu).every((id) => isAllowed(recipe(id), data.ingredients, excluded))).toBe(true)
  })

  it('est reproductible, et change avec la graine', () => {
    const make = (seed: number) => generateMenu({ ...data, target: TARGET, excluded: [], seed })
    expect(make(4)).toEqual(make(4))
    expect(make(4).days).not.toEqual(make(5).days)
  })

  it('réutilise les ingrédients frais', () => {
    const fresh = (menuIds: string[]) =>
      new Set(menuIds.flatMap((id) => recipe(id).ingredients.map((i) => i.id)).filter((id) => !['Épicerie', 'Surgelés'].includes(data.ingredients[id].aisle))).size
    const everything = fresh(data.recipes.map((item) => item.id))
    const sizes = [1, 2, 3, 4, 5].map((seed) => fresh(ids(generateMenu({ ...data, target: TARGET, excluded: [], seed }))))
    expect(Math.max(...sizes)).toBeLessThan(everything * 0.7)
  })

  it('garde les jours passés et varie d’une semaine à l’autre', () => {
    const first = generateMenu({ ...data, target: TARGET, excluded: [], seed: 6 })
    const redone = generateMenu({ ...data, target: TARGET, excluded: [], seed: 7, locked: first.days.slice(0, 3) })
    expect(redone.days.slice(0, 3)).toEqual(first.days.slice(0, 3))
    expect(uses(redone)).toBeLessThanOrEqual(MAX_USES)
    const second = generateMenu({ ...data, target: TARGET, excluded: [], seed: 8, recent: ids(first) })
    const common = new Set(ids(second).filter((id) => ids(first).includes(id)))
    expect(common.size).toBeLessThan(new Set(ids(second)).size / 2)
  })

  it('ne descend pas sous 1200 kcal', () => {
    expect(menuTarget({ calories: 900, protein: 70 })).toEqual({ calories: 1200, protein: 70 })
  })
})

describe('remplacement d’un repas', () => {
  const menu = generateMenu({ ...data, target: TARGET, excluded: ['Porc'], seed: 9 })

  it.each(SLOTS)('%s : propose des recettes permises, celles qui tiennent la cible d’abord', (slot) => {
    const list = alternatives(menu, 2, slot, TARGET, ['Porc'], data)
    expect(list.length).toBeGreaterThan(0)
    expect(list.map((item) => item.onTarget)).toEqual(list.map((item) => item.onTarget).sort((a, b) => Number(b) - Number(a)))
    for (const { recipe: option } of list) {
      expect(candidatesFor(slot, data, ['Porc'])).toContain(option)
      expect(SLOTS.map((s) => menu.days[2][s])).not.toContain(option.id)
      const days = menu.days.map((day, index) => (index === 2 ? { ...day, [slot]: option.id } : day))
      expect(uses({ ...menu, days })).toBeLessThanOrEqual(MAX_USES)
    }
  })
})

describe('liste de courses', () => {
  const day = { 'petit-dejeuner': 'a', dejeuner: 'b', diner: 'b', collation: 'a' }
  const small: MenuData = {
    ingredients: {
      riz: { name: 'Riz', aisle: 'Épicerie', unit: 'g', kcal: 0, protein: 0 },
      oeuf: { name: 'Œuf', aisle: 'Crèmerie', unit: 'piece', kcal: 0, protein: 0 },
    },
    recipes: [
      { id: 'a', name: 'A', meals: [], minutes: 1, tags: [], steps: [], ingredients: [{ id: 'oeuf', qty: 1 }] },
      { id: 'b', name: 'B', meals: [], minutes: 1, tags: [], steps: [], ingredients: [{ id: 'riz', qty: 60 }, { id: 'oeuf', qty: 1 }] },
    ],
  }
  const menu: Menu = { days: [day], portion: 1.25 }

  it('additionne ta part et une portion par autre convive', () => {
    // Œufs : 4 × 2,25 = 9 ; riz : 120 × 2,25 = 270, arrondi à 300.
    expect(shoppingList(menu, 2, small).aisles).toEqual([
      { name: 'Crèmerie', items: [expect.objectContaining({ id: 'oeuf', needed: 9, missing: 9 })] },
      { name: 'Épicerie', items: [expect.objectContaining({ id: 'riz', needed: 300, missing: 300 })] },
    ])
    expect(shoppingList(menu, 1, small).aisles[0].items[0].needed).toBe(5)
  })

  it('ne redemande que la différence après un achat', () => {
    const [eggs, rice] = shoppingList(menu, 2, small, { oeuf: 6, riz: 400 }).aisles.map((aisle) => aisle.items[0].missing)
    expect([eggs, rice]).toEqual([3, 0])
  })

  it('retire ce qui est en stock', () => {
    const list = shoppingList(menu, 2, small, {}, ['riz'])
    expect(list.aisles.map((aisle) => aisle.name)).toEqual(['Crèmerie'])
    expect(list.inStock.map((item) => item.id)).toEqual(['riz'])
  })

  it('arrondit toujours au-dessus', () => {
    expect([[2.1, 'piece'], [9, 'piece'], [7.2, 'g'], [101, 'g'], [410, 'ml']].map(([qty, unit]) => roundForShopping(qty as number, unit as string)))
      .toEqual([3, 9, 8, 110, 450])
  })

  it('couvre tous les ingrédients d’un vrai menu et connaît tous les rayons', () => {
    const real = generateMenu({ ...data, target: TARGET, excluded: [], seed: 10 })
    const expected = new Set(ids(real).flatMap((id) => recipe(id).ingredients.map((item) => item.id)))
    const listed = shoppingList(real, 2, data).aisles.flatMap((aisle) => aisle.items.map((item) => item.id))
    expect(new Set(listed)).toEqual(expected)
    expect(listed).toHaveLength(expected.size)
    for (const { aisle } of Object.values(data.ingredients)) expect(AISLES).toContain(aisle)
  })
})
