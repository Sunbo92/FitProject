// Goûts tirés de l'historique : recettes changées et recettes cuisinées. Rien n'est stocké à part les changements.

/** Un soir et la recette concernée. */
export interface RecipeOn { date: string; recipeId: string }

export interface Taste {
  /** Recettes changées plusieurs fois et pas recuisinées depuis : plus proposées. */
  aside: string[]
  /** Nombre de fois où chaque recette a été mangée. */
  made: Record<string, number>
}
export const NO_TASTE: Taste = { aside: [], made: {} }

/** Soirs où une recette a été changée avant de ne plus la proposer. */
export const SWAPS_BEFORE_ASIDE = 2

export function tasteFrom(swaps: RecipeOn[], eaten: RecipeOn[]): Taste {
  const made: Record<string, number> = {}
  const lastMade: Record<string, string> = {}
  for (const { date, recipeId } of eaten) {
    made[recipeId] = (made[recipeId] ?? 0) + 1
    if (date > (lastMade[recipeId] ?? '')) lastMade[recipeId] = date
  }
  const counts = new Map<string, number>()
  for (const { date, recipeId } of swaps) {
    if (date > (lastMade[recipeId] ?? '')) counts.set(recipeId, (counts.get(recipeId) ?? 0) + 1)
  }
  return { aside: [...counts].filter(([, count]) => count >= SWAPS_BEFORE_ASIDE).map(([id]) => id), made }
}

/**
 * Note qu'une recette a été changée un soir. Une recette compte une fois par soir au plus,
 * et y revenir le même soir efface son changement : hésiter n'est pas rejeter.
 */
export function withSwap(swaps: RecipeOn[], date: string, from: string, to: string): RecipeOn[] {
  if (from === to) return swaps
  return [...swaps.filter((swap) => swap.date !== date || (swap.recipeId !== to && swap.recipeId !== from)), { date, recipeId: from }]
}
