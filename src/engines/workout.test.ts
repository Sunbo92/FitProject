import { describe, expect, it } from 'vitest'
import { EXERCISE_BY_ID } from '../data/exercises'
import { generateProgram } from './program'
import {
  durationSeconds,
  lastSettings,
  approachStep,
  lastSetIndex,
  logApproach,
  logSet,
  nextExercise,
  replaceExercise,
  startWorkout,
  stepBack,
  summarize,
  undoSet,
  victory,
  type SetLog,
} from './workout'

const program = generateProgram(
  { goal: 'forme', trainingDays: [0, 3], sessionMinutes: 60, equipment: ['machine', 'cardio', 'halteres'], constraints: [] },
  EXERCISE_BY_ID,
  '2001-01-01',
)
const template = program.templates[0]
const set = (weightKg: number, reps: number, at = 0): SetLog => ({ weightKg, reps, at })

describe('séance', () => {
  it('reprend la séance type, et la version express la raccourcit', () => {
    const full = startWorkout(template, '2001-01-01', 0, false)
    expect(full.exercises).toHaveLength(template.exercises.length)
    expect(full.cardio).toEqual(template.cardio)
    const express = startWorkout(template, '2001-01-01', 0, true)
    expect(express.exercises).toHaveLength(3)
    expect(express.exercises.every((e) => e.sets === 2)).toBe(true)
    expect(express.cardio).toBeUndefined()
  })

  it('lance le repos à chaque série, sauf après la toute dernière', () => {
    let workout = startWorkout(template, '2001-01-01', 0, true)
    workout = logSet(workout, 0, set(20, 10, 1000))
    expect(workout.rest).toEqual({ endsAt: 1000 + workout.exercises[0].restSeconds * 1000, seconds: workout.exercises[0].restSeconds })
    expect(undoSet(workout, 0)).toMatchObject({ exercises: [{ done: [] }, {}, {}] })
    for (const index of [0, 1, 1, 2, 2]) workout = logSet(workout, index, set(20, 10, 2000))
    expect(workout.rest).toBeUndefined()
    expect(nextExercise(workout.exercises)).toBeNull()
  })

  it('revient en arrière, en gardant le repos si aucune série n’est retirée', () => {
    const start = startWorkout(template, '2001-01-01', 0, true)
    const one = logSet(start, 0, set(20, 10, 1000))
    expect(stepBack(one, start)).toEqual({ ...start, undos: 1 })
    const skipped = { ...one, exercises: one.exercises.map((e, i) => (i === 1 ? { ...e, skipped: true } : e)) }
    expect(stepBack(skipped, one)).toEqual({ ...one, undos: 1 })
  })

  it('retrouve la dernière série validée, quel que soit l’ordre des exercices', () => {
    const start = startWorkout(template, '2001-01-01', 0, true)
    expect(lastSetIndex(start)).toBeNull()
    const workout = logSet(logSet(start, 1, set(20, 10, 1000)), 0, set(20, 10, 2000))
    expect(lastSetIndex(workout)).toBe(0)
    expect(lastSetIndex(undoSet(workout, 0))).toBe(1)
  })

  it('ne compte pas les séries d’approche, et n’en propose plus après une série chargée', () => {
    const start = startWorkout(template, '2001-01-01', 0, true)
    const one = logApproach(start, 0, 1, 1000)
    expect(approachStep(one, 0, 2)).toBe(1)
    expect(approachStep(one, 1, 2)).toBe(0)
    expect(one.exercises[0].done).toEqual([])
    expect(one.rest).toEqual({ endsAt: 61_000, seconds: 60 })
    expect(stepBack(one, start).rest).toBeUndefined()
    expect(approachStep(logApproach(start, 0, 2, 1000, false), 0, 2)).toBeNull()
    expect(approachStep(logSet(start, 0, set(20, 10)), 1, 2)).toBeNull()
  })

  it('passe à l’exercice suivant puis revient à ceux laissés de côté', () => {
    const { exercises } = startWorkout(template, '2001-01-01', 0, true)
    expect(nextExercise(exercises)).toBe(0)
    expect(nextExercise(exercises, 2)).toBe(0)
  })

  it('remplace un exercice en gardant les séries déjà faites', () => {
    const other = EXERCISE_BY_ID.get('goblet-squat')!
    const started = startWorkout(template, '2001-01-01', 0, false)
    const untouched = replaceExercise(started, 0, other, 'reps')
    expect(untouched.exercises).toHaveLength(started.exercises.length)
    expect(untouched.exercises[0]).toMatchObject({ exerciseId: 'goblet-squat', sets: 3, replacedId: started.exercises[0].exerciseId })
    const half = replaceExercise(logSet(started, 0, set(20, 10)), 0, other, 'reps')
    expect(half.exercises[0]).toMatchObject({ exerciseId: started.exercises[0].exerciseId, sets: 1 })
    expect(half.exercises[1]).toMatchObject({ exerciseId: 'goblet-squat', sets: 2, done: [] })
  })

  it('retrouve les derniers réglages notés, même effacés', () => {
    const workout = startWorkout(template, '2001-01-01', 0, true)
    const { exerciseId } = workout.exercises[0]
    const noted = (startedAt: number, settings?: string) => ({
      ...workout, startedAt, exercises: [{ ...workout.exercises[0], settings }],
    })
    expect(lastSettings([], exerciseId)).toBe('')
    expect(lastSettings([noted(1, 'siège 3'), noted(2, 'siège 4'), noted(3)], exerciseId)).toBe('siège 4')
    expect(lastSettings([noted(2, 'siège 4'), noted(4, '')], exerciseId)).toBe('')
  })

  it('signale records et progrès, jamais la première fois', () => {
    const history = [[set(40, 10), set(40, 10)], [set(30, 10), set(30, 10)]]
    expect(victory([set(50, 10)], 0, [])).toBeNull()
    expect(victory([set(42.5, 8)], 0, history)).toBe('record')
    expect(victory([set(40, 11)], 0, history)).toBe('record')
    expect(victory([set(35, 10)], 0, history)).toBe('progress')
    expect(victory([set(30, 10)], 0, history)).toBeNull()
    expect(victory([set(42.5, 8), set(42.5, 8)], 1, history)).toBe('progress')
    // Traction assistée : moins d'aide est un record.
    expect(victory([set(20, 8)], 0, [[set(25, 8)]], true)).toBe('record')
    expect(victory([set(30, 8)], 0, [[set(25, 8)]], true)).toBeNull()
  })

  it('résume la séance, sans compter le temps oublié à la fin', () => {
    const before = { ...logSet(startWorkout(template, '2001-01-01', 0, true), 0, set(20, 10)), endedAt: 1 }
    let workout = startWorkout(template, '2001-01-04', 1_000_000, true)
    workout = logSet(workout, 0, set(22.5, 10, 1_300_000))
    workout = logSet(workout, 0, set(25, 10, 1_600_000))
    expect(durationSeconds(workout, 9_000_000)).toBe(1200)
    const summary = summarize(workout, [before], 1_700_000)
    expect(summary).toMatchObject({ seconds: 700, sets: 2, volumeKg: 475 })
    expect(summary.records).toEqual([{ exerciseId: workout.exercises[0].exerciseId, set: set(25, 10, 1_600_000) }])
  })
})
