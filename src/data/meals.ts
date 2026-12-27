import type { MenuData } from '../engines/menu'
import ingredients from './ingredients.json'
import recipes from './recipes.json'

export const MEAL_DATA: MenuData = { recipes, ingredients }
export const RECIPE_BY_ID = new Map(MEAL_DATA.recipes.map((recipe) => [recipe.id, recipe]))
