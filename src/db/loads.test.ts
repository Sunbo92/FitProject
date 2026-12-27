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

  const pending = async (today: string) => {
    const plan = (await loadPlan(db, today))!
    return [...plan.missed, ...plan.upcoming]
  }

  it('coche la séance de calibrage, compte dans la semaine et donne l’XP une seule fois', async () => {
    await syncQuests(db, MONDAY)
    const [session, following] = await pending(MONDAY)
    await finishCalibration(db, MONDAY, session.id)
    await finishCalibration(db, MONDAY, session.id)
    expect((await pending(MONDAY))[0]).toEqual(following)
    const quests = await db.quests.toArray()
    expect(quests.filter((q) => q.type === 'calibrage')).toHaveLength(1)
    const game = computeGame(await loadGame(db, MONDAY))
    expect(game.quests[0]).toMatchObject({ quest: { type: 'semaine', target: 2 }, value: 1 })
    expect(game.weeks).toMatchObject([{ done: 1, target: 2 }])
    // Aucune séance enregistrée : le compte des séances et les succès n'en tiennent pas compte.
    expect(game.reports).toHaveLength(0)
    expect(game.achievements).not.toContain('premiere-seance')
  })

  it('rattrapée le jour d’une autre, la décale ; le reste à trouver passe à la suivante', async () => {
    await saveProfile(db, { ...profile, sessionMinutes: 30 }, MONDAY)
    const [one, two] = await pending(MONDAY)
    const [found, ...missing] = one.calibration!.exerciseIds
    await setStartingLoad(db, found, { weightKg: 20, maxKg: 29 }, MONDAY, 1)
    await finishCalibration(db, '2001-01-04', one.id)
    const [next, normal] = await pending('2001-01-04')
    expect(next).toMatchObject({ id: two.id, date: '2001-01-08' })
    expect(next.calibration!.exerciseIds).toEqual([...missing, ...two.calibration!.exerciseIds])
    expect(normal.date).toBe('2001-01-11')
  })
})
