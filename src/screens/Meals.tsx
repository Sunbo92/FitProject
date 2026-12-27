import { useState } from 'react'
import { NeedsCard } from '../components/NeedsCard'
import { RecipeSheet } from '../components/RecipeSheet'
import { Screen } from '../components/Screen'
import { usePlan } from '../components/usePlan'
import ingredients from '../data/ingredients.json'
import recipes from '../data/recipes.json'
import { isAllowed, recipeNutrition, type Ingredient, type Recipe } from '../engines/nutrition'
import type { ScreenProps } from './types'

const table: Record<string, Ingredient> = ingredients
const all: Recipe[] = recipes
const FILTERS = [
  ['petit-dejeuner', 'Petit-déj'],
  ['dejeuner', 'Plats'],
  ['collation', 'Collations'],
] as const

export function Meals({ onQuestionnaire }: ScreenProps) {
  const [filter, setFilter] = useState<string>('dejeuner')
  const [open, setOpen] = useState<Recipe | null>(null)
  const plan = usePlan()

  if (plan === undefined) return <Screen title="Repas">{null}</Screen>
  const food = plan?.profile.food
  if (open) return <RecipeSheet recipe={open} servings={food?.servings ?? 2} onBack={() => setOpen(null)} />

  const shown = all.filter((r) => r.meals.includes(filter) && isAllowed(r, table, food?.excluded ?? []))
  return (
    <Screen title="Repas">
      <NeedsCard profile={plan?.profile ?? null} onQuestionnaire={onQuestionnaire} />
      <h2>Recettes</h2>
      <div className="chips" role="group" aria-label="Type de repas">
        {FILTERS.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>{label}</button>
        ))}
      </div>
      {shown.length === 0 && <p>Aucune recette avec tes aliments exclus.</p>}
      {shown.map((recipe) => {
        const { kcal, protein } = recipeNutrition(recipe, table)
        return (
          <button key={recipe.id} type="button" className="row" onClick={() => setOpen(recipe)}>
            {recipe.name}
            <small>{recipe.minutes} min · {kcal} kcal · {protein} g prot.</small>
          </button>
        )
      })}
    </Screen>
  )
}
