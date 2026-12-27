import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Profile } from '../engines/profile'
import { computeGame } from '../engines/game'
import { AppDatabase } from './db'
import { loadGame, syncQuests } from './game'
import { finishCalibration, saveLoad, setStartingLoad } from './loads'
import { loadPlan, saveProfile } from './program'

const MONDAY = '2001-01-01'
const profile: Profile = {
  id: 1, sex: 'femme', birthYear: 1970, heightCm: 170, weightKg: 70,
  goal: 'forme', why: '', target: '', trainingDays: [0, 3], sessionMinutes: 60,
  equipment: ['machine', 'cardio'], constraints: [], food: { servings: 1, excluded: [] },
}

describe('calibrage enregistré', () => {
  let db: AppDatabase
  beforeEach(async () => {
    db = new AppDatabase('test-charges')
    await saveProfile(db, profile, MONDAY)
  })
  afterEach(() => db.delete())

  it('complète une fiche sans effacer le reste', async () => {
    await saveLoad(db, 'chest-press', { step: 5, settings: 'siège 4' })
    await saveLoad(db, 'chest-press', { trials: [{ weightKg: 15, feeling: 'facile' }] })
    await setStartingLoad(db, 'chest-press', { weightKg: 20, maxKg: 29 }, MONDAY, 1)
    const saved = (await db.loads.get('chest-press'))!
    expect(saved).toMatchObject({ step: 5, settings: 'siège 4', weightKg: 20, maxKg: 29, date: MONDAY })
    expect(saved.trials).toBeUndefined()
  })

  it('décale la séance du jour, ajuste l’objectif et donne l’XP une seule fois', async () => {
    await syncQuests(db, MONDAY)
    await finishCalibration(db, MONDAY)
    await finishCalibration(db, MONDAY)
    const plan = (await loadPlan(db, MONDAY))!
    expect(plan.upcoming[0].date).toBe('2001-01-04')
    expect(plan.upcoming).toHaveLength(16)
    const quests = await db.quests.toArray()
    expect(quests.filter((q) => q.type === 'calibrage')).toHaveLength(1)
    expect(quests.find((q) => q.type === 'semaine')).toMatchObject({ target: 1 })
    expect(computeGame(await loadGame(db, MONDAY)).xp).toBeGreaterThanOrEqual(100)
  })

  it('décale aussi une séance manquée, sans la laisser au jour même', async () => {
    await finishCalibration(db, '2001-01-04')
    const plan = (await loadPlan(db, '2001-01-04'))!
    expect(plan.missed).toEqual([])
    expect(plan.upcoming[0].date).toBe('2001-01-08')
  })
})
