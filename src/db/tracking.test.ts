import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { AppDatabase } from './db'
import { deleteSession, saveMeasure } from './tracking'

let db: AppDatabase
let count = 0
beforeEach(() => {
  db = new AppDatabase(`suivi-${count++}`)
})

describe('suivi en base', () => {
  it('garde une seule entrée de mesures par jour', async () => {
    await saveMeasure(db, '2027-01-06', { weightKg: 70 })
    await saveMeasure(db, '2027-01-06', { waistCm: 80 })
    expect(await db.measures.toArray()).toMatchObject([{ date: '2027-01-06', weightKg: 70, waistCm: 80 }])
  })

  it('supprimer une séance remet la séance prévue à faire', async () => {
    const plannedId = await db.plannedSessions.add({ programId: 1, templateKey: 'a', week: 1, date: '2027-01-06', status: 'done' })
    const id = await db.sessions.add({ date: '2027-01-06', name: '', templateKey: 'a', express: false, startedAt: 1, endedAt: 2, exercises: [], plannedSessionId: plannedId })
    await deleteSession(db, id)
    expect(await db.sessions.count()).toBe(0)
    expect((await db.plannedSessions.get(plannedId))?.status).toBe('planned')
  })
})
