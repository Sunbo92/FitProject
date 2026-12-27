import { buildBackup, parseBackup, type Backup, type Row } from '../engines/backup'
import type { AppDatabase } from './db'

// `db.tables` : toute table ajoutée plus tard est sauvegardée sans rien changer ici.
// Une future version() qui convertit des données (upgrade) doit aussi convertir à l'import.

export async function exportBackup(db: AppDatabase, exportedAt: string): Promise<Backup> {
  const tables = await db.transaction('r', db.tables, () =>
    Promise.all(db.tables.map(async (table) => [table.name, (await table.toArray()) as Row[]] as const)),
  )
  return buildBackup(db.verno, exportedAt, Object.fromEntries(tables))
}

export async function readBackup(db: AppDatabase, text: string): Promise<Backup> {
  await db.open()
  return parseBackup(text, db.verno, db.tables.map((table) => table.name))
}

/** Remplace toutes les données, d'un bloc : en cas d'échec, rien ne change. */
export async function importBackup(db: AppDatabase, backup: Backup): Promise<void> {
  await db.transaction('rw', db.tables, async () => {
    for (const table of db.tables) {
      await table.clear()
      await table.bulkAdd(backup.tables[table.name] ?? [])
    }
  })
}
