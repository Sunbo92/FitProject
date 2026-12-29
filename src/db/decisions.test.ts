import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import type { Advice } from '../engines/advisor'
import type { Profile } from '../engines/profile'
import { exportBackup, importBackup, readBackup } from './backup'
import { AppDatabase } from './db'
import { applyAdvice, canApply, postponeAdvice, type ApplicableAction } from './decisions'
import { loadPlan, PROFILE_ID, saveProfile, skipCalibration } from './program'
import { finishSession, startSession } from './workout'

const TODAY = '2001-01-01'
const profile: Profile = {
  id: PROFILE_ID, sex: 'femme', birthYear: 1980, heightCm: 170, weightKg: 70, goal: 'forme',
  trainingDays: [0, 2, 4], sessionMinutes: 45, equipment: ['machine', 'poulie', 'halteres', 'barre', 'cardio'], constraints: [],
  food: { servings: 2, excluded: [] },
}
const advice = (action: ApplicableAction): Advice & { action: ApplicableAction } =>
  ({ id: 'rythme-moins', title: 'Un rythme qui te ressemble', text: '', action })

const opened: AppDatabase[] = []
const open = async (name: string) => {
  const db = new AppDatabase(name)
  opened.push(db)
  await saveProfile(db, profile, TODAY)
  return db
}
afterEach(async () => {
  for (const db of opened.splice(0)) await db.delete()
})

describe('appliquer un conseil', () => {
  it('change les jours, recalcule le programme et l’écrit au journal', async () => {
    const db = await open('days')
    const before = (await loadPlan(db, TODAY))!
    await applyAdvice(db, advice({ type: 'days', days: [0, 2] }), TODAY)
    const plan = (await loadPlan(db, TODAY))!
    expect(plan.profile.trainingDays).toEqual([0, 2])
    expect(plan.program.id).not.toBe(before.program.id)
    expect(plan.upcoming.every((s) => s.programId === plan.program.id)).toBe(true)
    expect(await db.decisions.toArray()).toMatchObject([
      { adviceId: 'rythme-moins', choice: 'applied', date: TODAY, label: 'Jours de séance : lundi, mercredi, vendredi → lundi, mercredi' },
    ])
  })

  it('change la durée', async () => {
    const db = await open('minutes')
    const label = await applyAdvice(db, advice({ type: 'minutes', minutes: 60 }), TODAY)
    expect((await db.profile.get(PROFILE_ID))!.sessionMinutes).toBe(60)
    expect(label).toBe('Durée des séances : 45 → 60 min')
  })

  it('change le repos sans toucher au programme', async () => {
    const db = await open('rest')
    const programs = await db.programs.count()
    await applyAdvice(db, advice({ type: 'rest', adjust: 30 }), TODAY)
    expect((await db.profile.get(PROFILE_ID))!.restAdjust).toBe(30)
    expect(await db.programs.count()).toBe(programs)
  })

  it('« alléger » : la prochaine séance lancée est allégée, pas la suivante', async () => {
    const db = await open('lighter')
    await skipCalibration(db)
    const fatigue: Advice & { action: ApplicableAction } = { id: 'fatigue', title: '', text: '', action: { type: 'lighter' } }
    const programs = await db.programs.count()
    expect(await applyAdvice(db, fatigue, TODAY, 1000)).toContain('Prochaine séance allégée')
    expect(await db.programs.count()).toBe(programs)
    const [template] = (await loadPlan(db, TODAY))!.program.templates
    const first = await startSession(db, template, TODAY, 2000)
    expect((await db.sessions.get(first))!.deload).toBe(true)
    expect((await db.sessions.get(first))!.exercises[0].sets).toBe(template.exercises[0].sets - 1)
    await finishSession(db, first, 3000, {})
    const second = await startSession(db, template, TODAY, 4000)
    expect((await db.sessions.get(second))!.deload).toBeUndefined()
  })

  it('laisse les autres actions à plus tard', () => {
    expect(canApply({ type: 'extra-set', group: 'jambes' })).toBe(false)
    expect(canApply(undefined)).toBe(false)
  })

  it('le journal suit la sauvegarde', async () => {
    const db = await open('source')
    await postponeAdvice(db, advice({ type: 'days', days: [0, 2] }), TODAY)
    const target = await open('cible')
    await importBackup(target, await readBackup(target, JSON.stringify(await exportBackup(db, TODAY))))
    expect(await target.decisions.toArray()).toMatchObject([{ choice: 'later', label: 'Un rythme qui te ressemble' }])
  })
})
