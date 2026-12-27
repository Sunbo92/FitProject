import { useEffect, useState } from 'react'
import ingredients from '../data/ingredients.json'
import { totalPortions } from '../engines/menu'
import { cookingQuantity, formatQuantity, recipeNutrition, type Ingredient, type Recipe } from '../engines/nutrition'
import { Card, Screen } from './Screen'

const table: Record<string, Ingredient> = ingredients

interface Props {
  recipe: Recipe
  servings: number
  /** Taille de la part de l'utilisateur quand la fiche s'ouvre depuis le menu ; les autres mangent une portion. */
  portion?: number
  backLabel?: string
  onBack: () => void
}

export function RecipeSheet({ recipe, servings, portion, backLabel = 'Recettes', onBack }: Props) {
  const [people, setPeople] = useState(servings)
  const { kcal, protein } = recipeNutrition(recipe, table)
  const share = portion ?? 1
  const portions = portion === undefined ? people : totalPortions(portion, servings)
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [])

  return (
    <>
      <button type="button" className="back" onClick={onBack}>‹ {backLabel}</button>
      <Screen title={recipe.name}>
        <p className="meta">
          {recipe.minutes} min · {Math.round(kcal * share)} kcal et {Math.round(protein * share)} g de protéines {portion === undefined ? 'par personne' : 'dans ta part'}
        </p>
        <Card title="Ingrédients">
          {portion === undefined ? (
            <div className="stepper">
              <button type="button" aria-label="Une personne de moins" disabled={people <= 1} onClick={() => setPeople(people - 1)}>−</button>
              <span>Pour {people} {people > 1 ? 'personnes' : 'personne'}</span>
              <button type="button" aria-label="Une personne de plus" disabled={people >= 8} onClick={() => setPeople(people + 1)}>+</button>
            </div>
          ) : (
            <p>
              Pour {servings} {servings > 1 ? 'personnes' : 'personne'}.
              {servings > 1 && ` Ta part : ${Math.round((share / portions) * 100)} % du plat.`}
            </p>
          )}
          <ul className="ingredients">
            {recipe.ingredients.map(({ id, qty }) => (
              <li key={id}>
                <span>{table[id].name}</span>
                <strong>{formatQuantity(cookingQuantity(qty * portions, table[id].unit), table[id].unit)}</strong>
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
