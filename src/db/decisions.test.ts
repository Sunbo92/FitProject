import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it } from 'vitest'
import type { Advice } from '../engines/advisor'
import type { Profile } from '../engines/profile'
import { exportBackup, importBackup, readBackup } from './backup'
import { AppDatabase } from './db'
import { weekday } from '../engines/dates'
import { applyAdvice, canApply, postponeAdvice, type ApplicableAction } from './decisions'
import { syncQuests } from './game'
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
  it('change les jours sans repartir de la semaine 1, et l’écrit au journal', async () => {
    const db = await open('days')
    await skipCalibration(db)
    const before = (await loadPlan(db, TODAY))!
    // Semaine 3 entamée : 7 séances faites sur 3 par semaine.
    for (const s of before.upcoming.slice(0, 7)) await db.plannedSessions.update(s.id, { status: 'done' })
    const today = before.upcoming[7].date
    await applyAdvice(db, advice({ type: 'days', days: [0, 2] }), today)
    const plan = (await loadPlan(db, today))!
    expect(plan.profile.trainingDays).toEqual([0, 2])
    expect(plan.program.id).toBe(before.program.id)
    // La semaine 3 se termine à 2 séances (1 faite, 1 restante), puis 2 par semaine jusqu'à la 8e.
    expect(plan.upcoming.map((s) => s.week)).toEqual([3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8])
    expect(plan.upcoming.every((s) => [0, 2].includes(weekday(s.date)))).toBe(true)
    expect(new Set(plan.upcoming.map((s) => s.date)).size).toBe(11)
    expect(plan.upcoming[0]).toMatchObject({ id: before.upcoming[7].id, templateKey: before.upcoming[7].templateKey })
    expect(plan.upcoming[1].templateKey).not.toBe(plan.upcoming[0].templateKey)
    // Une séance de plus par semaine : le programme continue aussi.
    await applyAdvice(db, advice({ type: 'days', days: [0, 2, 4] }), today)
    expect((await loadPlan(db, today))!.upcoming.map((s) => s.week)).toEqual([3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6, 7, 7, 7, 8, 8, 8])
    // Même en passant à 4 séances (haut/bas), le programme continue en semaine 3.
    await applyAdvice(db, advice({ type: 'days', days: [0, 1, 3, 4] }), today)
    const split = (await loadPlan(db, today))!
    expect(split.program.id).toBe(before.program.id)
    expect(split.upcoming[0].week).toBe(3)
    expect(split.program.templates).toHaveLength(4)
    await db.profile.update(PROFILE_ID, { trainingDays: [0, 2, 4] })
    await db.decisions.clear()
    await applyAdvice(db, advice({ type: 'days', days: [0, 2] }), today)
    expect(await db.decisions.toArray()).toMatchObject([
      { adviceId: 'rythme-moins', choice: 'applied', date: today, label: 'Jours de séance : lundi, mercredi, vendredi → lundi, mercredi' },
    ])
  })

  it('moins de séances : l’objectif de la semaine baisse aussi, sauf s’il est atteint', async () => {
    const db = await open('goal')
    await skipCalibration(db)
    await syncQuests(db, TODAY)
    const goal = async () => (await db.quests.filter((q) => q.type === 'semaine').first())!.target
    expect(await goal()).toBe(3)
    await applyAdvice(db, advice({ type: 'days', days: [0, 2] }), TODAY)
    await syncQuests(db, TODAY)
    expect(await goal()).toBe(2)
    // La séance d'aujourd'hui quitte le lundi si le lundi n'est plus choisi.
    await applyAdvice(db, advice({ type: 'days', days: [2, 4] }), TODAY)
    expect((await loadPlan(db, TODAY))!.upcoming.slice(0, 3).map((s) => weekday(s.date))).toEqual([2, 4, 2])
    for (const s of (await loadPlan(db, TODAY))!.upcoming.slice(0, 2)) await db.plannedSessions.update(s.id, { status: 'done' })
    await applyAdvice(db, advice({ type: 'days', days: [0, 2, 4] }), TODAY)
    expect(await goal()).toBe(2)
  })

  it('allonge la durée sans remplir la séance, qui déborderait encore : programme et calendrier restent', async () => {
    const db = await open('minutes')
    const before = (await loadPlan(db, TODAY))!
    const label = await applyAdvice(db, advice({ type: 'minutes', minutes: 60 }), TODAY)
    expect((await db.profile.get(PROFILE_ID))!.sessionMinutes).toBe(60)
    expect(label).toBe('Durée des séances : 45 → 60 min')
    const plan = (await loadPlan(db, TODAY))!
    expect(plan.program.id).toBe(before.program.id)
    expect(plan.upcoming).toEqual(before.upcoming)
    expect(plan.program.templates).toEqual(before.program.templates)
    expect(plan.program.minutes).toBe(60)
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

    // Des séances types refaites (matériel changé) gardent ces réglages.
    await saveProfile(db, { ...profile, equipment: ['machine', 'poulie', 'halteres', 'cardio'] }, TODAY)
    expect((await loadPlan(db, TODAY))!.program.id).toBe(before.program.id)
    expect(await sets(db, 'pompes-inclinees')).toBe(4)
    expect(await sets(db, 'chest-press')).toBeUndefined()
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
