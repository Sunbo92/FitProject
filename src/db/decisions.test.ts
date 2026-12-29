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

  const sets = async (db: AppDatabase, exerciseId: string) =>
    (await loadPlan(db, TODAY))!.program.templates.flatMap((t) => t.exercises).find((e) => e.exerciseId === exerciseId)?.sets

  it('série en plus et remplacement : les séances types changent, le programme et son calendrier restent', async () => {
    const db = await open('volume')
    const before = (await loadPlan(db, TODAY))!
    const extra: Advice & { action: ApplicableAction } = { id: 'retard', title: '', text: '', action: { type: 'extra-set', group: 'pectoraux' } }
    expect(await applyAdvice(db, extra, TODAY)).toBe('Développé à la machine passe de 3 à 4 séries')
    const swap: Advice & { action: ApplicableAction } = { id: 'remplace', title: '', text: '', action: { type: 'swap', from: 'chest-press', to: 'pompes-inclinees' } }
    await applyAdvice(db, swap, TODAY)
    const plan = (await loadPlan(db, TODAY))!
    expect(plan.program.id).toBe(before.program.id)
    expect(plan.upcoming.map((s) => s.date)).toEqual(before.upcoming.map((s) => s.date))
    expect(await sets(db, 'chest-press')).toBeUndefined()
    expect(await sets(db, 'pompes-inclinees')).toBe(4)
    expect((await db.decisions.toArray()).map((d) => d.adviceId)).toEqual(['retard', 'remplace'])
    await expect(applyAdvice(db, extra, TODAY)).rejects.toThrow()

    // Un programme recalculé garde ces réglages.
    await applyAdvice(db, advice({ type: 'days', days: [0, 2] }), TODAY)
    expect((await loadPlan(db, TODAY))!.program.id).not.toBe(before.program.id)
    expect(await sets(db, 'pompes-inclinees')).toBe(4)
    expect(canApply(undefined)).toBe(false)
  })

  it('fin de bloc : le boss terminé, le coach dose les séries et le note pour le bilan', async () => {
    const db = await open('bloc')
    const day = 86_400_000
    const work = (at: number, exerciseId: string, weightKg: number, boss = false) => ({
      date: TODAY, name: '', templateKey: '', express: false, startedAt: at, ...(!boss && { endedAt: at + 40 * 60_000 }), ...(boss && { boss }),
      exercises: [{ exerciseId, slot: 'pectoraux' as const, sets: 3, range: [8, 12] as [number, number], restSeconds: 120, done: [{ weightKg, reps: 10, at }] }],
    })
    await db.sessions.bulkAdd([
      ...[0, 2, 4, 6].map((n) => work(n * day, 'chest-press', 40 + 5 * n)),
      ...[1, 3, 5, 7].map((n) => work(n * day, 'rowing-machine', 40)),
    ])
    const boss = await db.sessions.add(work(8 * day, 'chest-press', 75, true))
    await finishSession(db, boss, 8 * day + 1000, {})
    expect(await sets(db, 'rowing-machine')).toBe(4)
    expect(await db.decisions.toArray()).toMatchObject([{ adviceId: 'retard', choice: 'applied', auto: true, at: 8 * day + 1000 }])
    expect((await db.programs.orderBy('id').last())!.tuning).toEqual([{ type: 'sets', group: 'dos', delta: 1 }])
    // Terminer deux fois ne règle pas deux fois.
    await finishSession(db, boss, 8 * day + 2000, {})
    expect(await db.decisions.count()).toBe(1)
  })

  it('le journal suit la sauvegarde', async () => {
    const db = await open('source')
    await postponeAdvice(db, advice({ type: 'days', days: [0, 2] }), TODAY)
    const target = await open('cible')
    await importBackup(target, await readBackup(target, JSON.stringify(await exportBackup(db, TODAY))))
    expect(await target.decisions.toArray()).toMatchObject([{ choice: 'later', label: 'Un rythme qui te ressemble' }])
  })
})
