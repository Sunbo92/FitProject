import Dexie, { type EntityTable } from 'dexie'
import type { Menu } from '../engines/menu'
import type { Profile } from '../engines/profile'
import type { Program as GeneratedProgram } from '../engines/program'
import type { BodyMeasures } from '../engines/tracking'
import type { Workout } from '../engines/workout'
import { toDinnerMenus, type FullDayMenu } from './migrateMenus'

// Données de l'utilisateur uniquement. Les exercices et recettes sont des JSON dans src/data.
// Chaque lot complète les types ; tout changement d'index passe par une nouvelle version().
export interface Program extends GeneratedProgram { id: number }
export interface PlannedSession {
  id: number
  programId: number
  /** Séance type du programme (`SessionTemplate.key`). */
  templateKey: string
  week: number
  date: string
  status: 'planned' | 'done' | 'moved'
}
export interface Session extends Workout { id: number }
/** Une entrée par jour ; les champs en plus du poids ne sont pas indexés. */
export interface Measure extends BodyMeasures { id: number; date: string }
export interface WeeklyMenu extends Menu {
  id: number
  /** Lundi de la semaine. */
  weekStart: string
  /** Quantité déjà achetée par ingrédient : les cases cochées de la liste de courses. */
  bought: Record<string, number>
}
/** Ingrédient déclaré en stock, retiré des listes de courses jusqu'à nouvel ordre. */
export interface PantryItem { id: string }

// Jeu : le niveau n'est pas stocké, il se calcule depuis le journal d'XP.
export interface XpEntry { id: number; date: string; source: 'session' | 'quest'; refId: number; amount: number }
export interface Quest { id: number; type: string; target: number; period: string; status: 'active' | 'done' | 'expired' }
export interface Achievement { id: string; date: string }

export class AppDatabase extends Dexie {
  profile!: EntityTable<Profile, 'id'>
  programs!: EntityTable<Program, 'id'>
  plannedSessions!: EntityTable<PlannedSession, 'id'>
  sessions!: EntityTable<Session, 'id'>
  measures!: EntityTable<Measure, 'id'>
  weeklyMenus!: EntityTable<WeeklyMenu, 'id'>
  pantry!: EntityTable<PantryItem, 'id'>
  xpLog!: EntityTable<XpEntry, 'id'>
  quests!: EntityTable<Quest, 'id'>
  achievements!: EntityTable<Achievement, 'id'>

  constructor(name = 'fitcoach') {
    super(name)
    this.version(1).stores({
      profile: 'id',
      programs: '++id',
      plannedSessions: '++id, date, status',
      sessions: '++id, date',
      measures: '++id, date',
      weeklyMenus: '++id, weekStart',
      xpLog: '++id, date, [source+refId]',
      quests: '++id, type, period, status',
      achievements: 'id, date',
    })
    this.version(2).stores({ pantry: 'id' })
    // Les menus couvraient 7 jours complets ; ils ne gardent que les dîners du lundi au vendredi.
    this.version(3).stores({}).upgrade(async (tx) => {
      const menus = tx.table('weeklyMenus')
      const converted = toDinnerMenus((await menus.toArray()) as FullDayMenu[])
      await menus.clear()
      await menus.bulkAdd(converted)
    })
  }
}

export const db = new AppDatabase()
