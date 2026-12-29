import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { Profile } from '../engines/profile'
import { logSet } from '../engines/workout'
import { AppDatabase } from './db'
import { createProgram, loadPlan, saveProfile, skipCalibration } from './program'
import { activeSession, discardSession, finishSession, startSession, updateSession } from './workout'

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

describe('séance enregistrée', () => {
  let db: AppDatabase
  beforeEach(async () => {
    db = new AppDatabase('test-seance')
    await saveWithoutCalibration(db, profile, MONDAY)
  })
  afterEach(() => db.delete())

  it('« à plat » lance la séance allégée, les autres réponses suivent le plan', async () => {
    const [template] = (await loadPlan(db, MONDAY))!.program.templates
    const flat = await startSession(db, template, MONDAY, 0, false, 'plat')
    expect(await db.sessions.get(flat)).toMatchObject({ form: 'plat', deload: true })
    await discardSession(db, flat)
    const fine = (await db.sessions.get(await startSession(db, template, MONDAY, 0, false, 'moyen')))!
    expect(fine.form).toBe('moyen')
    expect(fine.deload).toBeUndefined()
  })

  it('garde les séries, puis coche la séance prévue à la fin', async () => {
    const plan = (await loadPlan(db, MONDAY))!
    const id = await startSession(db, plan.program.templates[0], MONDAY, 0)
    expect(await startSession(db, plan.program.templates[1], MONDAY, 0)).toBe(id)
    await updateSession(db, id, (w) => logSet(w, 0, { weightKg: 20, reps: 10, at: 1000 }))
    expect((await activeSession(db))!.exercises[0].done).toHaveLength(1)

    await finishSession(db, id, 2000, { feeling: 'correct' })
    expect(await activeSession(db)).toBeNull()
    const saved = (await db.sessions.get(id))!
    expect(saved).toMatchObject({ endedAt: 2000, feeling: 'correct' })
    expect(saved.rest).toBeUndefined()
    expect(await db.plannedSessions.get(saved.plannedSessionId!)).toMatchObject({ status: 'done', date: MONDAY })
    expect((await loadPlan(db, MONDAY))!.upcoming).toHaveLength(15)
  })

  it('applique le repos réglé dans le profil aux séances démarrées', async () => {
    const [template] = (await loadPlan(db, MONDAY))!.program.templates
    await db.profile.update(1, { restAdjust: -30 })
    const id = await startSession(db, template, MONDAY, 0)
    expect((await db.sessions.get(id))!.exercises.map((e) => e.restSeconds)).toEqual(template.exercises.map((e) => e.restSeconds - 30))
    // Le questionnaire ne l'efface pas.
    await saveWithoutCalibration(db, profile, MONDAY)
    expect((await db.profile.get(1))!.restAdjust).toBe(-30)
  })

  it('ne coche rien si la séance est annulée, et ne la compte pas', async () => {
    const plan = (await loadPlan(db, MONDAY))!
    const id = await startSession(db, plan.program.templates[0], MONDAY, 0)
    await createProgram(db, profile, MONDAY, MONDAY)
    await skipCalibration(db)
    expect((await db.programs.toArray()).at(-1)!.guided).toBe(true)
    await discardSession(db, id)
    expect((await loadPlan(db, MONDAY))!.upcoming).toHaveLength(16)
  })
})
