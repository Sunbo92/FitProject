import { daysBetween } from './dates'

// Format du fichier de sauvegarde et règle du rappel. Fonctions pures.

const APP = 'fitcoach'
/** Première version de la base qui sait exporter : aucun fichier plus ancien n'existe. */
const OLDEST_SCHEMA = 3
const REMIND_DAYS = 30
/** Premier rappel, tant qu'aucune sauvegarde n'a été faite. */
const FIRST_REMIND_DAYS = 7

export type Row = { id: string | number } & Record<string, unknown>

export interface Backup {
  app: typeof APP
  /** Version de la base au moment de l'export. */
  schema: number
  exportedAt: string
  tables: Record<string, Row[]>
}

export const buildBackup = (schema: number, exportedAt: string, tables: Backup['tables']): Backup =>
  ({ app: APP, schema, exportedAt, tables })

export const backupFileName = (date: string) => `fitcoach-sauvegarde-${date}.json`

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isRow = (value: unknown) => isObject(value) && (typeof value.id === 'number' || typeof value.id === 'string')

/** Lit un fichier ; lève une erreur au message lisible s'il n'est pas restaurable tel quel. */
export function parseBackup(text: string, schema: number, tableNames: string[]): Backup {
  const invalid = new Error('Ce fichier n’est pas une sauvegarde FitCoach lisible.')
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    throw invalid
  }
  if (!isObject(data) || data.app !== APP || typeof data.schema !== 'number' || data.schema < OLDEST_SCHEMA) throw invalid
  if (typeof data.exportedAt !== 'string' || !isObject(data.tables)) throw invalid
  const entries = Object.entries(data.tables)
  if (data.schema > schema || entries.some(([name]) => !tableNames.includes(name))) {
    throw new Error('Cette sauvegarde vient d’une version plus récente. Mets l’app à jour, puis réessaie.')
  }
  if (entries.some(([, rows]) => !Array.isArray(rows) || !rows.every(isRow))) throw invalid
  return data as unknown as Backup
}

/** `since` : date de la première séance terminée, absente s'il n'y en a pas encore. */
export function backupDue(today: string, since: string | undefined, lastBackup: string | null): boolean {
  if (!since) return false
  return lastBackup ? daysBetween(lastBackup, today) >= REMIND_DAYS : daysBetween(since, today) >= FIRST_REMIND_DAYS
}
