import { isAllowed, recipeNutrition, type Ingredient, type Recipe } from './nutrition'

// Générateur de menus et liste de courses. Fonctions pures : même graine, même menu.

export const SLOTS = ['petit-dejeuner', 'dejeuner', 'diner', 'collation'] as const
export type Slot = (typeof SLOTS)[number]
export const SLOT_LABELS: Record<Slot, string> = {
  'petit-dejeuner': 'Petit-déjeuner',
  dejeuner: 'Déjeuner',
  diner: 'Dîner',
  collation: 'Collation',
}
/** Identifiant de recette par repas. */
export type MenuDay = Record<Slot, string>

export interface Target { calories: number; protein: number }

export const MENU_DAYS = 7
export const MAX_USES = 2
export const TOLERANCE = 0.1
/** En dessous, un menu ne se compose pas sans avis médical : la cible est relevée. */
export const MIN_CALORIES = 1200
/** Repas par semaine à ne pas dépasser, tant que les cibles et les exclusions le permettent. */
export const WEEKLY_LIMITS: { ingredients: string[]; meals: number }[] = [
  { ingredients: ['thon'], meals: 2 },
  { ingredients: ['jambon'], meals: 1 },
  { ingredients: ['boeuf', 'porc'], meals: 3 },
]
const PORTION_STEP = 0.25
const MIN_PORTION = 0.75
const ITERATIONS = 6000

export interface MenuData { recipes: Recipe[]; ingredients: Record<string, Ingredient> }

export interface MenuRequest extends MenuData {
  target: Target
  excluded: string[]
  seed: number
  /** Premiers jours à garder tels quels (déjà passés). */
  locked?: MenuDay[]
  /** Recettes du menu précédent, évitées si possible. */
  recent?: string[]
}

export interface Menu {
  days: MenuDay[]
  /** Taille des parts de l'utilisateur ; les autres convives mangent une portion standard. */
  portion: number
}

export const menuTarget = (needs: Target): Target => ({
  calories: Math.max(MIN_CALORIES, needs.calories),
  protein: needs.protein,
})

/** Recettes possibles par repas. Sans petit-déjeuner possible, on puise dans les collations, et inversement. */
export function candidatesFor(slot: Slot, { recipes, ingredients }: MenuData, excluded: string[]): Recipe[] {
  const allowed = recipes.filter((recipe) => isAllowed(recipe, ingredients, excluded))
  const own = allowed.filter((recipe) => recipe.meals.includes(slot))
  if (own.length > 0) return own
  const fallback = slot === 'petit-dejeuner' ? 'collation' : slot === 'collation' ? 'petit-dejeuner' : null
  return allowed.filter((recipe) => fallback !== null && recipe.meals.includes(fallback))
}

/** Deux fois au plus, sauf si trop peu de recettes restent pour remplir la semaine. */
function maxUses(slot: Slot, candidateCount: number): number {
  const meals = slot === 'dejeuner' || slot === 'diner' ? 2 * MENU_DAYS : MENU_DAYS
  return Math.max(MAX_USES, Math.ceil(meals / candidateCount))
}

export function dayNutrition(day: MenuDay, portion: number, { recipes, ingredients }: MenuData): Target {
  let calories = 0
  let protein = 0
  for (const slot of SLOTS) {
    const recipe = recipes.find((item) => item.id === day[slot])
    if (!recipe) continue
    const value = recipeNutrition(recipe, ingredients)
    calories += value.kcal * portion
    protein += value.protein * portion
  }
  return { calories: Math.round(calories), protein: Math.round(protein) }
}

/** Calories à 10 % près et protéines à 10 % près au minimum ; un surplus de protéines est accepté. */
export function isOnTarget(day: Target, target: Target): boolean {
  return (
    Math.abs(day.calories - target.calories) <= target.calories * TOLERANCE &&
    day.protein >= target.protein * (1 - TOLERANCE)
  )
}

/** Générateur pseudo-aléatoire mulberry32. */
function randomFrom(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function dayCost(kcal: number, protein: number, target: Target): number {
  // Marge d'un demi-point pour que les arrondis d'affichage restent dans la cible.
  const limit = TOLERANCE - 0.005
  const gap = Math.abs(kcal / target.calories - 1)
  const ratio = protein / target.protein
  let cost = gap > limit ? 100 + (gap - limit) * 2000 : gap * 20
  if (ratio < 1 - limit) cost += 100 + (1 - limit - ratio) * 2000
  else if (ratio < 1) cost += (1 - ratio) * 20
  else if (ratio > 1 + limit) cost += (ratio - 1 - limit) * 30
  return cost
}

/**
 * Compose 7 jours par recuit simulé : cibles du jour d'abord, puis peu de produits frais
 * différents à acheter, peu de répétitions et peu de plats du menu précédent.
 */
export function generateMenu(request: MenuRequest): Menu {
  const { recipes, ingredients, target, excluded, seed, locked = [], recent = [] } = request
  const values = new Map(recipes.map((recipe) => [recipe.id, recipeNutrition(recipe, ingredients)]))
  const fresh = new Map(recipes.map((recipe) => [
    recipe.id,
    recipe.ingredients.map((item) => item.id).filter((id) => !['Épicerie', 'Surgelés'].includes(ingredients[id].aisle)),
  ]))
  const limits = new Map(recipes.map((recipe) => [
    recipe.id,
    WEEKLY_LIMITS.flatMap((limit, index) => (recipe.ingredients.some((item) => limit.ingredients.includes(item.id)) ? [index] : [])),
  ]))
  const pools = Object.fromEntries(
    SLOTS.map((slot) => [slot, candidatesFor(slot, request, excluded).map((recipe) => recipe.id)]),
  ) as Record<Slot, string[]>
  for (const slot of SLOTS) if (pools[slot].length === 0) throw new Error(`Aucune recette possible : ${slot}`)
  const recentIds = new Set(recent)

  const average = (ids: string[]) => ids.reduce((sum, id) => sum + values.get(id)!.kcal, 0) / ids.length
  const standardDay = SLOTS.reduce((sum, slot) => sum + average(pools[slot]), 0)
  const nearest = Math.round(target.calories / standardDay / PORTION_STEP) * PORTION_STEP
  const portions = [...new Set([-1, 0, 1].map((step) => Math.max(MIN_PORTION, nearest + step * PORTION_STEP)))]

  const costOf = (days: MenuDay[], portion: number): number => {
    let cost = Math.abs(portion - 1) * 4
    const uses = new Map<string, number>()
    const bought = new Set<string>()
    const limited = WEEKLY_LIMITS.map(() => 0)
    days.forEach((day, index) => {
      let kcal = 0
      let protein = 0
      for (const slot of SLOTS) {
        const id = day[slot]
        const count = (uses.get(id) ?? 0) + 1
        uses.set(id, count)
        if (count > 1) cost += count > maxUses(slot, pools[slot].length) ? 1000 : 1.5
        if (recentIds.has(id)) cost += 2
        for (const index of limits.get(id) ?? []) {
          if (++limited[index] > WEEKLY_LIMITS[index].meals) cost += 60
        }
        for (const item of fresh.get(id) ?? []) bought.add(item)
        kcal += (values.get(id)?.kcal ?? 0) * portion
        protein += (values.get(id)?.protein ?? 0) * portion
      }
      if (day.dejeuner === day.diner && pools.diner.length > 1) cost += 1000
      if (index >= locked.length) cost += dayCost(kcal, protein, target)
    })
    return cost + bought.size * 2
  }

  const random = randomFrom(seed)
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)]
  let best: Menu & { cost: number } | null = null

  for (const portion of portions) {
    const days: MenuDay[] = Array.from({ length: MENU_DAYS }, (_, index) =>
      locked[index]
        ? { ...locked[index] }
        : (Object.fromEntries(SLOTS.map((slot) => [slot, pick(pools[slot])])) as MenuDay))
    let cost = costOf(days, portion)
    const keep = () => {
      if (!best || cost < best.cost) best = { days: days.map((day) => ({ ...day })), portion, cost }
    }
    keep()
    const free = days.slice(locked.length)
    for (let step = 0; step < ITERATIONS && free.length > 0; step++) {
      const temperature = 30 * Math.pow(0.005, step / ITERATIONS)
      const slot = pick(SLOTS)
      const day = pick(free)
      // Une fois sur trois, échange entre deux jours ; sinon, nouvelle recette.
      const other = random() < 1 / 3 ? pick(free) : null
      const before = day[slot]
      const swapped = other?.[slot]
      day[slot] = swapped ?? pick(pools[slot])
      if (other) other[slot] = before
      const next = costOf(days, portion)
      if (next <= cost || random() < Math.exp((cost - next) / temperature)) {
        cost = next
        keep()
      } else {
        if (other) other[slot] = swapped!
        day[slot] = before
      }
    }
  }
  const { days, portion } = best!
  return { days, portion }
}

export interface Alternative {
  recipe: Recipe
  /** La journée reste dans la cible avec cette recette. */
  onTarget: boolean
  /** Ingrédients absents du reste de la semaine. */
  extra: number
}

/** Recettes proposées à la place d'un repas, les meilleures d'abord. */
export function alternatives(menu: Menu, dayIndex: number, slot: Slot, target: Target, excluded: string[], data: MenuData): Alternative[] {
  const day = menu.days[dayIndex]
  const others = menu.days.flatMap((item, index) => SLOTS.filter((s) => index !== dayIndex || s !== slot).map((s) => item[s]))
  const used = new Set(others.flatMap((id) => data.recipes.find((recipe) => recipe.id === id)?.ingredients.map((item) => item.id) ?? []))
  const pool = candidatesFor(slot, data, excluded)
  const limit = maxUses(slot, pool.length)
  const sameDay = SLOTS.filter((s) => s !== slot).map((s) => day[s])
  return pool
    .filter(({ id }) => id !== day[slot] && !sameDay.includes(id) && others.filter((other) => other === id).length < limit)
    .map((recipe) => ({
      recipe,
      onTarget: isOnTarget(dayNutrition({ ...day, [slot]: recipe.id }, menu.portion, data), target),
      extra: recipe.ingredients.filter((item) => !used.has(item.id)).length,
    }))
    .sort((a, b) => Number(b.onTarget) - Number(a.onTarget) || a.extra - b.extra)
}

/** Portions à cuisiner : la part de l'utilisateur et une portion standard par autre convive. */
export const totalPortions = (portion: number, servings: number): number => portion + Math.max(1, servings) - 1

/** Ordre du parcours en magasin, surgelés à la fin. */
export const AISLES = ['Fruits et légumes', 'Boulangerie', 'Boucherie', 'Poissonnerie', 'Crèmerie', 'Épicerie', 'Surgelés'] as const

export interface ShoppingItem {
  id: string
  name: string
  unit: string
  /** Quantité de la semaine, arrondie pour l'achat. */
  needed: number
  /** Reste à acheter ; 0 = coché. */
  missing: number
}
export interface ShoppingList {
  aisles: { name: string; items: ShoppingItem[] }[]
  /** Ingrédients du menu déclarés en stock, retirés de la liste. */
  inStock: ShoppingItem[]
}

/** Arrondi au-dessus : à l'unité pour les pièces et petites quantités, à 10 g ou 50 g ensuite. */
export function roundForShopping(qty: number, unit: string): number {
  const step = unit === 'piece' || qty < 20 ? 1 : qty < 200 ? 10 : 50
  return Math.ceil(qty / step - 1e-9) * step
}

/**
 * Additionne les ingrédients de la semaine. `bought` garde la quantité déjà achetée : si le menu
 * change ensuite, seule la différence revient dans la liste.
 */
export function shoppingList(
  menu: Menu,
  servings: number,
  { recipes, ingredients }: MenuData,
  bought: Record<string, number> = {},
  stock: string[] = [],
): ShoppingList {
  const totals = new Map<string, number>()
  const portions = totalPortions(menu.portion, servings)
  for (const day of menu.days) {
    for (const slot of SLOTS) {
      for (const { id, qty } of recipes.find((recipe) => recipe.id === day[slot])?.ingredients ?? []) {
        totals.set(id, (totals.get(id) ?? 0) + qty * portions)
      }
    }
  }
  const items = [...totals]
    .map(([id, qty]): ShoppingItem & { aisle: string } => {
      const { name, unit, aisle } = ingredients[id]
      const needed = roundForShopping(qty, unit)
      return { id, name, unit, aisle, needed, missing: Math.max(0, needed - (bought[id] ?? 0)) }
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'fr'))
  const toBuy = items.filter((item) => !stock.includes(item.id))
  return {
    aisles: AISLES.map((name) => ({ name, items: toBuy.filter((item) => item.aisle === name) })).filter((aisle) => aisle.items.length > 0),
    inStock: items.filter((item) => stock.includes(item.id)),
  }
}
