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
import { createMenu, lastDay, loadMenus } from '../db/menu'
import { addDays, formatDate, toIsoDate, weekday } from '../engines/dates'
import { menuTarget, MIN_CALORIES } from '../engines/menu'
import type { Recipe } from '../engines/nutrition'
import type { ScreenProps } from './types'

const VIEWS = [['menu', 'Menu'], ['courses', 'Courses'], ['recettes', 'Recettes']] as const
type View = (typeof VIEWS)[number][0]

export function Meals({ onQuestionnaire }: ScreenProps) {
  const today = toIsoDate(new Date())
  const [view, setView] = useState<View>('menu')
  const [open, setOpen] = useState<Recipe | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [chosenStart, setStart] = useState(today)
  const start = chosenStart < today ? today : chosenStart
  const plan = usePlan()
  const needs = useNeeds(plan?.profile ?? null)
  const menus = useLiveQuery(() => loadMenus(db, today), [today])

  if (plan === undefined || menus === undefined) return <Screen title="Repas">{null}</Screen>
  const food = plan?.profile.food ?? { servings: 2, excluded: [] }
  if (open) return <RecipeSheet recipe={open} servings={food.servings} onBack={() => setOpen(null)} />

  const target = needs && menuTarget(needs)
  const menu = menus.find((item) => item.id === selected) ?? menus[0]
  const create = async (from: string) => {
    if (target) setSelected(await createMenu(db, from, { target, excluded: food.excluded, seed: Date.now() }))
  }

  const monday = addDays(today, 7 - weekday(today))
  const starts: [string, string][] = [[today, "Aujourd'hui"], [addDays(today, 1), 'Demain']]
  if (monday !== starts[1][0]) starts.push([monday, 'Lundi'])

  const views = <Choices label="Partie des repas" options={VIEWS} selected={[view]} onToggle={setView} />
  const weeks = menus.length > 1 && (
    <Choices
      label="Semaine"
      options={menus.map((item) => [item.id, `Dès ${formatDate(item.weekStart)}`] as const)}
      selected={[menu.id]}
      onToggle={setSelected}
    />
  )
  const needsCard = (
    <>
      <NeedsCard profile={plan?.profile ?? null} onQuestionnaire={onQuestionnaire} />
      {needs && needs.calories < MIN_CALORIES && (
        <p>Le menu reste à {MIN_CALORIES} kcal minimum : en dessous, demande un avis médical.</p>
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
          <Card title="Ton menu de la semaine">
            <p>Je compose 7 jours de repas selon tes besoins et tes aliments exclus, puis la liste de courses.</p>
            <p>À partir de quand ?</p>
            <Choices label="Début du menu" options={starts} selected={[start]} onToggle={setStart} />
            <button type="button" className="primary" onClick={() => void create(start)}>Créer mon menu</button>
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
            <button type="button" className="secondary" onClick={() => void create(addDays(lastDay(menu), 1))}>
              Préparer la semaine suivante
            </button>
          )}
          {needsCard}
        </>
      }
    />
  )
}
