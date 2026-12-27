import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { AppDatabase } from './db'
import { exportBackup } from './backup'
import { keptPhotos, PhotoDatabase, prunePhotos, setPhoto } from './photos'

const TODAY = '2001-03-01'
const DATA = 'data:image/jpeg;base64,AAAA'

describe('photos de repas', () => {
  let db: PhotoDatabase
  beforeEach(() => {
    db = new PhotoDatabase('test-photos')
  })
  afterEach(() => db.delete())

  it('garde une photo par repas, la remplace ou l’efface', async () => {
    await setPhoto(db, TODAY, 'diner', DATA)
    await setPhoto(db, TODAY, 'dejeuner', DATA)
    await setPhoto(db, TODAY, 'diner', `${DATA}B`)
    expect((await keptPhotos(db, TODAY)).map(({ slot, data }) => [slot, data])).toEqual([['dejeuner', DATA], ['diner', `${DATA}B`]])
    await setPhoto(db, TODAY, 'diner', undefined)
    expect(await keptPhotos(db, TODAY)).toHaveLength(1)
  })

  it('oublie les photos après 30 jours', async () => {
    await setPhoto(db, '2001-01-30', 'diner', DATA)
    await setPhoto(db, '2001-01-31', 'diner', DATA)
    expect((await keptPhotos(db, TODAY)).map(({ date }) => date)).toEqual(['2001-01-31'])
    expect(await prunePhotos(db, TODAY)).toBe(1)
    expect(await db.photos.count()).toBe(1)
  })

  it('n’entre pas dans la sauvegarde', async () => {
    await setPhoto(db, TODAY, 'diner', DATA)
    const app = new AppDatabase('test-photos-app')
    expect(JSON.stringify(await exportBackup(app, ''))).not.toContain('image/jpeg')
    await app.delete()
  })
})
