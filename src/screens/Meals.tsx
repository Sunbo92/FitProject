import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { Choices } from '../components/form'
import { MenuView } from '../components/MenuView'
import { NeedsCard } from '../components/NeedsCard'
import { RecipeList } from '../components/RecipeList'
import { RecipeSheet } from '../components/RecipeSheet'
import { Card, Screen } from '../components/Screen'
import { ShoppingView } from '../components/ShoppingView'
import { useNeeds } from '../components/useNeeds'
import { usePlan } from '../components/usePlan'
import { db } from '../db/db'
import { createMenu, loadMenus } from '../db/menu'
import { addDays, formatDate, toIsoDate } from '../engines/dates'
import { dinnerDates, dinnerTarget, MIN_CALORIES, mondayOf } from '../engines/menu'
import type { Recipe } from '../engines/nutrition'
import type { ScreenProps } from './types'

const VIEWS = [['menu', 'Menu'], ['courses', 'Courses'], ['recettes', 'Recettes']] as const
type View = (typeof VIEWS)[number][0]

export function Meals({ onQuestionnaire }: ScreenProps) {
  const today = toIsoDate(new Date())
  const [view, setView] = useState<View>('menu')
  const [open, setOpen] = useState<Recipe | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [later, setLater] = useState(false)
  const plan = usePlan()
  const needs = useNeeds(plan?.profile ?? null)
  const menus = useLiveQuery(() => loadMenus(db, today), [today])

  if (plan === undefined || menus === undefined) return <Screen title="Repas">{null}</Screen>
  const food = plan?.profile.food ?? { servings: 2, excluded: [] }
  if (open) return <RecipeSheet recipe={open} servings={food.servings} onBack={() => setOpen(null)} />

  const target = needs && dinnerTarget(needs)
  const menu = menus.find((item) => item.id === selected) ?? menus[0]
  const thisMonday = mondayOf(today)
  const nextMonday = addDays(thisMonday, 7)
  const weekOver = dinnerDates(thisMonday, today).length === 0
  const create = async (monday: string) => {
    if (target) setSelected(await createMenu(db, monday, today, { target, excluded: food.excluded, seed: Date.now() }))
  }

  // Menu de la semaine prochaine créé en premier : celle en cours reste possible.
  const missesThisWeek = !weekOver && menu !== undefined && menu.weekStart > thisMonday

  const views = <Choices segmented label="Partie des repas" options={VIEWS} selected={[view]} onToggle={setView} />
  const weeks = menus.length > 1 && (
    <Choices
      label="Semaine"
      options={menus.map((item) => [item.id, item.weekStart === thisMonday ? 'Cette semaine' : `Dès ${formatDate(item.weekStart)}`] as const)}
      selected={[menu.id]}
      onToggle={setSelected}
    />
  )
  const needsCard = (
    <>
      <NeedsCard profile={plan?.profile ?? null} onQuestionnaire={onQuestionnaire} />
      {needs && needs.calories < MIN_CALORIES && (
        <p>Tes dîners sont calculés sur {MIN_CALORIES} kcal par jour minimum : en dessous, demande un avis médical.</p>
      )}
    </>
  )

  if (view === 'recettes') {
    return (
      <Screen title="Repas">
        {views}
        <RecipeList excluded={food.excluded} onOpen={setOpen} />
      </Screen>
    )
  }
  if (!target || !menu) {
    return (
      <Screen title="Repas">
        {views}
        {target && (
          <Card title="Tes dîners de la semaine">
            <p>Je choisis tes dîners du lundi au vendredi selon tes besoins et tes aliments exclus, puis la liste de courses.</p>
            {weekOver ? (
              <p>Menu à partir du {formatDate(nextMonday)}.</p>
            ) : (
              <Choices
                label="Semaine du menu"
                options={[[0, 'Cette semaine'], [1, 'La semaine prochaine']] as const}
                selected={[later ? 1 : 0]}
                onToggle={(value) => setLater(value === 1)}
              />
            )}
            <button type="button" className="primary" onClick={() => void create(weekOver || later ? nextMonday : thisMonday)}>
              Créer mon menu
            </button>
          </Card>
        )}
        {needsCard}
      </Screen>
    )
  }
  if (view === 'courses') {
    return (
      <Screen title="Repas">
        {views}
        {weeks}
        <ShoppingView menu={menu} servings={food.servings} />
      </Screen>
    )
  }
  return (
    <MenuView
      key={menu.id}
      menu={menu}
      target={target}
      servings={food.servings}
      excluded={food.excluded}
      header={<Screen title="Repas">{views}{weeks}</Screen>}
      footer={
        <>
          {menus.length === 1 && (
            <button type="button" className="secondary" onClick={() => void create(missesThisWeek ? thisMonday : addDays(menu.weekStart, 7))}>
              {missesThisWeek ? 'Préparer aussi cette semaine' : 'Préparer la semaine suivante'}
            </button>
          )}
          {needsCard}
        </>
      }
    />
  )
}
