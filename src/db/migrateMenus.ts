import { addDays, weekday } from '../engines/dates'
import { DINNERS_PER_WEEK, mondayOf } from '../engines/menu'
import type { WeeklyMenu } from './db'

/** Menu de la version 2 de la base : 7 jours complets à partir de n'importe quel jour. */
export interface FullDayMenu {
  id: number
  weekStart: string
  days: { diner: string }[]
  portion: number
  bought: Record<string, number>
}

/** Garde les dîners du lundi au vendredi, regroupés par semaine. Les achats cochés restent cochés. */
export function toDinnerMenus(menus: FullDayMenu[]): Omit<WeeklyMenu, 'id'>[] {
  const weeks = new Map<string, Omit<WeeklyMenu, 'id'>>()
  for (const menu of [...menus].sort((a, b) => a.weekStart.localeCompare(b.weekStart))) {
    const touched = new Set<string>()
    menu.days.forEach(({ diner }, index) => {
      const date = addDays(menu.weekStart, index)
      if (weekday(date) >= DINNERS_PER_WEEK) return
      const weekStart = mondayOf(date)
      const week = weeks.get(weekStart) ?? { weekStart, dinners: [], bought: {} }
      week.dinners.push({ date, recipeId: diner, portion: menu.portion })
      weeks.set(weekStart, week)
      touched.add(weekStart)
    })
    for (const weekStart of touched) {
      const { bought } = weeks.get(weekStart)!
      for (const [id, qty] of Object.entries(menu.bought)) bought[id] = (bought[id] ?? 0) + qty
    }
  }
  return [...weeks.values()]
}
