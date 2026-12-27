import { useEffect, useState } from 'react'
import ingredients from '../data/ingredients.json'
import { formatQuantity, recipeNutrition, type Ingredient, type Recipe } from '../engines/nutrition'
import { Card, Screen } from './Screen'

const table: Record<string, Ingredient> = ingredients

export function RecipeSheet({ recipe, servings, onBack }: { recipe: Recipe; servings: number; onBack: () => void }) {
  const [people, setPeople] = useState(servings)
  const { kcal, protein } = recipeNutrition(recipe, table)
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  return (
    <>
      <button type="button" className="back" onClick={onBack}>‹ Recettes</button>
      <Screen title={recipe.name}>
        <p className="meta">
          {recipe.minutes} min · {kcal} kcal et {protein} g de protéines par personne
        </p>
        <Card title="Ingrédients">
          <div className="stepper">
            <button type="button" aria-label="Une personne de moins" disabled={people <= 1} onClick={() => setPeople(people - 1)}>−</button>
            <span>Pour {people} {people > 1 ? 'personnes' : 'personne'}</span>
            <button type="button" aria-label="Une personne de plus" disabled={people >= 8} onClick={() => setPeople(people + 1)}>+</button>
          </div>
          <ul className="ingredients">
            {recipe.ingredients.map(({ id, qty }) => (
              <li key={id}>
                <span>{table[id].name}</span>
                <strong>{formatQuantity(qty * people, table[id].unit)}</strong>
              </li>
            ))}
          </ul>
        </Card>
        <Card title="Préparation">
          <ol>
            {recipe.steps.map((step) => <li key={step}>{step}</li>)}
          </ol>
        </Card>
      </Screen>
    </>
  )
}
