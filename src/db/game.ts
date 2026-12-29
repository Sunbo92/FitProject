import { EXERCISE_BY_ID } from '../data/exercises'
import { MEAL_DATA } from '../data/meals'
import { addDays, daysBetween } from '../engines/dates'
import type { GameData } from '../engines/game'
import { shoppingList } from '../engines/menu'
import { weekRecovery } from '../engines/recovery'
import { ABSENCE_DAYS } from '../engines/progression'
import { secondaryQuests, type QuestInfo } from '../engines/quests'
import { trainedExercises, weekStart } from '../engines/tracking'
import type { AppDatabase } from './db'
import { loadMenus } from './menu'
import { loadPlan } from './program'
import { finishedSessions } from './workout'

const DEFAULT_GOAL = 2
/** Tour de taille à reprendre après ce délai. */
const WAIST_DAYS = 28

/** Jours où une séance de calibrage a été faite. */
const calibrationDates = async (db: AppDatabase) =>
  (await db.plannedSessions.filter((s) => s.calibration !== undefined && s.status === 'done').toArray()).map((s) => s.date)

export async function loadGame(db: AppDatabase, today: string): Promise<GameData & { celebrated: string[] }> {
  const [sessions, quests, measures, menus, mealDays, profile, celebrated, loads, calibrations] = await Promise.all([
    finishedSessions(db),
    db.quests.toArray(),
    db.measures.toArray(),
    db.weeklyMenus.toArray(),
    db.mealDays.toArray(),
    db.profile.toCollection().first(),
    db.achievements.toCollection().primaryKeys(),
    db.loads.toArray(),
    calibrationDates(db),
  ])
  return { sessions, quests, measures, menus, mealDays, today, weeklyGoal: profile?.trainingDays.length ?? DEFAULT_GOAL, library: EXERCISE_BY_ID, celebrated, loads, calibrations }
}

type MenuState = 'none' | 'shopping' | 'ready'

async function menuState(db: AppDatabase, today: string, servings: number): Promise<MenuState> {
  const [menu] = await loadMenus(db, today)
  if (!menu) return 'none'
  const stock = await db.pantry.toCollection().primaryKeys()
  const { aisles } = shoppingList(menu, servings, MEAL_DATA, menu.bought, stock)
  return aisles.every(({ items }) => items.every((item) => item.missing === 0)) ? 'ready' : 'shopping'
}

/**
 * Crée les quêtes de la semaine et valide celles des repas. N'écrit que si quelque chose change :
 * peut être appelée à chaque mise à jour de la base.
 */
export async function syncQuests(db: AppDatabase, today: string): Promise<void> {
  const tables = [db.quests, db.plannedSessions, db.sessions, db.measures, db.weeklyMenus, db.pantry, db.profile, db.programs]
  await db.transaction('rw', tables, async () => {
    const plan = await loadPlan(db, today)
    if (!plan) return
    const { profile, program, upcoming } = plan
    const period = weekStart(today)
    const end = addDays(period, 6)
    const quests = await db.quests.where('period').equals(period).toArray()
    const menu = await menuState(db, today, profile.food.servings)

    for (const quest of quests) {
      if (quest.status === 'active' && ((quest.type === 'menu' && menu !== 'none') || (quest.type === 'courses' && menu === 'ready'))) {
        await db.quests.update(quest.id, { status: 'done' })
      }
    }

    const main = quests.find((q) => q.type === 'semaine')
    if (main?.programId === program.id) return
    const sessions = await finishedSessions(db)
    const done = [...sessions.map((s) => s.date), ...(await calibrationDates(db))].filter((date) => date >= period && date <= end).length
    const remaining = upcoming.filter((s) => s.date <= end)
    if (main) {
      // Nouveau programme en cours de semaine : l'objectif suit, sauf s'il est déjà atteint.
      const target = done >= main.target ? main.target : Math.max(1, done + remaining.length)
      await db.quests.update(main.id, { target, programId: program.id })
      return
    }
    const planned = await db.plannedSessions.where('date').between(period, end, true, true).toArray()
    const target = Math.max(done, planned.filter((s) => s.programId === program.id).length)
    if (target === 0) return

    const templates = remaining.flatMap((s) => program.templates.find((t) => t.key === s.templateKey) ?? [])
    const last = sessions.map((s) => s.date).sort().at(-1)
    const comeback = last !== undefined && remaining.length > 0 && daysBetween(last, remaining[0].date) > ABSENCE_DAYS
    const waist = (await db.measures.filter((m) => m.waistCm !== undefined).toArray()).map((m) => m.date)
    const stepsTracked = (await db.measures.filter((m) => m.steps !== undefined).count()) > 0
    const rows: QuestInfo[] = [
      { type: 'semaine', target, period, status: 'active', programId: program.id },
      ...secondaryQuests({
        period,
        remaining: templates,
        lighter: comeback || remaining.some((s) => weekRecovery(s.week, { planned: plan.all.filter((p) => p.programId === program.id), today }).light),
        trained: new Set(trainedExercises(sessions)),
        menu,
        stepsTracked,
        waistDue: !waist.some((date) => date > addDays(today, -WAIST_DAYS)),
      }),
    ]
    await db.quests.bulkAdd(rows)
  })
}

/** Le bilan lu rapporte son XP une seule fois par semaine. */
export async function markReportRead(db: AppDatabase, period: string): Promise<void> {
  await db.transaction('rw', db.quests, async () => {
    const read = await db.quests.where('period').equals(period).filter((q) => q.type === 'bilan').count()
    if (read === 0) await db.quests.add({ type: 'bilan', target: 1, period, status: 'done' })
  })
}

export async function markCelebrated(db: AppDatabase, ids: string[], date: string): Promise<void> {
  await db.achievements.bulkPut(ids.map((id) => ({ id, date })))
}
