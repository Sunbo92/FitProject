import Dexie, { type EntityTable } from 'dexie'
import { addDays } from '../engines/dates'
import { SLOT_IDS, type Slot } from '../engines/foodLog'

/** Photo d'un repas en attente d'analyse, réduite, en « data URL » JPEG. */
export interface MealPhoto { id: string; date: string; slot: Slot; data: string }

export const PHOTO_DAYS = 30

/** Base à part : la sauvegarde copie toutes les tables de `AppDatabase`, et les photos ne doivent pas y entrer. */
export class PhotoDatabase extends Dexie {
  photos!: EntityTable<MealPhoto, 'id'>
  constructor(name = 'fitcoach-photos') {
    super(name)
    this.version(1).stores({ photos: 'id, date' })
  }
}

export const photoDb = new PhotoDatabase()

const idOf = (date: string, slot: Slot) => `${date}|${slot}`

/** Garde la photo du repas, ou l'efface si `data` est absent. */
export async function setPhoto(db: PhotoDatabase, date: string, slot: Slot, data: string | undefined): Promise<void> {
  if (data) await db.photos.put({ id: idOf(date, slot), date, slot, data })
  else await db.photos.delete(idOf(date, slot))
}

/** Photos encore gardées, la plus ancienne d'abord. */
export async function keptPhotos(db: PhotoDatabase, today: string): Promise<MealPhoto[]> {
  const photos = await db.photos.where('date').above(addDays(today, -PHOTO_DAYS)).toArray()
  return photos.sort((a, b) => a.date.localeCompare(b.date) || SLOT_IDS.indexOf(a.slot) - SLOT_IDS.indexOf(b.slot))
}

/** Efface les photos trop anciennes. */
export const prunePhotos = (db: PhotoDatabase, today: string): Promise<number> =>
  db.photos.where('date').belowOrEqual(addDays(today, -PHOTO_DAYS)).delete()
