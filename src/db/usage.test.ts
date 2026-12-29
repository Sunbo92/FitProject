import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { EXERCISE_BY_ID } from '../data/exercises'
import { addDays, weekday } from '../engines/dates'
import { computeGame } from '../engines/game'
import type { Profile } from '../engines/profile'
import { prescribe, suggestSet } from '../engines/progression'
import { QUEST_XP } from '../engines/quests'
import { sessionAfter } from '../engines/schedule'
import { logSet } from '../engines/workout'
import { exportBackup, importBackup, readBackup } from './backup'
import { AppDatabase } from './db'
import { loadGame, markReportRead, syncQuests } from './game'
import { finishCalibration } from './loads'
import { createMenu } from './menu'
import { createNextProgram, loadPlan, postponeSession, saveProfile } from './program'
import { saveMeasure } from './tracking'
import { finishedSessions, finishSession, startSession, updateSession } from './workout'

// Usage irrégulier sur 14 semaines : séances manquées, reportées, express, en avance.
// Vérifie chaque jour ce que plusieurs écrans affichent ensemble.

const profile: Profile = {
  id: 1, sex: 'femme', birthYear: 1970, heightCm: 170, weightKg: 70,
  goal: 'perte', trainingDays: [0, 2, 4], sessionMinutes: 60,
  equipment: ['machine', 'poulie', 'halteres', 'cardio'], constraints: [], food: { servings: 2, excluded: [] },
}
const FEELINGS = ['facile', 'correct', 'dur'] as const

/** Tirages reproductibles. */
function draws(seed: number) {
  let state = seed
  return (max: number) => {
    state = (state * 48271) % 2147483647
    return state % max
  }
}

async function simulate(db: AppDatabase, seed: number) {
  const draw = draws(seed)
  let today = '2001-01-01'
  let xp = 0
  const game = async () => {
    await syncQuests(db, today)
    return loadGame(db, today)
  }
  await saveProfile(db, profile, today)
  for (let day = 0; day < 98; day++, today = addDays(today, 1)) {
    if (weekday(today) === 0) {
      await createMenu(db, today, today, { target: { calories: 700, protein: 50 }, excluded: [], seed: day })
      await saveMeasure(db, today, { weightKg: 70 - day / 50 })
    }
    if (weekday(today) === 6) await markReportRead(db, addDays(today, -6))
    const plan = (await loadPlan(db, today))!
    const pending = [...plan.missed, ...plan.upcoming]
    if (pending.length === 0) {
      await createNextProgram(db, today)
      const next = (await loadPlan(db, today))!
      expect(next.upcoming.length).toBeGreaterThanOrEqual(next.profile.trainingDays.length * 8 - 1)
      expect(next.upcoming.some((s) => s.calibration)).toBe(false)
      expect(next.program.templates.flatMap((t) => t.exercises).some((e) => EXERCISE_BY_ID.get(e.exerciseId)!.spotter)).toBe(false)
      continue
    }
    const due = plan.missed[0] ?? plan.upcoming[0]
    const wants = due.date <= today ? draw(10) < 6 : draw(12) === 0
    if (wants && due.calibration) {
      const before = computeGame(await game())
      await finishCalibration(db, today, due.id)
      expect((await db.plannedSessions.get(due.id))!).toMatchObject({ status: 'done', date: today })
      expect(computeGame(await loadGame(db, today)).weeks.at(-1)!.done).toBe((before.weeks.at(-1)?.start === addDays(today, -weekday(today)) ? before.weeks.at(-1)!.done : 0) + 1)
    } else if (wants) {
      const before = await game()
      const now = Date.parse(today)
      const express = draw(5) === 0
      const id = await startSession(db, plan.program.templates.find((t) => t.key === due.templateKey)!, today, now, express)
      const previous = await finishedSessions(db)
      const started = (await db.sessions.get(id))!
      for (const [index, entry] of started.exercises.entries()) {
        const exercise = EXERCISE_BY_ID.get(entry.exerciseId)!
        const target = prescribe(exercise, entry, { sessions: previous, date: today, deload: started.deload, bodyWeightKg: 70 })
        expect(target.weightKg ?? 0).toBeGreaterThanOrEqual(0)
        for (let set = 0; set < entry.sets; set++) {
          const current = (await db.sessions.get(id))!.exercises[index]
          const planned = suggestSet(current, target)
          await updateSession(db, id, (w) => logSet(w, index, { ...planned, reps: Math.max(1, planned.reps + draw(4) - 1), feeling: FEELINGS[draw(3)], at: now }))
        }
      }
      const running = (await db.sessions.get(id))!
      const announced = sessionAfter(pending, running, plan.profile.trainingDays)
      await finishSession(db, id, now + 3_600_000, { feeling: 'correct' })
      const after = (await loadPlan(db, today))!
      // La séance annoncée en fin de séance est bien celle qu'Aujourd'hui propose ensuite.
      const next = after.missed[0] ?? after.upcoming[0]
      expect(announced && { id: announced.id, date: announced.date }).toEqual(next && { id: next.id, date: next.date })
      // L'XP annoncée se retrouve ligne par ligne.
      const [was, is] = [computeGame(before), computeGame(await loadGame(db, today))]
      const quests = is.quests.filter((q, i) => q.done && !was.quests[i]?.done).reduce((sum, { quest }) => sum + QUEST_XP[quest.type], 0)
      expect(is.xp - was.xp).toBe(is.reports.at(-1)!.xp + quests)
    } else if (due.date <= today && draw(2) === 0) {
      await postponeSession(db, due.id, today)
    }
    const upcoming = (await loadPlan(db, today))!.upcoming.map((s) => s.date)
    expect(new Set(upcoming).size).toBe(upcoming.length)
    const current = computeGame(await game())
    expect(current.xp).toBeGreaterThanOrEqual(xp)
    xp = current.xp
  }
  return { today, xp }
}

describe('usage irrégulier', () => {
  it.each([7, 42, 2024])('reste cohérent pendant 14 semaines (tirage %i)', async (seed) => {
    const db = new AppDatabase(`usage-${seed}`)
    const { today, xp } = await simulate(db, seed)
    // Restaurée sur un autre téléphone, la sauvegarde redonne le même jeu et le même plan.
    const other = new AppDatabase(`usage-${seed}-copie`)
    await importBackup(other, await readBackup(other, JSON.stringify(await exportBackup(db, `${today}T10:00:00Z`))))
    expect(computeGame(await loadGame(other, today)).xp).toBeGreaterThanOrEqual(xp)
    expect(await loadPlan(other, today)).toEqual(await loadPlan(db, today))
    await Promise.all([db.delete(), other.delete()])
  }, 30_000)
})
