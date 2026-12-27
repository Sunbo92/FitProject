import { useLayoutEffect, useState, type ReactNode } from 'react'
import { MEAL_DATA, RECIPE_BY_ID } from '../data/meals'
import { db, type WeeklyMenu } from '../db/db'
import { regenerateMenu, replaceMeal } from '../db/menu'
import { addDays, formatDate, toIsoDate, weekday, WEEKDAYS } from '../engines/dates'
import { alternatives, dayNutrition, isOnTarget, SLOT_LABELS, SLOTS, type Slot, type Target } from '../engines/menu'
import { isAllowed, recipeNutrition, type Recipe } from '../engines/nutrition'
import { RecipeSheet } from './RecipeSheet'
import { Card, Screen } from './Screen'

interface Props { menu: WeeklyMenu; target: Target; servings: number; excluded: string[] }

function Replacement({ menu, target, excluded, day, slot, onClose }: Omit<Props, 'servings'> & { day: number; slot: Slot; onClose: () => void }) {
  const options = alternatives(menu, day, slot, target, excluded, MEAL_DATA)
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [])
  return (
    <>
      <button type="button" className="back" onClick={onClose}>‹ Menu</button>
      <Screen title="Changer de repas">
        <p>À la place de «{'\u00a0'}{RECIPE_BY_ID.get(menu.days[day][slot])?.name}{'\u00a0'}». Les meilleurs choix sont en haut.</p>
        {options.length === 0 && <p>Aucune autre recette avec tes aliments exclus.</p>}
        {options.map(({ recipe, onTarget, extra }) => {
          const { kcal, protein } = recipeNutrition(recipe, MEAL_DATA.ingredients)
          return (
            <button
              key={recipe.id}
              type="button"
              className="row"
              onClick={() => void replaceMeal(db, menu.id, day, slot, recipe.id).then(onClose)}
            >
              {recipe.name}
              <small>
                {recipe.minutes} min · {Math.round(kcal * menu.portion)} kcal · {Math.round(protein * menu.portion)} g prot.
              </small>
              <small>
                {extra === 0 ? 'Rien de plus à acheter' : `${extra} ${extra > 1 ? 'ingrédients' : 'ingrédient'} en plus à acheter`}
              </small>
              {!onTarget && <small className="warning">Ta journée sort de la cible</small>}
            </button>
          )
        })}
      </Screen>
    </>
  )
}

/** Un menu de 7 jours, un jour à la fois. `header` et `footer` s'effacent quand une fiche est ouverte. */
export function MenuView({ menu, target, servings, excluded, header, footer }: Props & { header: ReactNode; footer: ReactNode }) {
  const today = toIsoDate(new Date())
  const dates = menu.days.map((_, index) => addDays(menu.weekStart, index))
  const [day, setDay] = useState(Math.max(0, dates.indexOf(today)))
  const [recipe, setRecipe] = useState<Recipe | null>(null)
  const [changing, setChanging] = useState<Slot | null>(null)
  const [confirming, setConfirming] = useState(false)

  if (recipe) {
    return <RecipeSheet recipe={recipe} servings={servings} portion={menu.portion} backLabel="Menu" onBack={() => setRecipe(null)} />
  }
  if (changing) {
    return <Replacement menu={menu} target={target} excluded={excluded} day={day} slot={changing} onClose={() => setChanging(null)} />
  }

  const total = dayNutrition(menu.days[day], menu.portion, MEAL_DATA)
  const outdated = menu.days.some((item, index) =>
    dates[index] >= today &&
    (SLOTS.some((slot) => !isAllowed(RECIPE_BY_ID.get(item[slot])!, MEAL_DATA.ingredients, excluded)) ||
      !isOnTarget(dayNutrition(item, menu.portion, MEAL_DATA), target)))
  const redo = () => {
    setConfirming(false)
    void regenerateMenu(db, menu.id, today, { target, excluded, seed: Date.now() })
  }

  return (
    <>
      {header}
      <div className="days" role="group" aria-label="Jour du menu">
        {dates.map((date, index) => (
          <button key={date} type="button" aria-label={formatDate(date)} aria-pressed={index === day} onClick={() => setDay(index)}>
            <small>{WEEKDAYS[weekday(date)].slice(0, 3)}</small>
            {Number(date.slice(8))}
          </button>
        ))}
      </div>
      <h2 className="sentence">{dates[day] === today ? "Aujourd'hui" : formatDate(dates[day])}</h2>
      <p>
        {total.calories} kcal sur {target.calories} et {total.protein} g de protéines sur {target.protein}
      </p>
      {SLOTS.map((slot) => {
        const item = RECIPE_BY_ID.get(menu.days[day][slot])!
        const { kcal } = recipeNutrition(item, MEAL_DATA.ingredients)
        return (
          <div key={slot} className="meal">
            <button type="button" className="row" onClick={() => setRecipe(item)}>
              <small className="dose">{SLOT_LABELS[slot]}</small>
              {item.name}
              <small>{item.minutes} min · {Math.round(kcal * menu.portion)} kcal</small>
            </button>
            <button type="button" className="change" aria-label={`Changer : ${SLOT_LABELS[slot]}`} onClick={() => setChanging(slot)}>
              Changer
            </button>
          </div>
        )
      })}
      {outdated && !confirming && (
        <p className="warning">Ce menu ne colle plus tout à fait à ta cible ou à tes aliments exclus. Tu peux le refaire.</p>
      )}
      {confirming ? (
        <Card title="Refaire ce menu ?">
          <p>Les repas à partir d’aujourd’hui seront remplacés, y compris ceux que tu as choisis. Tes achats cochés restent.</p>
          <div className="actions">
            <button type="button" className="secondary" onClick={() => setConfirming(false)}>Annuler</button>
            <button type="button" className="primary" onClick={redo}>Refaire</button>
          </div>
        </Card>
      ) : (
        <button type="button" className="secondary" onClick={() => setConfirming(true)}>Refaire le menu</button>
      )}
      {footer}
    </>
  )
}
