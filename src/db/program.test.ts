import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { addDays } from '../engines/dates'
import { EXERCISE_BY_ID } from '../data/exercises'
import type { Profile } from '../engines/profile'
import { AppDatabase } from './db'
import { addCalibration, createNextProgram, createProgram, loadPlan, planNext, postponeSession, removeSpotterExercises, restoreDates, saveProfile, skipCalibration } from './program'
import { saveMeasure } from './tracking'
import { finishSession, startSession } from './workout'

const MONDAY = '2001-01-01'
const profile: Profile = {
  id: 1, sex: 'femme', birthYear: 1970, heightCm: 170, weightKg: 70,
  goal: 'forme', trainingDays: [0, 3], sessionMinutes: 60,
  equipment: ['machine', 'cardio'], constraints: [], food: { servings: 1, excluded: [] },
}

/** Programme sans séances de calibrage : elles ont leurs propres tests. */
async function saveWithoutCalibration(...args: Parameters<typeof saveProfile>) {
  await saveProfile(...args)
  await skipCalibration(args[0])
}

describe('programme enregistré', () => {
  let db: AppDatabase
  beforeEach(() => {
    db = new AppDatabase('test-programme')
  })
  afterEach(() => db.delete())

  it('crée le profil, la première pesée, le programme et 8 semaines de séances', async () => {
    expect(await loadPlan(db, MONDAY)).toBeNull()
    await saveWithoutCalibration(db, profile, MONDAY, '2001-01-08')
    const plan = (await loadPlan(db, MONDAY))!
    expect(plan.profile).toEqual(profile)
    expect(plan.upcoming).toHaveLength(16)
    expect(plan.upcoming[0]).toMatchObject({ date: '2001-01-08', programId: plan.program.id, week: 1 })
    expect(await db.measures.toArray()).toMatchObject([{ date: MONDAY, weightKg: 70 }])
  })

  it('retient la date d’un changement d’objectif, et la garde ensuite', async () => {
    await saveProfile(db, profile, MONDAY)
    expect((await db.profile.get(1))!.goalSince).toBeUndefined()
    const goal = profile.goal === 'perte' ? 'forme' : 'perte'
    await saveProfile(db, { ...profile, goal }, addDays(MONDAY, 9))
    await saveProfile(db, { ...profile, goal, tone: 'exigeant' }, addDays(MONDAY, 12))
    expect((await db.profile.get(1))!.goalSince).toBe(addDays(MONDAY, 9))
  })

  it('garde le programme si seules les autres réponses changent', async () => {
    await saveWithoutCalibration(db, profile, MONDAY)
    await saveWithoutCalibration(db, { ...profile, weightKg: 69, food: { servings: 3, excluded: [] } }, MONDAY)
    expect(await db.programs.count()).toBe(1)
    expect(await db.measures.toArray()).toMatchObject([{ date: MONDAY, weightKg: 69 }])
  })

  it('reprend la dernière pesée, sans en inventer une quand le poids n’est pas modifié', async () => {
    await saveWithoutCalibration(db, profile, MONDAY)
    await saveMeasure(db, '2001-01-03', { weightKg: 68 })
    const current = (await loadPlan(db, '2001-01-05'))!.profile
    expect(current.weightKg).toBe(68)
    await saveWithoutCalibration(db, { ...current, food: { servings: 2, excluded: [] } }, '2001-01-05')
    expect(await db.measures.count()).toBe(2)
  })

  it('ne reprogramme pas une séance le jour où une autre est en cours', async () => {
    await saveWithoutCalibration(db, profile, MONDAY)
    await startSession(db, (await loadPlan(db, MONDAY))!.program.templates[0], MONDAY, 1)
    await createProgram(db, profile, MONDAY, MONDAY)
    await skipCalibration(db)
    expect((await loadPlan(db, MONDAY))!.upcoming[0].date).toBe('2001-01-04')
  })

  it('de nouveaux jours replacent les séances restantes, sans nouveau programme ni retour en semaine 1', async () => {
    await saveWithoutCalibration(db, profile, MONDAY)
    await db.plannedSessions.where('date').equals('2001-01-04').modify({ status: 'done' })
    await saveProfile(db, { ...profile, trainingDays: [0, 3, 5] }, '2001-01-04')
    expect(await db.programs.count()).toBe(1)
    const all = await db.plannedSessions.orderBy('date').toArray()
    const dates = all.map((s) => s.date)
    expect(dates.slice(0, 4)).toEqual(['2001-01-04', '2001-01-06', '2001-01-08', '2001-01-11'])
    // Semaine 1 : 1 faite, 2 restantes ; puis 3 par semaine jusqu'à la 8e.
    expect(all.map((s) => s.week).slice(0, 4)).toEqual([1, 1, 1, 2])
    expect(dates).toHaveLength(3 + 21)
    expect(new Set(dates).size).toBe(dates.length)
  })

  it('aucune réponse changée ne ramène à la semaine 1 : matériel, objectif, durée, zone sensible, 4 séances, date de reprise', async () => {
    await saveWithoutCalibration(db, profile, MONDAY)
    const before = (await loadPlan(db, MONDAY))!
    // Semaine 3 entamée : 5 séances faites sur 2 par semaine.
    for (const s of before.upcoming.slice(0, 5)) await db.plannedSessions.update(s.id, { status: 'done' })
    const today = before.upcoming[5].date
    const weeks = async () => (await loadPlan(db, today))!.upcoming.map((s) => s.week)
    const answers = [
      { equipment: ['machine', 'poulie', 'halteres', 'cardio'] as Profile['equipment'] },
      { goal: 'perte' as const },
      { sessionMinutes: 30 as const },
      { sessionMinutes: 60 as const },
      { constraints: ['genoux'] as Profile['constraints'] },
    ]
    let current = profile
    for (const answer of answers) {
      current = { ...current, ...answer }
      await saveProfile(db, current, today)
      const plan = (await loadPlan(db, today))!
      expect(plan.program.id).toBe(before.program.id)
      expect(plan.upcoming).toEqual(before.upcoming.slice(5))
      expect(plan.upcoming[0].week).toBe(3)
    }
    const { program } = (await loadPlan(db, today))!
    expect(program.templates.flatMap((t) => t.exercises).some((e) => EXERCISE_BY_ID.get(e.exerciseId)!.contraindications.includes('genoux'))).toBe(false)

    // 4 séances : l'organisation passe en haut/bas, la semaine 3 continue.
    current = { ...current, trainingDays: [0, 1, 3, 4] }
    await saveProfile(db, current, today)
    const split = (await loadPlan(db, today))!
    expect(split.program.id).toBe(before.program.id)
    expect(split.program.templates.map((t) => t.key)).toEqual(['haut-a', 'bas-a', 'haut-b', 'bas-b'])
    expect(await weeks()).toEqual([3, 3, 3, ...[4, 5, 6, 7, 8].flatMap((w) => [w, w, w, w])])
    expect(split.upcoming.slice(0, 4).map((s) => s.templateKey)).toEqual(['haut-a', 'bas-a', 'haut-b', 'bas-b'])
    // Et retour à 2 séances.
    current = { ...current, trainingDays: [0, 3] }
    await saveProfile(db, current, today)
    expect((await loadPlan(db, today))!.program.templates.map((t) => t.key)).toEqual(['corps-a', 'corps-b'])
    expect(await weeks()).toEqual([3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8])

    // Date de reprise : les séances restantes partent de là, toujours en semaine 3.
    await saveProfile(db, current, today, '2001-03-05')
    const resumed = (await loadPlan(db, today))!
    expect(resumed.program.id).toBe(before.program.id)
    expect(resumed.upcoming[0]).toMatchObject({ date: '2001-03-05', week: 3 })
    expect(await db.programs.count()).toBe(1)
  })

  it('propose les poids libres après 16 séances', async () => {
    await saveWithoutCalibration(db, profile, MONDAY)
    expect((await loadPlan(db, MONDAY))!.program.guided).toBe(true)
    const done = { date: MONDAY, name: '', templateKey: '', express: false, startedAt: 0, endedAt: 1, exercises: [] }
    await db.sessions.bulkAdd(Array.from({ length: 16 }, () => ({ ...done })))
    await createProgram(db, profile, '2001-03-01', '2001-03-01')
    expect((await loadPlan(db, '2001-03-01'))!.program.guided).toBe(false)
  })

  it('retire les exercices avec pareur d’un programme existant sans toucher au reste', async () => {
    await saveWithoutCalibration(db, profile, MONDAY)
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
    await saveWithoutCalibration(db, profile, MONDAY)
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
    await saveWithoutCalibration(db, profile, MONDAY)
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

describe('séances de calibrage du programme', () => {
  let db: AppDatabase
  beforeEach(() => {
    db = new AppDatabase('test-calibrage')
  })
  afterEach(() => db.delete())

  const next = async (today: string) => {
    const plan = (await loadPlan(db, today))!
    return [...plan.missed, ...plan.upcoming]
  }

  it('ouvrent un nouveau programme sans retirer de séance normale', async () => {
    await saveProfile(db, profile, MONDAY, '2001-01-08')
    const [first, ...rest] = await next(MONDAY)
    expect(first).toMatchObject({ date: '2001-01-08', week: 1, calibration: { part: 1, parts: 1 } })
    expect(rest).toHaveLength(16)
    expect(rest[0].date).toBe('2001-01-11')
    expect(rest.every((s) => !s.calibration)).toBe(true)
  })

  it('s’ajoutent à un programme déjà en place, une seule fois, sans rien perdre', async () => {
    await saveWithoutCalibration(db, { ...profile, sessionMinutes: 30 }, MONDAY)
    const { program } = (await loadPlan(db, MONDAY))!
    const known = program.templates[0].exercises[0].exerciseId
    await db.loads.add({ id: known, weightKg: 30, date: MONDAY, at: 1 })
    await db.programs.where('id').equals(program.id).modify((row) => { delete row.calibrated })
    const before = await next(MONDAY)

    // Ouverte le mercredi : la séance de lundi, manquée, suit le calibrage.
    await addCalibration(db, '2001-01-03')
    await addCalibration(db, '2001-01-03')
    const after = await next('2001-01-03')
    expect(after.slice(0, 3).map((s) => [s.date, s.calibration?.part])).toEqual([['2001-01-04', 1], ['2001-01-08', undefined], ['2001-01-11', undefined]])
    expect(after.flatMap((s) => s.calibration?.exerciseIds ?? [])).not.toContain(known)
    expect(after.filter((s) => !s.calibration).map((s) => [s.id, s.week])).toEqual(before.map((s) => [s.id, s.week]))
    expect(await db.loads.count()).toBe(1)
    expect(await db.profile.get(1)).toMatchObject({ trainingDays: [0, 3], sessionMinutes: 30 })
  })

  it('laissent leur place si on les passe', async () => {
    await saveProfile(db, profile, MONDAY)
    await skipCalibration(db)
    const plan = await next(MONDAY)
    expect(plan).toHaveLength(16)
    expect(plan[0]).toMatchObject({ date: MONDAY, templateKey: 'corps-a' })
    await addCalibration(db, MONDAY)
    expect(await next(MONDAY)).toEqual(plan)
  })

  it('ne reviennent pas quand les charges sont connues', async () => {
    await saveProfile(db, profile, MONDAY)
    const [{ calibration }] = await next(MONDAY)
    await db.loads.bulkPut(calibration!.exerciseIds.map((id) => ({ id, weightKg: 20, date: MONDAY, at: 1 })))
    await createProgram(db, profile, MONDAY, MONDAY)
    expect((await next(MONDAY)).some((s) => s.calibration)).toBe(false)
  })
})

describe('programme suivant sur mesure', () => {
  let db: AppDatabase
  beforeEach(() => {
    db = new AppDatabase('test-suite')
  })
  afterEach(() => db.delete())

  /** Fait toutes les séances prévues : la presse à cuisses reste à 80 kg, le reste monte. */
  async function trainAll() {
    await saveWithoutCalibration(db, profile, MONDAY)
    const plan = (await loadPlan(db, MONDAY))!
    for (const [i, planned] of plan.upcoming.entries()) {
      const template = plan.program.templates.find((t) => t.key === planned.templateKey)!
      const startedAt = Date.parse(planned.date)
      await db.sessions.add({
        date: planned.date, name: template.name, templateKey: template.key, express: false, startedAt, endedAt: startedAt + 50 * 60_000,
        plannedSessionId: planned.id,
        exercises: template.exercises.map(({ exerciseId, slot, sets, range, restSeconds }) => ({
          exerciseId, slot, sets, range, restSeconds,
          done: Array.from({ length: sets }, (_, n) => ({
            ...(exerciseId === 'presse-cuisses' ? { weightKg: 80, reps: 10 } : exerciseId === 'traction-assistee' ? { weightKg: 60 - i, reps: 8 } : exerciseId === 'planche' ? { reps: 20 + i } : exerciseId === 'dead-bug' ? { reps: 5 + Math.floor(i / 2) } : { weightKg: 30 + i, reps: 10 }),
            at: startedAt + n * 160_000,
          })),
        })),
      })
      await db.plannedSessions.update(planned.id, { status: 'done' })
    }
    return plan
  }

  it('part de l’historique, sans calibrage, et s’écrit au journal', async () => {
    const before = await trainAll()
    const today = '2001-02-26'
    expect((await loadPlan(db, today))!.upcoming).toEqual([])
    const preview = (await planNext(db, today))!
    expect(preview.changed).toHaveLength(1)
    expect(preview.changed[0]).toContain('« Presse à cuisses » : 0 % de force sur tes 8 dernières séances, ça ne bouge plus.')

    await createNextProgram(db, today, false, 5)
    const plan = (await loadPlan(db, today))!
    expect(plan.program.id).not.toBe(before.program.id)
    expect(plan.program).toMatchObject({ startDate: today, calibrated: true, minutes: 60 })
    expect(plan.upcoming).toHaveLength(16)
    expect(plan.upcoming[0]).toMatchObject({ date: today, week: 1 })
    expect(plan.upcoming.some((s) => s.calibration)).toBe(false)
    const ids = (templates: typeof plan.program.templates) => templates.flatMap((t) => t.exercises.map((e) => e.exerciseId))
    expect(ids(plan.program.templates)).not.toContain('presse-cuisses')
    expect(ids(plan.program.templates).filter((id) => !ids(before.program.templates).includes(id))).toHaveLength(1)
    expect(await db.decisions.toArray()).toMatchObject([{ adviceId: 'programme', choice: 'applied', date: today, at: 5, label: preview.label }])
    expect(preview.label).toMatch(/^Programme suivant : 11 exercices gardés, 1 changé \(Presse à cuisses → /)
  })

  it('adopte les jours réels, ou garde ceux du questionnaire', async () => {
    await trainAll()
    // Les 6 dernières séances ont eu lieu le mardi et le vendredi.
    const last = (await db.sessions.orderBy('date').toArray()).slice(-6)
    for (const s of last) await db.sessions.update(s.id, { date: new Date(Date.parse(s.date) + 86_400_000).toISOString().slice(0, 10) })
    const today = '2001-02-26'
    expect((await planNext(db, today))!.days).toMatchObject({ days: [1, 4], applied: true })
    await createNextProgram(db, today, true)
    expect((await db.profile.get(1))!.trainingDays).toEqual([0, 3])
    await createNextProgram(db, today)
    const plan = (await loadPlan(db, today))!
    expect(plan.profile.trainingDays).toEqual([1, 4])
    expect(plan.upcoming[0].date).toBe('2001-02-27')
  })
})
