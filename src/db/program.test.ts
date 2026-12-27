import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Profile } from '../engines/profile'
import { AppDatabase } from './db'
import { createProgram, loadPlan, postponeSession, removeSpotterExercises, restoreDates, saveProfile } from './program'
import { saveMeasure } from './tracking'
import { finishSession, startSession } from './workout'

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

  it('reprend la dernière pesée, sans en inventer une quand le poids n’est pas modifié', async () => {
    await saveProfile(db, profile, MONDAY)
    await saveMeasure(db, '2001-01-03', { weightKg: 68 })
    const current = (await loadPlan(db, '2001-01-05'))!.profile
    expect(current.weightKg).toBe(68)
    await saveProfile(db, { ...current, food: { servings: 2, excluded: [] } }, '2001-01-05')
    expect(await db.measures.count()).toBe(2)
  })

  it('ne reprogramme pas une séance le jour où une autre est en cours', async () => {
    await saveProfile(db, profile, MONDAY)
    await startSession(db, (await loadPlan(db, MONDAY))!.program.templates[0], MONDAY, 1)
    await createProgram(db, profile, MONDAY, MONDAY)
    expect((await loadPlan(db, MONDAY))!.upcoming[0].date).toBe('2001-01-04')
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

describe('report de séance', () => {
  let db: AppDatabase
  beforeEach(async () => {
    db = new AppDatabase('test-report')
    await saveProfile(db, profile, MONDAY)
  })
  afterEach(() => db.delete())

  const dates = async () => (await db.plannedSessions.orderBy('date').toArray()).map((s) => s.date)

  it('réorganise à partir d’une séance manquée, sans doublon, et s’annule', async () => {
    const before = await dates()
    const plan = (await loadPlan(db, '2001-01-02'))!
    expect(plan.missed.map((s) => s.date)).toEqual([MONDAY])
    const previous = await postponeSession(db, plan.missed[0].id, '2001-01-02')
    const after = await dates()
    expect(after.slice(0, 3)).toEqual(['2001-01-04', '2001-01-08', '2001-01-11'])
    expect(after).toHaveLength(16)
    expect(new Set(after).size).toBe(16)
    expect((await loadPlan(db, '2001-01-02'))!.missed).toEqual([])
    await restoreDates(db, previous)
    expect(await dates()).toEqual(before)
  })

  it('reporte la séance du jour au jour choisi suivant', async () => {
    const [first] = (await loadPlan(db, MONDAY))!.upcoming
    await postponeSession(db, first.id, MONDAY)
    expect((await dates()).slice(0, 2)).toEqual(['2001-01-04', '2001-01-08'])
  })
})

describe('séance rattrapée', () => {
  let db: AppDatabase
  beforeEach(() => {
    db = new AppDatabase('test-rattrapage')
  })
  afterEach(() => db.delete())

  it('coche la séance manquée et décale celle prévue le même jour', async () => {
    await saveProfile(db, profile, MONDAY)
    const plan = (await loadPlan(db, '2001-01-04'))!
    const template = plan.program.templates.find((t) => t.key === plan.missed[0].templateKey)!
    const id = await startSession(db, template, '2001-01-04', 0)
    await finishSession(db, id, 1, {})
    const all = await db.plannedSessions.orderBy('date').toArray()
    expect(all.slice(0, 3).map((s) => [s.date, s.status])).toEqual([
      ['2001-01-04', 'done'],
      ['2001-01-08', 'planned'],
      ['2001-01-11', 'planned'],
    ])
  })
})
