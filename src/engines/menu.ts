import { addDays, weekday } from './dates'
import { isAllowed, recipeNutrition, type Ingredient, type Recipe } from './nutrition'
import { NO_TASTE, type Taste } from './taste'

// Menus du soir, du lundi au vendredi, et liste de courses. Fonctions pures : même graine, même menu.

export interface Dinner {
  date: string
  recipeId: string
  /** Part de l'utilisateur, en portions ; les autres convives mangent une portion standard. */
  portion: number
}
export interface Menu { dinners: Dinner[] }
export interface Target { calories: number; protein: number }
export interface MenuData { recipes: Recipe[]; ingredients: Record<string, Ingredient> }

export const DINNERS_PER_WEEK = 5
/** Part du dîner dans les besoins de la journée. */
export const DINNER_SHARE = 0.35
export const TOLERANCE = 0.1
/** Écart entre un dîner de soir de séance et un autre, en part de la cible moyenne. */
export const TRAINING_SPREAD = 0.15
/** Besoins journaliers retenus au minimum : en dessous, il faut un avis médical. */
export const MIN_CALORIES = 1200
/** Dîners par semaine à ne pas dépasser, tant que les cibles et les exclusions le permettent. */
export const WEEKLY_LIMITS: { ingredients: string[]; meals: number }[] = [
  { ingredients: ['thon'], meals: 1 },
  { ingredients: ['jambon'], meals: 1 },
  { ingredients: ['boeuf', 'porc'], meals: 2 },
]
const PORTION_STEP = 0.25
const MIN_PORTION = 0.75
const ITERATIONS = 3000
const ASIDE_COST = 200
/** Une recette déjà cuisinée passe devant, un peu plus dès la deuxième fois. */
const MADE_BONUS = 4
const MADE_COUNTED = 2
/** Recettes déjà cuisinées favorisées par semaine : le reste du menu continue de varier. */
const FAVORITES_PER_WEEK = 3

export interface MenuRequest extends MenuData {
  /** Soirs à prévoir, y compris ceux de `locked`. */
  dates: string[]
  /** Cible moyenne d'un dîner. */
  target: Target
  /** Jours de séance : ces soirs-là visent un peu plus, les autres un peu moins. */
  sessions?: string[]
  taste?: Taste
  excluded: string[]
  seed: number
  /** Dîners à garder tels quels (déjà passés). */
  locked?: Dinner[]
  /** Recettes du menu précédent, évitées si possible. */
  recent?: string[]
}

export const mondayOf = (date: string): string => addDays(date, -weekday(date))

/** Soirs du lundi au vendredi de cette semaine-là, à partir d'aujourd'hui. */
export function dinnerDates(monday: string, today: string): string[] {
  return Array.from({ length: DINNERS_PER_WEEK }, (_, index) => addDays(monday, index)).filter((date) => date >= today)
}

/** Ce que vise un dîner, d'après les besoins de la journée. */
export const dinnerTarget = (daily: Target): Target => ({
  calories: Math.round(Math.max(MIN_CALORIES, daily.calories) * DINNER_SHARE),
  protein: Math.round(daily.protein * DINNER_SHARE),
})

const scaled = ({ calories, protein }: Target, factor: number): Target => ({
  calories: Math.round(calories * factor),
  protein: Math.round(protein * factor),
})

/** Cible d'un soir : plus haute les jours de séance, sans changer le total du lundi au vendredi. */
export function dinnerTargetOn(date: string, target: Target, sessions: string[]): Target {
  const training = dinnerDates(mondayOf(date), '').filter((day) => sessions.includes(day)).length / DINNERS_PER_WEEK
  return scaled(target, 1 + TRAINING_SPREAD * (sessions.includes(date) ? 1 - training : -training))
}

export function dinnerCandidates({ recipes, ingredients }: MenuData, excluded: string[]): Recipe[] {
  return recipes.filter((recipe) => recipe.meals.includes('diner') && isAllowed(recipe, ingredients, excluded))
}

/** Part, au quart de portion, qui approche le mieux les calories du dîner. */
export function portionFor(recipe: Recipe, target: Target, { ingredients }: MenuData): number {
  const quarters = Math.round(target.calories / recipeNutrition(recipe, ingredients).kcal / PORTION_STEP)
  return Math.max(MIN_PORTION, quarters * PORTION_STEP)
}

export function dinnerNutrition(recipe: Recipe, portion: number, { ingredients }: MenuData): Target {
  const { kcal, protein } = recipeNutrition(recipe, ingredients)
  return { calories: Math.round(kcal * portion), protein: Math.round(protein * portion) }
}

/** Calories à 10 % près et protéines à 10 % près au minimum ; un surplus de protéines est accepté. */
export function isOnTarget(dinner: Target, target: Target): boolean {
  return (
    Math.abs(dinner.calories - target.calories) <= target.calories * TOLERANCE &&
    dinner.protein >= target.protein * (1 - TOLERANCE)
  )
}

/** Écarts possibles autour de la cible moyenne, selon les jours de séance de la semaine. */
const MAX_SHIFT = (TRAINING_SPREAD * (DINNERS_PER_WEEK - 1)) / DINNERS_PER_WEEK

/**
 * Le dîner prévu respecte encore la cible moyenne et les aliments exclus. Une séance reportée
 * change la cible du soir, pas la valeur du menu : ce n'est pas une raison d'alerter.
 */
export function stillFits({ recipeId, portion }: Dinner, target: Target, excluded: string[], data: MenuData): boolean {
  const recipe = data.recipes.find((item) => item.id === recipeId)
  return recipe !== undefined && isAllowed(recipe, data.ingredients, excluded) && [1, 1 - MAX_SHIFT, 1 + MAX_SHIFT].some((factor) => isOnTarget(dinnerNutrition(recipe, portion, data), scaled(target, factor)))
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

/** Écart à la cible : lourd hors tolérance, léger à l'intérieur. */
function targetCost(dinner: Target, target: Target): number {
  const gap = Math.abs(dinner.calories / target.calories - 1)
  const lack = Math.max(0, 1 - dinner.protein / target.protein)
  return (isOnTarget(dinner, target) ? 0 : 100) + (gap + lack) * 20
}

/**
 * Choisit les dîners par recuit simulé : la cible d'abord, puis pas de plat répété, peu de
 * produits frais différents à acheter, peu de plats du menu précédent et les recettes déjà adoptées.
 */
export function generateMenu(request: MenuRequest): Menu {
  const { recipes, ingredients, dates, target, excluded, seed, sessions = [], taste = NO_TASTE, locked = [], recent = [] } = request
  const pool = dinnerCandidates(request, excluded)
  if (pool.length === 0) throw new Error('Aucune recette de dîner possible')
  const byId = new Map(recipes.map((recipe) => [recipe.id, recipe]))
  const kept = locked.flatMap((dinner) => byId.get(dinner.recipeId) ?? [])
  const free = dates.filter((date) => !locked.some((dinner) => dinner.date === date))
  const targets = free.map((date) => dinnerTargetOn(date, target, sessions))
  const own = targets.map((goal) => new Map(pool.map((recipe) => {
    const dinner = dinnerNutrition(recipe, portionFor(recipe, goal, request), request)
    const cost = targetCost(dinner, goal) + (recent.includes(recipe.id) ? 10 : 0) + (taste.aside.includes(recipe.id) ? ASIDE_COST : 0)
    return [recipe, { cost, calories: dinner.calories }] as const
  })))
  // Un plat du menu précédent n'est pas favorisé, sinon les mêmes dîners reviendraient chaque semaine.
  const bonus = new Map(pool.map((recipe) => [
    recipe,
    recent.includes(recipe.id) ? 0 : Math.min(MADE_COUNTED, taste.made[recipe.id] ?? 0) * MADE_BONUS,
  ]))
  const wanted = targets.reduce((sum, { calories }) => sum + calories, 0)
  const highest = Math.max(...targets.map(({ calories }) => calories))
  const isTraining = targets.map(({ calories }) => calories === highest)
  const mixed = isTraining.includes(false)

  const costOf = (chosen: Recipe[]): number => {
    const all = [...kept, ...chosen]
    let cost = (all.length - new Set(all).size) * 300
    for (const { ingredients: names, meals } of WEEKLY_LIMITS) {
      const count = all.filter((recipe) => recipe.ingredients.some((item) => names.includes(item.id))).length
      cost += Math.max(0, count - meals) * 60
    }
    const fresh = new Set(all.flatMap((recipe) => recipe.ingredients.map((item) => item.id))
      .filter((id) => !['Épicerie', 'Surgelés'].includes(ingredients[id].aisle)))
    cost += fresh.size * 2
    const calories = chosen.map((recipe, index) => own[index].get(recipe)!.calories)
    if (mixed) {
      // Les soirs de séance passent vraiment devant les autres, et la semaine garde son total.
      const heaviest = Math.max(...calories.filter((_, index) => !isTraining[index]))
      cost += calories.filter((value, index) => isTraining[index] && value <= heaviest).length * 15
      cost += Math.abs(calories.reduce((sum, value) => sum + value, 0) / wanted - 1) * 100
    }
    const favorites = chosen.map((recipe) => bonus.get(recipe)!).sort((a, b) => b - a).slice(0, FAVORITES_PER_WEEK)
    cost -= favorites.reduce((sum, value) => sum + value, 0)
    return chosen.reduce((sum, recipe, index) => sum + own[index].get(recipe)!.cost, cost)
  }

  const random = randomFrom(seed)
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(random() * list.length)]
  let current = free.map(() => pick(pool))
  let cost = costOf(current)
  let best = { chosen: current, cost }
  for (let step = 0; step < ITERATIONS && free.length > 0; step++) {
    const temperature = 30 * Math.pow(0.01, step / ITERATIONS)
    const next = [...current]
    next[Math.floor(random() * next.length)] = pick(pool)
    const nextCost = costOf(next)
    if (nextCost <= cost || random() < Math.exp((cost - nextCost) / temperature)) {
      current = next
      cost = nextCost
      if (cost < best.cost) best = { chosen: current, cost }
    }
  }
  const dinners = free.map((date, index): Dinner => {
    const recipe = best.chosen[index]
    return { date, recipeId: recipe.id, portion: portionFor(recipe, targets[index], request) }
  })
  return { dinners: [...locked, ...dinners].sort((a, b) => a.date.localeCompare(b.date)) }
}

export interface Alternative {
  recipe: Recipe
  portion: number
  onTarget: boolean
  /** Ingrédients absents des autres dîners de la semaine. */
  extra: number
  /** Nombre de fois où elle a été mangée. */
  made: number
  /** Déjà changée plusieurs fois : montrée à la fin, jamais mise en avant. */
  aside: boolean
}

/** Recettes proposées à la place d'un dîner, les meilleures d'abord. `target` : la cible de ce soir-là. */
export function alternatives(menu: Menu, date: string, target: Target, excluded: string[], data: MenuData, taste = NO_TASTE): Alternative[] {
  const planned = menu.dinners.map((dinner) => dinner.recipeId)
  const others = menu.dinners.filter((dinner) => dinner.date !== date).map((dinner) => dinner.recipeId)
  const used = new Set(data.recipes.filter((recipe) => others.includes(recipe.id)).flatMap((recipe) => recipe.ingredients.map((item) => item.id)))
  return dinnerCandidates(data, excluded)
    .filter((recipe) => !planned.includes(recipe.id))
    .map((recipe) => {
      const portion = portionFor(recipe, target, data)
      return {
        recipe,
        portion,
        onTarget: isOnTarget(dinnerNutrition(recipe, portion, data), target),
        extra: recipe.ingredients.filter((item) => !used.has(item.id)).length,
        made: taste.made[recipe.id] ?? 0,
        aside: taste.aside.includes(recipe.id),
      }
    })
    .sort((a, b) =>
      Number(a.aside) - Number(b.aside) || Number(b.onTarget) - Number(a.onTarget) ||
      Math.min(MADE_COUNTED, b.made) - Math.min(MADE_COUNTED, a.made) || a.extra - b.extra)
}

/** Portions à cuisiner : la part de l'utilisateur et une portion standard par autre convive. */
export const totalPortions = (portion: number, servings: number): number => portion + Math.max(1, servings) - 1

/** Ordre du parcours en magasin, surgelés à la fin. */
export const AISLES = ['Fruits et légumes', 'Boulangerie', 'Boucherie', 'Poissonnerie', 'Crèmerie', 'Épicerie', 'Surgelés'] as const

export interface ShoppingItem {
  id: string
  name: string
  unit: string
  /** Quantité pour le menu, arrondie pour l'achat. */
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
 * Additionne les ingrédients des dîners. `bought` garde la quantité déjà achetée : si le menu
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
  for (const { recipeId, portion } of menu.dinners) {
    for (const { id, qty } of recipes.find((recipe) => recipe.id === recipeId)?.ingredients ?? []) {
      totals.set(id, (totals.get(id) ?? 0) + qty * totalPortions(portion, servings))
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
