import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { AppDatabase } from './db'

describe('base locale', () => {
  it('enregistre et relit une donnée', async () => {
    const db = new AppDatabase('test')
    await db.measures.add({ date: '2000-01-01' })
    expect(await db.measures.where('date').equals('2000-01-01').count()).toBe(1)
    await db.delete()
  })
})
