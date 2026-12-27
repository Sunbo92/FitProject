import { useLayoutEffect, useState, type ReactNode } from 'react'
import { MEAL_DATA, RECIPE_BY_ID } from '../data/meals'
import { db, type WeeklyMenu } from '../db/db'
import { regenerateMenu, replaceDinner } from '../db/menu'
import { formatDate, toIsoDate } from '../engines/dates'
import { alternatives, DINNER_SHARE, dinnerNutrition, isOnTarget, type Dinner, type Target } from '../engines/menu'
import { isAllowed } from '../engines/nutrition'
import { RecipeSheet } from './RecipeSheet'
import { Card, Screen } from './Screen'

interface Props { menu: WeeklyMenu; target: Target; servings: number; excluded: string[] }

function Replacement({ menu, target, excluded, dinner, onClose }: Omit<Props, 'servings'> & { dinner: Dinner; onClose: () => void }) {
  const options = alternatives(menu, dinner.date, target, excluded, MEAL_DATA)
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [])
  return (
    <>
      <button type="button" className="back" onClick={onClose}>‹ Menu</button>
      <Screen title="Changer de dîner">
        <p>À la place de «{'\u00a0'}{RECIPE_BY_ID.get(dinner.recipeId)?.name}{'\u00a0'}». Les meilleurs choix sont en haut.</p>
        {options.length === 0 && <p>Aucune autre recette avec tes aliments exclus.</p>}
        {options.map(({ recipe, portion, onTarget, extra }) => {
          const { calories, protein } = dinnerNutrition(recipe, portion, MEAL_DATA)
          return (
            <button
              key={recipe.id}
              type="button"
              className="row"
              onClick={() => void replaceDinner(db, menu.id, dinner.date, recipe.id, portion).then(onClose)}
            >
              {recipe.name}
              <small>
                {recipe.minutes} min · {calories} kcal · {protein} g prot.
              </small>
              <small>
                {extra === 0 ? 'Rien de plus à acheter' : `${extra} ${extra > 1 ? 'ingrédients' : 'ingrédient'} en plus à acheter`}
              </small>
              {!onTarget && <small className="warning">Hors de ta cible pour un dîner</small>}
            </button>
          )
        })}
      </Screen>
    </>
  )
}

/** Dîners d'une semaine. `header` et `footer` s'effacent quand une fiche est ouverte. */
export function MenuView({ menu, target, servings, excluded, header, footer }: Props & { header: ReactNode; footer: ReactNode }) {
  const today = toIsoDate(new Date())
  const [opened, setOpened] = useState<Dinner | null>(null)
  const [changing, setChanging] = useState<Dinner | null>(null)
  const [confirming, setConfirming] = useState(false)

  if (opened) {
    return (
      <RecipeSheet
        recipe={RECIPE_BY_ID.get(opened.recipeId)!}
        servings={servings}
        portion={opened.portion}
        backLabel="Menu"
        onBack={() => setOpened(null)}
      />
    )
  }
  if (changing) {
    return <Replacement menu={menu} target={target} excluded={excluded} dinner={changing} onClose={() => setChanging(null)} />
  }

  const outdated = menu.dinners.some(({ date, recipeId, portion }) => {
    const recipe = RECIPE_BY_ID.get(recipeId)!
    return date >= today &&
      (!isAllowed(recipe, MEAL_DATA.ingredients, excluded) || !isOnTarget(dinnerNutrition(recipe, portion, MEAL_DATA), target))
  })
  const redo = () => {
    setConfirming(false)
    void regenerateMenu(db, menu.id, today, { target, excluded, seed: Date.now() })
  }

  return (
    <>
      {header}
      {menu.dinners.map((dinner) => {
        const { date, recipeId, portion } = dinner
        const recipe = RECIPE_BY_ID.get(recipeId)!
        const { calories, protein } = dinnerNutrition(recipe, portion, MEAL_DATA)
        return (
          <div key={date} className={date === today ? 'meal tonight' : date < today ? 'meal past' : 'meal'}>
            <button type="button" className="row" onClick={() => setOpened(dinner)}>
              <small className="dose date">{date === today ? 'Ce soir' : formatDate(date)}</small>
              {recipe.name}
              <small>{recipe.minutes} min · {calories} kcal · {protein} g prot.</small>
            </button>
            {date >= today && (
              <button type="button" className="change" aria-label={`Changer : ${formatDate(date)}`} onClick={() => setChanging(dinner)}>
                Changer
              </button>
            )}
          </div>
        )
      })}
      <p className="hint">
        Chaque dîner vise environ {target.calories} kcal et {target.protein} g de protéines, soit {Math.round(DINNER_SHARE * 100)} % de
        tes besoins du jour. Tes autres repas ne sont pas comptés ici.
      </p>
      {outdated && !confirming && (
        <p className="warning">Un dîner ne colle plus à ta cible ou à tes aliments exclus. Tu peux le changer ou refaire le menu.</p>
      )}
      {confirming ? (
        <Card title="Refaire ce menu ?">
          <p>Les dîners à partir d’aujourd’hui seront remplacés, y compris ceux que tu as choisis. Tes achats cochés restent.</p>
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
