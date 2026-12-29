import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useState } from 'react'
import { readKey } from '../claude/key'
import { MEAL_DATA, RECIPE_BY_ID } from '../data/meals'
import plates from '../data/plates.json'
import { db } from '../db/db'
import { loadMenusFrom, updateMealDay } from '../db/menu'
import { keptPhotos, photoDb, prunePhotos, setPhoto } from '../db/photos'
import { formatDate, toIsoDate, weekday, WEEKDAYS } from '../engines/dates'
import { isOptional, mealsOf, recipeLog, SLOT_IDS, SLOTS, withMeal, type MealLog, type Slot } from '../engines/foodLog'
import { dayStrip, examplePlates, HABIT_IDS, OTHER_MEALS, restOfDay, type OtherMeal } from '../engines/mealDay'
import { dinnerNutrition, DINNERS_PER_WEEK, dinnerTargetOn, mondayOf, stillFits, totalPortions, type Target } from '../engines/menu'
import type { Needs } from '../engines/nutrition'
import type { Profile } from '../engines/profile'
import { toggle } from './form'
import { MealLogger } from './MealLogger'
import { GoalsCard } from './GoalsCard'
import { Replacement } from './MenuView'
import { RecipeSheet } from './RecipeSheet'
import { Card, Screen } from './Screen'

interface Props {
  profile: Profile
  needs: Needs
  /** Cible moyenne d'un dîner. */
  target: Target
  /** Jours de séance. */
  sessions: string[]
  /** Crée les dîners de la semaine qui commence ce lundi. */
  onCreate: (monday: string) => void
  onOpen: (view: 'menu' | 'courses' | 'recettes' | 'bilan') => void
}

const BACK = 'Ma journée'

/** Une journée : objectifs, dîner prévu et repères pour le reste. */
export function MealDayView({ profile, needs, target, sessions, onCreate, onOpen }: Props) {
  const today = toIsoDate(new Date())
  const days = dayStrip(today)
  // Le choix ne vaut que pour la journée où il est fait : le lendemain, l'écran revient à aujourd'hui.
  const [chosen, setChosen] = useState({ date: today, on: today })
  const [sheet, setSheet] = useState<'recipe' | 'change' | Slot | null>(null)
  const date = chosen.on === today ? chosen.date : today
  // Une photo en attente peut ramener à un jour plus ancien que la bande.
  const from = date < days[0] ? date : days[0]
  const data = useLiveQuery(async () => ({
    from,
    menus: await loadMenusFrom(db, from),
    logs: await db.mealDays.where('id').between(from, today, true, true).toArray(),
  }), [from, today])
  const photos = useLiveQuery(() => keptPhotos(photoDb, today), [today]) ?? []
  useEffect(() => {
    void prunePhotos(photoDb, today)
  }, [today])

  if (!data || data.from > date) return <Screen title="Repas">{null}</Screen>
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
    return <Replacement menu={menu} target={target} excluded={excluded} sessions={sessions} dinner={dinner} backLabel={BACK} onClose={() => setSheet(null)} />
  }

  const planned = dinner && recipe && recipeLog(recipe, MEAL_DATA.ingredients, dinner.portion)
  const meals = mealsOf(log, planned)
  const setMeal = (slot: Slot, meal: MealLog | null, options: { planned?: boolean; photo?: string } = {}) => {
    void updateMealDay(db, date, (day) => withMeal(day, slot, meal, options.planned))
    void setPhoto(photoDb, date, slot, options.photo)
  }
  if (sheet && sheet !== 'recipe' && sheet !== 'change') {
    return (
      <MealLogger
        slot={sheet}
        current={meals[sheet]}
        photo={photos.find((photo) => photo.date === date && photo.slot === sheet)?.data}
        planned={sheet === 'diner' ? planned : undefined}
        excluded={excluded}
        backLabel={BACK}
        onSave={(meal, options) => setMeal(sheet, meal, options)}
        onClose={() => setSheet(null)}
      />
    )
  }

  const isWeekend = weekday(date) >= DINNERS_PER_WEEK
  const tonight = isWeekend ? target : dinnerTargetOn(date, target, sessions)
  const eaten = dinner && recipe ? dinnerNutrition(recipe, dinner.portion, MEAL_DATA) : tonight
  // Un dîner de soir de séance s'ajoute à la journée : il ne rogne pas sur le déjeuner.
  const rest = restOfDay({
    calories: needs.calories + tonight.calories - target.calories,
    protein: needs.protein + tonight.protein - target.protein,
  }, eaten)
  const noted = Object.values(meals)
  const sum = (key: 'calories' | 'protein') => noted.reduce((total, meal) => total + meal[key], 0)
  // Un autre dîner que celui du menu a été noté.
  const otherDinner = !log.dinnerDone && meals.diner
  const closed = log.dinnerDone || !!otherDinner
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
        <Card title={closed ? `${evening} : ${otherDinner ? 'autre repas noté' : 'fait'} ✓` : evening} icon="repas" className={closed ? 'rested' : 'mission'}>
          <p className="mission-name">{recipe.name}</p>
          <p className="facts">
            <span>{recipe.minutes} min</span>
            <span>{eaten.calories} kcal</span>
            <span>{eaten.protein} g prot.</span>
          </p>
          <p>
            Recette pour {servings}.{servings > 1 && ` Ta part : ${share} % du plat.`}
          </p>
          {sessions.includes(date) && eaten.calories > target.calories && <p>Jour de séance : dîner un peu plus copieux, pour récupérer.</p>}
          {date >= today && !closed && !stillFits(dinner, target, excluded, MEAL_DATA) && (
            <p className="warning">Ce dîner ne colle plus à ta cible ou à tes aliments exclus. Tu peux le changer.</p>
          )}
          {date <= today && !closed && planned && (
            <button type="button" className="primary spaced" onClick={() => setMeal('diner', planned, { planned: true })}>C’est fait</button>
          )}
          <div className={date >= today && !closed ? 'split even' : undefined}>
            <button type="button" className="secondary" onClick={() => setSheet('recipe')}>Voir la recette</button>
            {date >= today && !closed && (
              <button type="button" className="secondary" onClick={() => setSheet('change')}>Changer</button>
            )}
          </div>
          {log.dinnerDone && <button type="button" className="link" onClick={() => setMeal('diner', null)}>Finalement non</button>}
        </Card>
      )}
      {!dinner && !isWeekend && date >= today && (
        <Card title={evening} icon="repas" className="mission">
          <p>Je choisis tes dîners du lundi au vendredi, pour {servings}, puis la liste de courses.</p>
          <button type="button" className="primary" onClick={() => onCreate(mondayOf(date))}>Créer mon menu</button>
        </Card>
      )}

      {date <= today && (
        <Card title="Ce que j’ai mangé" icon="carte">
          {noted.length > 0 ? (
            <p>Noté ce jour : environ {sum('calories')} kcal et {sum('protein')} g de protéines.</p>
          ) : (
            <p>Touche un repas pour le noter : une photo, une recette ou une estimation rapide.</p>
          )}
          {readKey() && photos.length > 0 && (
            <button
              type="button"
              className="row current"
              onClick={() => {
                setChosen({ date: photos[0].date, on: today })
                setSheet(photos[0].slot)
              }}
            >
              Analyser {photos.length > 1 ? `mes ${photos.length} photos en attente` : 'ma photo en attente'}
              <small>{SLOTS[photos[0].slot]}, {formatDate(photos[0].date)}</small>
            </button>
          )}
          {SLOT_IDS.map((slot) => {
            const meal = meals[slot]
            return (
              <button key={slot} type="button" className={meal ? 'row logged' : 'row'} onClick={() => setSheet(slot)}>
                {SLOTS[slot]}{meal && ' ✓'}
                <small>{meal ? `${meal.label} · ${meal.calories} kcal · ${meal.protein} g prot.` : isOptional(slot) ? 'Facultatif' : 'À noter'}</small>
              </button>
            )
          })}
        </Card>
      )}

      {!isWeekend && (
        <Card title="Le reste de la journée">
          <p>Des ordres de grandeur, collation comprise. Compose comme tu veux.</p>
          {(Object.keys(OTHER_MEALS) as OtherMeal[]).map((meal) => (
            <div key={meal} className="guide">
              <h3>{OTHER_MEALS[meal].label}{isOptional(meal) && ' (facultatif)'}</h3>
              <p>{isOptional(meal) ? 'Si tu en prends un, vise' : 'Vise'} environ {rest[meal].calories} kcal et {rest[meal].protein} g de protéines. Des idées, à ajuster à ta faim&nbsp;:</p>
              <ul>
                {examplePlates(plates[meal], excluded, date).map((text) => <li key={text}>{text}</li>)}
              </ul>
              {meal === 'dejeuner' && (
                <p className="after-list">Sans petit-déjeuner, compte {rest['petit-dejeuner'].calories + rest.dejeuner.calories} kcal et {rest['petit-dejeuner'].protein + rest.dejeuner.protein} g entre le déjeuner et une collation.</p>
              )}
            </div>
          ))}
        </Card>
      )}

      <div className="split even">
        <button type="button" className="secondary" onClick={() => onOpen('menu')}>Ma semaine</button>
        <button type="button" className="secondary" onClick={() => onOpen('courses')}>Mes courses</button>
      </div>
      <button type="button" className="secondary" onClick={() => onOpen('bilan')}>Mon bilan de la semaine</button>
      <button type="button" className="link" onClick={() => onOpen('recettes')}>Toutes les recettes</button>
    </Screen>
  )
}
