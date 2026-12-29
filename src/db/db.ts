import Dexie, { type EntityTable } from 'dexie'
import type { Decision } from '../engines/advisor'
import type { Load } from '../engines/loads'
import type { MealDay } from '../engines/mealDay'
import type { Menu } from '../engines/menu'
import type { Profile } from '../engines/profile'
import type { QuestInfo } from '../engines/quests'
import type { CalibrationPart, Program as GeneratedProgram } from '../engines/program'
import type { RecipeOn } from '../engines/taste'
import type { BodyMeasures } from '../engines/tracking'
import type { Workout } from '../engines/workout'
import { toDinnerMenus, type FullDayMenu } from './migrateMenus'

// Données de l'utilisateur uniquement. Les exercices et recettes sont des JSON dans src/data.
// Chaque lot complète les types ; tout changement d'index passe par une nouvelle version().
export interface Program extends GeneratedProgram {
  id: number
  /** Les séances de calibrage ont été ajoutées, ou jugées inutiles : on n'y revient pas. */
  calibrated?: boolean
  /** Durée de séance pour laquelle les séances types ont été faites ; absente sur un programme plus ancien. */
  minutes?: number
}
export interface PlannedSession {
  id: number
  programId: number
  /** Séance type du programme (`SessionTemplate.key`). */
  templateKey: string
  week: number
  date: string
  status: 'planned' | 'done' | 'moved'
  /** Présent pour une séance de calibrage ; `templateKey` vaut alors `CALIBRATION_KEY`. */
  calibration?: CalibrationPart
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
  /** Recettes changées à la main, avec leur soir ; absent tant que rien n'est changé. */
  swaps?: RecipeOn[]
}
/** Ingrédient déclaré en stock, retiré des listes de courses jusqu'à nouvel ordre. */
export interface PantryItem { id: string }
/** Habitudes et dîner cochés un jour donné ; `id` = date. */
export interface MealDayRow extends MealDay { id: string }

// Jeu : XP et niveau ne sont pas stockés, ils se calculent depuis les séances, mesures et quêtes (`engines/game`).
// `xpLog` reste vide : prévu au départ, il ferait doublon.
export interface XpEntry { id: number; date: string; source: 'session' | 'quest'; refId: number; amount: number }
export interface Quest extends QuestInfo { id: number }
/** Succès et niveaux déjà fêtés à l'écran, pour ne les annoncer qu'une fois. */
export interface Achievement { id: string; date: string }

/** Journal des réponses aux conseils du coach. */
export interface DecisionRow extends Decision { id: number }

export class AppDatabase extends Dexie {
  profile!: EntityTable<Profile, 'id'>
  programs!: EntityTable<Program, 'id'>
  plannedSessions!: EntityTable<PlannedSession, 'id'>
  sessions!: EntityTable<Session, 'id'>
  measures!: EntityTable<Measure, 'id'>
  weeklyMenus!: EntityTable<WeeklyMenu, 'id'>
  loads!: EntityTable<Load, 'id'>
  pantry!: EntityTable<PantryItem, 'id'>
  mealDays!: EntityTable<MealDayRow, 'id'>
  xpLog!: EntityTable<XpEntry, 'id'>
  quests!: EntityTable<Quest, 'id'>
  achievements!: EntityTable<Achievement, 'id'>
  decisions!: EntityTable<DecisionRow, 'id'>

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
    this.version(4).stores({ mealDays: 'id' })
    this.version(5).stores({ loads: 'id' })
    this.version(6).stores({ decisions: '++id, date' })
  }
}

export const db = new AppDatabase()
