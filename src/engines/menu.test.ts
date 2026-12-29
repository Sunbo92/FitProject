import { describe, expect, it } from 'vitest'
import ingredientsJson from '../data/ingredients.json'
import recipesJson from '../data/recipes.json'
import {
  AISLES, alternatives, dinnerDates, dinnerNutrition, dinnerTarget, dinnerTargetOn, generateMenu, isOnTarget, mondayOf, stillFits,
  roundForShopping, shoppingList, WEEKLY_LIMITS, type Menu, type MenuData, type MenuRequest, type Target,
} from './menu'
import { dailyNeeds, isAllowed, type Body } from './nutrition'
import { FOODS } from './profile'

const data: MenuData = { recipes: recipesJson, ingredients: ingredientsJson }
const DATES = dinnerDates('2001-01-01', '2001-01-01')
const TARGET: Target = { calories: 730, protein: 50 }
const make = (request: Partial<MenuRequest> = {}) => generateMenu({ ...data, dates: DATES, target: TARGET, excluded: [], seed: 1, ...request })
const recipe = (id: string) => data.recipes.find((item) => item.id === id)!
const ids = (menu: Menu) => menu.dinners.map((dinner) => dinner.recipeId)
const offTarget = (menu: Menu, target: Target) =>
  menu.dinners.filter((dinner) => !isOnTarget(dinnerNutrition(recipe(dinner.recipeId), dinner.portion, data), target))

// Corps d'exemple arbitraires, du plus léger au plus lourd.
const BODIES = (['femme', 'homme'] as const).flatMap((sex) =>
  ([[155, 50], [165, 65], [175, 80], [185, 95]] as const).flatMap(([heightCm, weightKg]) =>
    [25, 55].map((age) => ({ sex, heightCm, weightKg, age }))))
const TARGETS = BODIES.flatMap((body) =>
  (['perte', 'forme', 'muscle'] as const).flatMap((goal) =>
    (['leger', 'modere'] as const).map((activity) => {
      const full: Body = { ...body, goal, activity }
      return { name: `${body.sex} ${body.weightKg} kg ${body.age} ans, ${goal}, ${activity}`, target: dinnerTarget(dailyNeeds(full)) }
    })))

describe('dîners de la semaine', () => {
  it('vont du lundi au vendredi, à partir d’aujourd’hui', () => {
    expect(mondayOf('2001-01-07')).toBe('2001-01-01')
    expect(DATES).toEqual(['2001-01-01', '2001-01-02', '2001-01-03', '2001-01-04', '2001-01-05'])
    expect(dinnerDates('2001-01-01', '2001-01-04')).toEqual(['2001-01-04', '2001-01-05'])
    expect(dinnerDates('2001-01-01', '2001-01-06')).toEqual([])
  })

  it('visent 35 % des besoins du jour, jamais calculés sous 1200 kcal', () => {
    expect(dinnerTarget({ calories: 2000, protein: 140 })).toEqual({ calories: 700, protein: 49 })
    expect(dinnerTarget({ calories: 900, protein: 100 })).toEqual({ calories: 420, protein: 35 })
  })

  it.each(TARGETS)('$name : 5 dîners différents dans la cible', ({ target }) => {
    const menu = make({ target })
    expect(menu.dinners.map((dinner) => dinner.date)).toEqual(DATES)
    expect(offTarget(menu, target)).toEqual([])
    expect(new Set(ids(menu)).size).toBe(5)
    for (const { ingredients, meals } of WEEKLY_LIMITS) {
      expect(ids(menu).filter((id) => recipe(id).ingredients.some((item) => ingredients.includes(item.id))).length).toBeLessThanOrEqual(meals)
    }
    for (const id of ids(menu)) expect(recipe(id).meals).toContain('diner')
  })

  it.each(FOODS)('sans %s : l’aliment est absent et la cible tenue', (food) => {
    const menu = make({ excluded: [food], seed: 2 })
    expect(ids(menu).filter((id) => !isAllowed(recipe(id), data.ingredients, [food]))).toEqual([])
    expect(offTarget(menu, TARGET)).toEqual([])
  })

  it('restent possibles quand tout est exclu, sans aliment interdit', () => {
    const excluded = [...FOODS]
    const menu = make({ excluded, seed: 3 })
    expect(menu.dinners).toHaveLength(5)
    expect(ids(menu).every((id) => isAllowed(recipe(id), data.ingredients, excluded))).toBe(true)
  })

  it('sont reproductibles, et changent avec la graine', () => {
    expect(make({ seed: 4 })).toEqual(make({ seed: 4 }))
    expect(make({ seed: 4 })).not.toEqual(make({ seed: 5 }))
  })

  it('gardent les soirs passés et varient d’une semaine à l’autre', () => {
    const first = make({ seed: 6 })
    const redone = make({ seed: 7, locked: first.dinners.slice(0, 2) })
    expect(redone.dinners.slice(0, 2)).toEqual(first.dinners.slice(0, 2))
    expect(new Set(ids(redone)).size).toBe(5)
    expect(ids(make({ seed: 8, recent: ids(first) })).filter((id) => ids(first).includes(id))).toEqual([])
  })
})

describe('soirs de séance', () => {
  const WEEKS = [[0], [0, 3], [0, 2, 4], [0, 1, 3, 4]].map((days) => days.map((day) => DATES[day]))
  const total = (values: number[]) => values.reduce((sum, value) => sum + value, 0)

  it('visent plus, sans changer le total de la semaine', () => {
    expect(DATES.map((date) => dinnerTargetOn(date, { calories: 700, protein: 50 }, WEEKS[1]).calories)).toEqual([763, 658, 658, 763, 658])
    for (const sessions of WEEKS) {
      expect(Math.abs(total(DATES.map((date) => dinnerTargetOn(date, TARGET, sessions).calories)) - 5 * TARGET.calories)).toBeLessThanOrEqual(3)
    }
    for (const sessions of [[], DATES, ['2001-01-06']]) expect(dinnerTargetOn(DATES[0], TARGET, sessions)).toEqual(TARGET)
  })

  it.each(TARGETS)('$name : dîners plus copieux ces soirs-là, total tenu à 3 %', ({ target }) => {
    WEEKS.forEach((sessions, seed) => {
      const { dinners } = make({ target, sessions, seed })
      const calories = (dinner: (typeof dinners)[number]) => dinnerNutrition(recipe(dinner.recipeId), dinner.portion, data).calories
      const trained = dinners.filter(({ date }) => sessions.includes(date)).map(calories)
      const others = dinners.filter(({ date }) => !sessions.includes(date)).map(calories)
      expect(Math.min(...trained)).toBeGreaterThan(Math.max(...others))
      expect(Math.abs(total([...trained, ...others]) / (5 * target.calories) - 1)).toBeLessThan(0.03)
      expect(new Set(dinners.map(({ recipeId }) => recipeId)).size).toBe(5)
      // Une séance reportée ne déclenche pas d'alerte sur un dîner déjà prévu.
      expect(dinners.filter((dinner) => !stillFits(dinner, target, [], data))).toEqual([])
    })
  })
})

describe('goûts', () => {
  it('ne proposent plus une recette écartée, sauf en dernier recours', () => {
    const first = ids(make({ seed: 6 }))
    for (let seed = 0; seed < 10; seed++) {
      expect(ids(make({ seed, taste: { aside: first, made: {} } })).filter((id) => first.includes(id))).toEqual([])
    }
    const all = data.recipes.map(({ id }) => id)
    expect(make({ taste: { aside: all, made: {} } }).dinners).toHaveLength(5)
  })

  it('favorisent les recettes cuisinées, sans répéter la semaine passée ni figer le menu', () => {
    const SEEDS = Array.from({ length: 20 }, (_, seed) => seed)
    const usual = SEEDS.flatMap((seed) => ids(make({ seed })))
    const fits = alternatives({ dinners: [] }, DATES[0], TARGET, [], data).filter((item) => item.onTarget).map((item) => item.recipe.id)
    // Des recettes que le moteur choisit peu de lui-même.
    const rare = fits.toSorted((a, b) => usual.filter((id) => id === a).length - usual.filter((id) => id === b).length).slice(0, 8)
    const made = Object.fromEntries(rare.map((id) => [id, 2]))
    const seen = (taste?: MenuRequest['taste'], recent?: string[]) =>
      SEEDS.flatMap((seed) => ids(make({ seed, taste, recent }))).filter((id) => id in made).length / SEEDS.length
    const before = seen()
    const favored = seen({ aside: [], made })
    expect(favored).toBeGreaterThan(before + 1)
    expect(favored).toBeLessThan(4)
    expect(seen({ aside: [], made }, rare)).toBeLessThan(0.5)
  })

  it('classent les remplacements : cuisinées devant, écartées à la fin', () => {
    const menu = make({ seed: 9 })
    const plain = alternatives(menu, DATES[2], TARGET, [], data)
    const liked = plain.filter((item) => item.onTarget).at(-1)!.recipe.id
    const aside = plain[0].recipe.id
    const list = alternatives(menu, DATES[2], TARGET, [], data, { aside: [aside], made: { [liked]: 1 } })
    expect(list[0].recipe.id).toBe(liked)
    expect(list.at(-1)).toMatchObject({ recipe: { id: aside }, aside: true })
  })
})

describe('remplacement d’un dîner', () => {
  it('propose des recettes permises et absentes du menu, celles qui tiennent la cible d’abord', () => {
    const menu = make({ excluded: ['Porc'], seed: 9 })
    const list = alternatives(menu, DATES[2], TARGET, ['Porc'], data)
    expect(list.length).toBeGreaterThan(5)
    expect(list[0].onTarget).toBe(true)
    const flags = list.map((item) => Number(item.onTarget))
    expect(flags).toEqual([...flags].sort((a, b) => b - a))
    for (const { recipe: option } of list) {
      expect(isAllowed(option, data.ingredients, ['Porc'])).toBe(true)
      expect(ids(menu)).not.toContain(option.id)
    }
  })
})

describe('liste de courses', () => {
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
  const menu: Menu = { dinners: ['a', 'b', 'b', 'a'].map((recipeId, i) => ({ date: DATES[i], recipeId, portion: 1.25 })) }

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
    const real = make({ seed: 10 })
    const expected = new Set(ids(real).flatMap((id) => recipe(id).ingredients.map((item) => item.id)))
    const listed = shoppingList(real, 2, data).aisles.flatMap((aisle) => aisle.items.map((item) => item.id))
    expect(new Set(listed)).toEqual(expected)
    expect(listed).toHaveLength(expected.size)
    for (const { aisle } of Object.values(data.ingredients)) expect(AISLES).toContain(aisle)
  })
})
