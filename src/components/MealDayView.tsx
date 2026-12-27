import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { MEAL_DATA, RECIPE_BY_ID } from '../data/meals'
import plates from '../data/plates.json'
import { db } from '../db/db'
import { loadMenusFrom, updateMealDay } from '../db/menu'
import { formatDate, toIsoDate, weekday, WEEKDAYS } from '../engines/dates'
import { dayStrip, examplePlates, HABIT_IDS, OTHER_MEALS, restOfDay, type OtherMeal } from '../engines/mealDay'
import { dinnerNutrition, DINNERS_PER_WEEK, mondayOf, stillFits, totalPortions, type Target } from '../engines/menu'
import type { Needs } from '../engines/nutrition'
import type { Profile } from '../engines/profile'
import { toggle } from './form'
import { GoalsCard } from './GoalsCard'
import { Replacement } from './MenuView'
import { RecipeSheet } from './RecipeSheet'
import { Card, Screen } from './Screen'

interface Props {
  profile: Profile
  needs: Needs
  /** Cible d'un dîner. */
  target: Target
  /** Crée les dîners de la semaine qui commence ce lundi. */
  onCreate: (monday: string) => void
  onOpen: (view: 'menu' | 'courses' | 'recettes') => void
}

const BACK = 'Ma journée'

/** Une journée : objectifs, dîner prévu et repères pour le reste. */
export function MealDayView({ profile, needs, target, onCreate, onOpen }: Props) {
  const today = toIsoDate(new Date())
  const days = dayStrip(today)
  // Le choix ne vaut que pour la journée où il est fait : le lendemain, l'écran revient à aujourd'hui.
  const [chosen, setChosen] = useState({ date: today, on: today })
  const [sheet, setSheet] = useState<'recipe' | 'change' | null>(null)
  const data = useLiveQuery(async () => ({
    menus: await loadMenusFrom(db, days[0]),
    logs: await db.mealDays.where('id').between(days[0], today, true, true).toArray(),
  }), [today])

  if (!data) return <Screen title="Repas">{null}</Screen>
  const date = chosen.on === today ? chosen.date : today
  const { servings, excluded } = profile.food
  const menu = data.menus.find((item) => item.dinners.some((dinner) => dinner.date === date))
  const dinner = menu?.dinners.find((item) => item.date === date)
  const recipe = dinner && RECIPE_BY_ID.get(dinner.recipeId)
  const log = data.logs.find((item) => item.id === date) ?? { habits: [], dinnerDone: false }
  const name = date === today ? "Aujourd'hui" : formatDate(date)
  const evening = date === today ? 'Ce soir' : `Dîner de ${WEEKDAYS[weekday(date)].toLowerCase()}`

  if (sheet === 'recipe' && dinner && recipe) {
    return <RecipeSheet recipe={recipe} servings={servings} portion={dinner.portion} backLabel={BACK} onBack={() => setSheet(null)} />
  }
  if (sheet === 'change' && menu && dinner) {
    return <Replacement menu={menu} target={target} excluded={excluded} dinner={dinner} backLabel={BACK} onClose={() => setSheet(null)} />
  }

  const isWeekend = weekday(date) >= DINNERS_PER_WEEK
  const eaten = dinner && recipe ? dinnerNutrition(recipe, dinner.portion, MEAL_DATA) : target
  const rest = restOfDay(needs, eaten)
  const setDone = (dinnerDone: boolean) => void updateMealDay(db, date, (day) => ({ ...day, dinnerDone }))
  const share = dinner && Math.round((dinner.portion / totalPortions(dinner.portion, servings)) * 100)

  return (
    <Screen title="Repas">
      <div className="days" role="group" aria-label="Jour">
        {days.map((day) => {
          const full = data.logs.some((item) => item.id === day && item.habits.length === HABIT_IDS.length)
          return (
            <button
              key={day}
              type="button"
              className={full ? 'full' : undefined}
              aria-label={full ? `${formatDate(day)}, objectifs atteints` : formatDate(day)}
              aria-current={day === today ? 'date' : undefined}
              aria-pressed={day === date}
              onClick={() => setChosen({ date: day, on: today })}
            >
              <small>{WEEKDAYS[weekday(day)].slice(0, 3)}</small>
              {Number(day.slice(8))}
            </button>
          )
        })}
      </div>

      <GoalsCard
        title={name[0].toUpperCase() + name.slice(1)}
        needs={needs}
        goal={profile.goal}
        habits={log.habits}
        onToggle={date > today ? undefined : (habit) => void updateMealDay(db, date, (day) => ({ ...day, habits: toggle(day.habits, habit) }))}
      >
        {isWeekend && !dinner && <p>Le week-end est libre. Pour le dîner, vise environ {target.calories} kcal.</p>}
      </GoalsCard>

      {dinner && recipe && (
        <Card title={log.dinnerDone ? `${evening} : fait ✓` : evening} icon="repas" className={log.dinnerDone ? 'rested' : 'mission'}>
          <p className="mission-name">{recipe.name}</p>
          <p className="facts">
            <span>{recipe.minutes} min</span>
            <span>{eaten.calories} kcal</span>
            <span>{eaten.protein} g prot.</span>
          </p>
          <p>
            Recette pour {servings}.{servings > 1 && ` Ta part : ${share} % du plat.`}
          </p>
          {date >= today && !log.dinnerDone && !stillFits(dinner, target, excluded, MEAL_DATA) && (
            <p className="warning">Ce dîner ne colle plus à ta cible ou à tes aliments exclus. Tu peux le changer.</p>
          )}
          {date <= today && !log.dinnerDone && (
            <button type="button" className="primary spaced" onClick={() => setDone(true)}>C’est fait</button>
          )}
          <div className={date >= today && !log.dinnerDone ? 'split even' : undefined}>
            <button type="button" className="secondary" onClick={() => setSheet('recipe')}>Voir la recette</button>
            {date >= today && !log.dinnerDone && (
              <button type="button" className="secondary" onClick={() => setSheet('change')}>Changer</button>
            )}
          </div>
          {log.dinnerDone && <button type="button" className="link" onClick={() => setDone(false)}>Finalement non</button>}
        </Card>
      )}
      {!dinner && !isWeekend && date >= today && (
        <Card title={evening} icon="repas" className="mission">
          <p>Je choisis tes dîners du lundi au vendredi, pour {servings}, puis la liste de courses.</p>
          <button type="button" className="primary" onClick={() => onCreate(mondayOf(date))}>Créer mon menu</button>
        </Card>
      )}

      {!isWeekend && (
        <Card title="Le reste de la journée">
          <p>Des ordres de grandeur, collation comprise. Compose comme tu veux.</p>
          {(Object.keys(OTHER_MEALS) as OtherMeal[]).map((meal) => (
            <div key={meal} className="guide">
              <h3>{OTHER_MEALS[meal].label}</h3>
              <p>Vise environ {rest[meal].calories} kcal et {rest[meal].protein} g de protéines. Des idées, à ajuster à ta faim&nbsp;:</p>
              <ul>
                {examplePlates(plates[meal], excluded, date).map((text) => <li key={text}>{text}</li>)}
              </ul>
            </div>
          ))}
        </Card>
      )}

      <div className="split even">
        <button type="button" className="secondary" onClick={() => onOpen('menu')}>Ma semaine</button>
        <button type="button" className="secondary" onClick={() => onOpen('courses')}>Mes courses</button>
      </div>
      <button type="button" className="link" onClick={() => onOpen('recettes')}>Toutes les recettes</button>
    </Screen>
  )
}
