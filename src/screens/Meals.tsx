import { useLiveQuery } from 'dexie-react-hooks'
import { useLayoutEffect, useState, type ReactNode } from 'react'
import { Choices } from '../components/form'
import { MealDayView } from '../components/MealDayView'
import { MenuView } from '../components/MenuView'
import { NutritionWeekView } from '../components/NutritionWeek'
import { RecipeList } from '../components/RecipeList'
import { RecipeSheet } from '../components/RecipeSheet'
import { Card, Screen } from '../components/Screen'
import { ShoppingView } from '../components/ShoppingView'
import { useNeeds } from '../components/useNeeds'
import { usePlan } from '../components/usePlan'
import { db } from '../db/db'
import { createMenu, loadMenus, trainingDates } from '../db/menu'
import { addDays, formatDate, toIsoDate } from '../engines/dates'
import { dinnerDates, dinnerTarget, mondayOf } from '../engines/menu'
import type { Recipe } from '../engines/nutrition'
import type { ScreenProps } from './types'

type View = 'jour' | 'menu' | 'courses' | 'recettes' | 'bilan'

export function Meals({ onQuestionnaire }: ScreenProps) {
  const today = toIsoDate(new Date())
  const [view, setView] = useState<View>('jour')
  const [open, setOpen] = useState<Recipe | null>(null)
  const [selected, setSelected] = useState<number | null>(null)
  const [later, setLater] = useState(false)
  const plan = usePlan()
  const needs = useNeeds(plan?.profile ?? null)
  const menus = useLiveQuery(() => loadMenus(db, today), [today])

  useLayoutEffect(() => {
    window.scrollTo(0, 0)
  }, [view])

  if (plan === undefined || menus === undefined) return <Screen title="Repas">{null}</Screen>
  if (view === 'jour' && plan === null) {
    return (
      <Screen title="Repas">
        <Card title="Tes objectifs du jour">
          <p>Réponds au questionnaire et je calcule tes calories et tes protéines.</p>
          <button type="button" className="primary" onClick={onQuestionnaire}>Remplir le questionnaire</button>
        </Card>
        <button type="button" className="link" onClick={() => setView('recettes')}>Toutes les recettes</button>
      </Screen>
    )
  }
  const food = plan?.profile.food ?? { servings: 2, excluded: [] }
  if (open) return <RecipeSheet recipe={open} servings={food.servings} onBack={() => setOpen(null)} />

  const target = needs && dinnerTarget(needs)
  const sessions = plan ? trainingDates(plan) : []
  const menu = menus.find((item) => item.id === selected) ?? menus[0]
  const thisMonday = mondayOf(today)
  const nextMonday = addDays(thisMonday, 7)
  const weekOver = dinnerDates(thisMonday, today).length === 0
  const create = async (monday: string) => {
    if (target) setSelected(await createMenu(db, monday, today, { target, excluded: food.excluded, sessions, seed: Date.now() }))
  }

  if (view === 'jour') {
    if (!plan || !needs || !target) return <Screen title="Repas">{null}</Screen>
    return <MealDayView profile={plan.profile} needs={needs} target={target} sessions={sessions} onCreate={(monday) => void create(monday)} onOpen={setView} />
  }

  // Menu de la semaine prochaine créé en premier : celle en cours reste possible.
  const missesThisWeek = !weekOver && menu !== undefined && menu.weekStart > thisMonday

  const page = (title: string, children: ReactNode) => (
    <>
      <button type="button" className="back" onClick={() => setView('jour')}>‹ Ma journée</button>
      <Screen title={title}>{children}</Screen>
    </>
  )
  const title = view === 'courses' ? 'Mes courses' : 'Mes dîners'
  const weeks = menus.length > 1 && (
    <Choices
      label="Semaine"
      options={menus.map((item) => [item.id, item.weekStart === thisMonday ? 'Cette semaine' : `Dès ${formatDate(item.weekStart)}`] as const)}
      selected={[menu.id]}
      onToggle={setSelected}
    />
  )

  if (view === 'bilan') return page('Mon bilan', needs && <NutritionWeekView needs={needs} today={today} />)
  if (view === 'recettes') return page('Recettes', <RecipeList excluded={food.excluded} onOpen={setOpen} />)
  if (!target || !menu) {
    return page(title, target && (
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
    ))
  }
  if (view === 'courses') return page(title, <>{weeks}<ShoppingView menu={menu} servings={food.servings} /></>)
  return (
    <MenuView
      key={menu.id}
      menu={menu}
      target={target}
      servings={food.servings}
      excluded={food.excluded}
      sessions={sessions}
      header={page(title, weeks)}
      footer={menus.length === 1 && (
        <button type="button" className="secondary" onClick={() => void create(missesThisWeek ? thisMonday : addDays(menu.weekStart, 7))}>
          {missesThisWeek ? 'Préparer aussi cette semaine' : 'Préparer la semaine suivante'}
        </button>
      )}
    />
  )
}
