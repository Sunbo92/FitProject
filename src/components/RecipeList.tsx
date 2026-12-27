import { useState } from 'react'
import { MEAL_DATA } from '../data/meals'
import { isAllowed, recipeNutrition, type Recipe } from '../engines/nutrition'
import { Choices } from './form'

const FILTERS = [
  ['petit-dejeuner', 'Petit-déj'],
  ['dejeuner', 'Plats'],
  ['collation', 'Collations'],
] as const

export function RecipeList({ excluded, initial = 'dejeuner', onOpen }: { excluded: string[]; initial?: string; onOpen: (recipe: Recipe) => void }) {
  const [filter, setFilter] = useState(initial)
  const { recipes, ingredients } = MEAL_DATA
  const shown = recipes.filter((recipe) => recipe.meals.includes(filter) && isAllowed(recipe, ingredients, excluded))
  return (
    <>
      <Choices label="Type de repas" options={FILTERS} selected={[filter]} onToggle={setFilter} />
      {shown.length === 0 && <p>Aucune recette avec tes aliments exclus.</p>}
      {shown.map((recipe) => {
        const { kcal, protein } = recipeNutrition(recipe, ingredients)
        return (
          <button key={recipe.id} type="button" className="row" onClick={() => onOpen(recipe)}>
            {recipe.name}
            <small>{recipe.minutes} min · {kcal} kcal · {protein} g prot.</small>
          </button>
        )
      })}
    </>
  )
}
