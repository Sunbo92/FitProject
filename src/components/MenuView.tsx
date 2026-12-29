import { useLiveQuery } from 'dexie-react-hooks'
import { useLayoutEffect, useState, type ReactNode } from 'react'
import { MEAL_DATA, RECIPE_BY_ID } from '../data/meals'
import { db, type WeeklyMenu } from '../db/db'
import { loadTaste, proposeAgain, regenerateMenu, replaceDinner } from '../db/menu'
import { formatDate, toIsoDate } from '../engines/dates'
import { alternatives, DINNER_SHARE, dinnerNutrition, dinnerTargetOn, stillFits, type Dinner, type Target } from '../engines/menu'
import { RecipeSheet } from './RecipeSheet'
import { Card, Screen } from './Screen'

interface Props { menu: WeeklyMenu; target: Target; servings: number; excluded: string[]; sessions: string[] }

export function Replacement({ menu, target, excluded, sessions, dinner, backLabel = 'Menu', onClose }: Omit<Props, 'servings'> & { dinner: Dinner; backLabel?: string; onClose: () => void }) {
  const taste = useLiveQuery(() => loadTaste(db))
  const options = taste && alternatives(menu, dinner.date, dinnerTargetOn(dinner.date, target, sessions), excluded, MEAL_DATA, taste)
  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [])
  return (
    <>
      <button type="button" className="back" onClick={onClose}>‹ {backLabel}</button>
      <Screen title="Changer de dîner">
        <p>À la place de «{'\u00a0'}{RECIPE_BY_ID.get(dinner.recipeId)?.name}{'\u00a0'}». Les meilleurs choix sont en haut.</p>
        {options?.length === 0 && <p>Aucune autre recette avec tes aliments exclus.</p>}
        {options?.map(({ recipe, portion, onTarget, extra, made, aside }) => {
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
              {made > 0 && <small>Déjà cuisinée {made} fois</small>}
              {aside && <small className="warning">Écartée : tu l’as changée plusieurs fois</small>}
              {!onTarget && <small className="warning">Hors de ta cible pour un dîner</small>}
            </button>
          )
        })}
      </Screen>
    </>
  )
}

/** Dîners d'une semaine. `header` et `footer` s'effacent quand une fiche est ouverte. */
export function MenuView({ menu, target, servings, excluded, sessions, header, footer }: Props & { header: ReactNode; footer: ReactNode }) {
  const today = toIsoDate(new Date())
  const [opened, setOpened] = useState<Dinner | null>(null)
  const [changing, setChanging] = useState<Dinner | null>(null)
  const [confirming, setConfirming] = useState(false)
  const taste = useLiveQuery(() => loadTaste(db))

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
    return <Replacement menu={menu} target={target} excluded={excluded} sessions={sessions} dinner={changing} onClose={() => setChanging(null)} />
  }

  const outdated = menu.dinners.some((dinner) => dinner.date >= today && !stillFits(dinner, target, excluded, MEAL_DATA))
  const redo = () => {
    setConfirming(false)
    void regenerateMenu(db, menu.id, today, { target, excluded, sessions, seed: Date.now() })
  }

  const about = (date: string) => Math.round(dinnerTargetOn(date, target, sessions).calories / 10) * 10
  const training = menu.dinners.find(({ date }) => sessions.includes(date))
  const resting = menu.dinners.find(({ date }) => !sessions.includes(date))
  const aside = (taste?.aside ?? []).flatMap((id) => RECIPE_BY_ID.get(id) ?? [])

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
              <small>{recipe.minutes} min · {calories} kcal · {protein} g prot.{sessions.includes(date) && ' · jour de séance'}</small>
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
        En moyenne, un dîner vise environ {target.calories} kcal et {target.protein} g de protéines, soit {Math.round(DINNER_SHARE * 100)} % de
        tes besoins du jour.
        {training && resting && ` Les soirs de séance visent environ ${about(training.date)} kcal et les autres ${about(resting.date)} : le total de la semaine ne change pas.`}
        {' '}Tes autres repas ne sont pas comptés ici.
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
      {aside.length > 0 && (
        <Card title="Je ne te propose plus">
          <p>Tu as changé ces recettes au moins deux fois. Elles reviennent si tu les cuisines.</p>
          {aside.map(({ id, name }) => (
            <button key={id} type="button" className="row" onClick={() => void proposeAgain(db, id)}>
              {name}
              <small>Toucher pour la proposer à nouveau</small>
            </button>
          ))}
        </Card>
      )}
    </>
  )
}
