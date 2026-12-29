import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { EXERCISE_BY_ID } from '../data/exercises'
import { advise, type AdviceId } from '../engines/advisor'
import { addDays, weekday } from '../engines/dates'
import { adaptiveNeeds } from '../engines/energy'
import type { Profile } from '../engines/profile'
import { adaptSet, prescribe } from '../engines/progression'
import { sessionLoad } from '../engines/recovery'
import { isAssisted, logSet, usesWeight } from '../engines/workout'
import { exportBackup, importBackup, readBackup } from './backup'
import { AppDatabase } from './db'
import { applyAdvice, canApply, postponeAdvice } from './decisions'
import { syncQuests } from './game'
import { finishCalibration, setStartingLoad } from './loads'
import { createNextProgram, loadPlan, PROFILE_ID, saveProfile } from './program'
import { loadRecovery } from './recovery'
import { latestWeight, saveMeasure } from './tracking'
import { finishedSessions, finishSession, startSession, updateSession } from './workout'

// Six mois avec tous les réglages du coach à la fois : conseils appliqués, fins de bloc, programmes suivants, calories.
// Chaque réglage est testé seul ailleurs ; ici on vérifie que leur cumul reste raisonnable et ne se contredit pas.

const DAYS = 182
const base: Profile = {
  id: 1, sex: 'femme', birthYear: 1970, heightCm: 170, weightKg: 80, goal: 'perte', trainingDays: [0, 2, 4], sessionMinutes: 60,
  equipment: ['machine', 'poulie', 'halteres', 'cardio'], constraints: [], food: { servings: 2, excluded: [] },
}

interface Person {
  name: string
  profile?: Partial<Profile>
  /** Vient ce jour prévu ? */
  comes: (day: number, draw: () => number) => boolean
  /** Durée réelle d'une série et de son repos, comparée au plan. */
  pace: number
}

const people: Person[] = [
  { name: 'assidu', comes: () => true, pace: 1 },
  { name: 'lent, 45 minutes', profile: { sessionMinutes: 45 }, comes: (_, draw) => draw() < 0.8, pace: 1.3 },
  { name: 'deux longues absences', comes: (day) => !(day > 45 && day < 70) && !(day > 110 && day < 145), pace: 1 },
]

/** Deux conseils affichés ensemble ne doivent pas tirer dans des sens opposés. */
const CLASHES: [AdviceId, AdviceId][] = [['fatigue', 'retard'], ['fatigue', 'rythme-plus'], ['fatigue', 'trop-dur']]

describe('six mois avec le coach', () => {
  it.each(people)('$name', async ({ name, profile: more, comes, pace }) => {
    const db = new AppDatabase(`months-${name}`)
    let state = 12345
    const draw = () => (state = (state * 48271) % 2147483647) / 2147483647
    const strength = new Map<string, number>()
    const maxOf = (id: string) => strength.get(id) ?? strength.set(id, 25 + draw() * 25).get(id)!
    const start = '2001-01-01'
    let programs = 1
    let offset = 0
    let offsetChange = start
    await saveProfile(db, { ...base, ...more }, start)

    for (let day = 0; day < DAYS; day++) {
      const today = addDays(start, day)
      const now = Date.parse(today)
      const profile = (await db.profile.get(PROFILE_ID))!
      if (weekday(today) === 0) await saveMeasure(db, today, { weightKg: Math.round((80 - day / 40 + draw() - 0.5) * 10) / 10 })
      await syncQuests(db, today)
      const [sessions, measures, decisions] = await Promise.all([db.sessions.toArray(), db.measures.toArray(), db.decisions.toArray()])

      const energy = adaptiveNeeds({
        sex: profile.sex, age: 31, heightCm: 170, weightKg: (await latestWeight(db))!, goal: profile.goal, today, steps: [],
        plannedSessions: profile.trainingDays.length, sessionDates: sessions.map((s) => s.date),
        weights: measures.flatMap((m) => (m.weightKg === undefined ? [] : [{ date: m.date, value: m.weightKg }])),
      })
      expect(energy.calories).toBeGreaterThanOrEqual(energy.basal - 5)
      if (energy.offset !== offset) {
        // Un réglage à la fois, et deux semaines pour en voir l'effet.
        if (offsetChange !== start) expect(today >= addDays(offsetChange, 14)).toBe(true)
        ;[offset, offsetChange] = [energy.offset, today]
      }

      let plan = (await loadPlan(db, today))!
      if (plan.missed.length + plan.upcoming.length === 0) {
        await createNextProgram(db, today)
        programs++
        plan = (await loadPlan(db, today))!
        expect((await db.profile.get(PROFILE_ID))!.trainingDays.length).toBeGreaterThanOrEqual(name === 'assidu' || name === 'deux longues absences' ? 3 : 2)
      }
      const exercises = plan.program.templates.flatMap((t) => t.exercises)
      expect(exercises.every((e) => e.sets >= 2 && e.sets <= 4 && !EXERCISE_BY_ID.get(e.exerciseId)!.spotter)).toBe(true)
      for (const t of plan.program.templates) {
        expect(t.exercises.length).toBeGreaterThanOrEqual(4)
        expect(t.estimatedMinutes).toBeLessThanOrEqual(profile.sessionMinutes + 6)
      }

      const due = plan.missed[0] ?? plan.upcoming[0]
      const shown = advise({
        today, goal: profile.goal, trainingDays: profile.trainingDays, sessionMinutes: profile.sessionMinutes, sessions, energy, decisions,
        weighIns: measures.map((m) => m.date), library: EXERCISE_BY_ID, templates: plan.program.templates, equipment: profile.equipment,
        programStart: plan.program.startDate, next: sessionLoad(due, await loadRecovery(db, today)),
      })
      const ids = shown.map((a) => a.id)
      for (const [one, other] of CLASHES) expect(ids.includes(one) && ids.includes(other)).toBe(false)
      if (name === 'deux longues absences') expect(ids).not.toContain('rythme-moins')
      const [advice] = shown
      if (advice && draw() < 0.4) {
        if (canApply(advice.action)) await applyAdvice(db, { ...advice, action: advice.action }, today, now - 1)
        else await postponeAdvice(db, advice, today)
      }

      if (!profile.trainingDays.includes(weekday(today)) || !comes(day, draw)) continue
      plan = (await loadPlan(db, today))!
      const next = plan.missed[0] ?? plan.upcoming[0]
      if (next.date > today) continue
      if (next.calibration) {
        for (const id of next.calibration.exerciseIds) {
          await setStartingLoad(db, id, { weightKg: Math.round((maxOf(id) * 0.7) / 2.5) * 2.5, maxKg: maxOf(id) }, today, now)
        }
        await finishCalibration(db, today, next.id)
        continue
      }
      const template = plan.program.templates.find((t) => t.key === next.templateKey)!
      const id = await startSession(db, template, today, now, false, draw() < 0.05 ? 'plat' : 'forme')
      const [previous, loads, started] = [await finishedSessions(db), await db.loads.toArray(), (await db.sessions.get(id))!]
      let at = now + 300_000
      let hard = 0
      for (const [index, entry] of started.exercises.entries()) {
        const exercise = EXERCISE_BY_ID.get(entry.exerciseId)!
        const target = prescribe(exercise, entry, { sessions: previous, date: today, deload: started.deload, bodyWeightKg: 80, loads })
        // Le boss se joue aux vraies charges, jamais sur une reprise.
        if (started.boss && usesWeight(exercise)) expect(target.kind).not.toBe('comeback')
        let current = entry
        let margin = Infinity
        for (let set = 0; set < entry.sets; set++) {
          const wanted = adaptSet(exercise, current, target)
          let reps = wanted.reps
          if (usesWeight(exercise) && !isAssisted(exercise.id) && wanted.weightKg) {
            const possible = Math.max(1, Math.floor(30 * (maxOf(exercise.id) / wanted.weightKg - 1) - set * 0.7 + draw() * 2 - 0.5))
            reps = Math.min(wanted.reps + 1, possible)
            margin = Math.min(margin, possible - reps)
          }
          at += (40 + entry.restSeconds) * 1000 * pace
          current = logSet({ ...started, exercises: [current] }, 0, { weightKg: wanted.weightKg, reps, at }).exercises[0]
        }
        const feeling = margin <= 0 ? 'dur' : margin < 4 ? 'correct' : 'facile'
        if (feeling === 'dur') hard++
        await updateSession(db, id, (w) => ({ ...w, exercises: w.exercises.map((e, i) => (i === index ? { ...current, feeling } : e)) }))
        strength.set(exercise.id, maxOf(exercise.id) + (90 - maxOf(exercise.id)) * 0.03)
        at += 60_000
      }
      await finishSession(db, id, at, { feeling: hard > 3 ? 'dur' : 'correct' })
    }

    expect(programs).toBeGreaterThanOrEqual(2)
    const today = addDays(start, DAYS)
    const copy = new AppDatabase(`months-${name}-copie`)
    await importBackup(copy, await readBackup(copy, JSON.stringify(await exportBackup(db, `${today}T10:00:00Z`))))
    expect(await loadPlan(copy, today)).toEqual(await loadPlan(db, today))
    expect(await copy.decisions.toArray()).toEqual(await db.decisions.toArray())
    await Promise.all([db.delete(), copy.delete()])
  }, 60_000)
})
