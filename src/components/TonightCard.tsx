import { useLiveQuery } from 'dexie-react-hooks'
import { RECIPE_BY_ID } from '../data/meals'
import { db } from '../db/db'
import { loadMenus } from '../db/menu'
import type { Dinner } from '../engines/menu'
import { toIsoDate } from '../engines/dates'
import { Card } from './Screen'

/** Le dîner prévu ce soir ; rien sans menu, ni le week-end. */
export function TonightCard({ onOpen }: { onOpen: (dinner: Dinner) => void }) {
  const today = toIsoDate(new Date())
  const dinner = useLiveQuery(async () => (await loadMenus(db, today))[0]?.dinners.find((item) => item.date === today), [today])
  const recipe = dinner && RECIPE_BY_ID.get(dinner.recipeId)
  if (!dinner || !recipe) return null
  return (
    <Card title="Ce soir au menu" icon="repas">
      <p><strong className="dish">{recipe.name}</strong>{recipe.minutes} min de préparation</p>
      <button type="button" className="secondary" onClick={() => onOpen(dinner)}>Voir la recette</button>
    </Card>
  )
}
