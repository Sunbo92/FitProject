import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Profile } from '../engines/profile'
import { AppDatabase } from './db'
import { createProgram, loadPlan, removeSpotterExercises, saveProfile } from './program'

const MONDAY = '2001-01-01'
const profile: Profile = {
  id: 1, sex: 'femme', birthYear: 1970, heightCm: 170, weightKg: 70,
  goal: 'forme', why: '', target: '', trainingDays: [0, 3], sessionMinutes: 60,
  equipment: ['machine', 'cardio'], constraints: [], food: { servings: 1, excluded: [] },
}

describe('programme enregistré', () => {
  let db: AppDatabase
  beforeEach(() => {
    db = new AppDatabase('test-programme')
  })
  afterEach(() => db.delete())

  it('crée le profil, la première pesée, le programme et 8 semaines de séances', async () => {
    expect(await loadPlan(db, MONDAY)).toBeNull()
    await saveProfile(db, profile, MONDAY, '2001-01-08')
    const plan = (await loadPlan(db, MONDAY))!
    expect(plan.profile).toEqual(profile)
    expect(plan.upcoming).toHaveLength(16)
    expect(plan.upcoming[0]).toMatchObject({ date: '2001-01-08', programId: plan.program.id, week: 1 })
    expect(await db.measures.toArray()).toMatchObject([{ date: MONDAY, weightKg: 70 }])
  })

  it('garde le programme si seules les autres réponses changent', async () => {
    await saveProfile(db, profile, MONDAY)
    await saveProfile(db, { ...profile, weightKg: 69, food: { servings: 3, excluded: [] } }, MONDAY)
    expect(await db.programs.count()).toBe(1)
    expect(await db.measures.toArray()).toMatchObject([{ date: MONDAY, weightKg: 69 }])
  })

  it('remplace les séances à venir sans toucher aux séances passées ou faites', async () => {
    await saveProfile(db, profile, MONDAY)
    await db.plannedSessions.where('date').equals('2001-01-04').modify({ status: 'done' })
    await saveProfile(db, { ...profile, trainingDays: [0, 3, 5] }, '2001-01-04')
    const dates = (await db.plannedSessions.orderBy('date').toArray()).map((s) => s.date)
    expect(dates.slice(0, 4)).toEqual([MONDAY, '2001-01-04', '2001-01-06', '2001-01-08'])
    expect(dates).toHaveLength(2 + 24)
    expect(new Set(dates).size).toBe(dates.length)
  })

  it('propose les poids libres après 16 séances', async () => {
    await saveProfile(db, profile, MONDAY)
    expect((await loadPlan(db, MONDAY))!.program.guided).toBe(true)
    const done = { date: MONDAY, name: '', templateKey: '', express: false, startedAt: 0, endedAt: 1, exercises: [] }
    await db.sessions.bulkAdd(Array.from({ length: 16 }, () => ({ ...done })))
    await createProgram(db, profile, '2001-03-01', '2001-03-01')
    expect((await loadPlan(db, '2001-03-01'))!.program.guided).toBe(false)
  })

  it('retire les exercices avec pareur d’un programme existant sans toucher au reste', async () => {
    await saveProfile(db, profile, MONDAY)
    const { program } = (await loadPlan(db, MONDAY))!
    await db.plannedSessions.where('date').equals(MONDAY).modify({ status: 'done' })
    const planned = await db.plannedSessions.toArray()
    const old = structuredClone(program.templates)
    old[0].exercises[1].exerciseId = 'developpe-couche-halteres'
    await db.programs.update(program.id, { templates: old })

    await removeSpotterExercises(db)
    expect(await db.programs.toArray()).toEqual([program])
    expect(await db.plannedSessions.toArray()).toEqual(planned)
    expect(await db.profile.get(1)).toEqual(profile)
  })
})
