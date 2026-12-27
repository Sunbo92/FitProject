import Dexie, { type EntityTable } from 'dexie'

// Données de l'utilisateur uniquement. Les exercices et recettes sont des JSON dans src/data.
// Chaque lot complète les types ; tout changement d'index passe par une nouvelle version().
export interface Profile { id: number }
export interface Program { id: number }
export interface PlannedSession { id: number; date: string; status: 'planned' | 'done' | 'moved' }
export interface Session { id: number; date: string }
export interface Measure { id: number; date: string }
export interface WeeklyMenu { id: number; weekStart: string }

export class AppDatabase extends Dexie {
  profile!: EntityTable<Profile, 'id'>
  programs!: EntityTable<Program, 'id'>
  plannedSessions!: EntityTable<PlannedSession, 'id'>
  sessions!: EntityTable<Session, 'id'>
  measures!: EntityTable<Measure, 'id'>
  weeklyMenus!: EntityTable<WeeklyMenu, 'id'>

  constructor(name = 'fitcoach') {
    super(name)
    this.version(1).stores({
      profile: 'id',
      programs: '++id',
      plannedSessions: '++id, date, status',
      sessions: '++id, date',
      measures: '++id, date',
      weeklyMenus: '++id, weekStart',
    })
  }
}

export const db = new AppDatabase()
