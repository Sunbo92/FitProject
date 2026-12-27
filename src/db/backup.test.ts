import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import { exportBackup, importBackup, readBackup } from './backup'
import { AppDatabase } from './db'

const opened: AppDatabase[] = []
const open = (name: string) => {
  const db = new AppDatabase(name)
  opened.push(db)
  return db
}
afterEach(async () => {
  for (const db of opened.splice(0)) await db.delete()
})

/** Une ligne dans chaque table : l'export ne doit en oublier aucune. */
async function fill(db: AppDatabase) {
  await db.open()
  for (const table of db.tables) {
    const id = ['profile', 'pantry', 'achievements'].includes(table.name) ? (table.name === 'profile' ? 1 : table.name) : 7
    await table.add({ id, date: '2000-01-01', nested: { list: [1, 2] } })
  }
}

const dump = async (db: AppDatabase) => (await exportBackup(db, '')).tables

describe('sauvegarde', () => {
  it('un export réimporté restitue toutes les tables', async () => {
    const source = open('source')
    await fill(source)
    const text = JSON.stringify(await exportBackup(source, '2000-02-01T10:00:00.000Z'))

    const target = open('target')
    await target.measures.add({ date: '1999-01-01' })
    await importBackup(target, await readBackup(target, text))

    const restored = await dump(target)
    expect(restored).toEqual(await dump(source))
    expect(Object.keys(restored).sort()).toEqual(source.tables.map((table) => table.name).sort())
    expect(Object.values(restored).every((rows) => rows.length === 1)).toBe(true)
    // La numérotation repart après les identifiants restaurés.
    expect(await target.measures.add({ date: '2000-03-01' })).toBeGreaterThan(7)
  })

  it('ne touche à rien si l’import échoue en route', async () => {
    const db = open('atomic')
    await fill(db)
    const before = await dump(db)
    const backup = await exportBackup(db, '')
    backup.tables.achievements = [{ id: 'double' }, { id: 'double' }]
    await expect(importBackup(db, backup)).rejects.toThrow()
    expect(await dump(db)).toEqual(before)
  })

  it('refuse un fichier étranger ou trop récent', async () => {
    const db = open('refuse')
    const backup = await exportBackup(db, '2000-01-01T00:00:00.000Z')
    const read = (value: unknown) => readBackup(db, typeof value === 'string' ? value : JSON.stringify(value))
    await expect(read('pas du JSON')).rejects.toThrow('pas une sauvegarde')
    await expect(read({ tables: {} })).rejects.toThrow('pas une sauvegarde')
    await expect(read({ ...backup, tables: { measures: [{ date: 'sans identifiant' }] } })).rejects.toThrow('pas une sauvegarde')
    await expect(read({ ...backup, schema: backup.schema + 1 })).rejects.toThrow('plus récente')
    await expect(read({ ...backup, tables: { inconnue: [] } })).rejects.toThrow('plus récente')
  })
})
