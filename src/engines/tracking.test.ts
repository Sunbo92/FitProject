import { describe, expect, it } from 'vitest'
import { EXERCISE_BY_ID } from '../data/exercises'
import { attendance, exercisePoints, formatSet, measurePoints, readMeasures, record, trainedExercises, unitOf } from './tracking'
import type { Workout } from './workout'

const session = (date: string, exerciseId: string, sets: [number, number][], ended = true): Workout => {
  const at = Date.parse(date)
  return {
    date, name: '', templateKey: '', express: false, startedAt: at, ...(ended && { endedAt: at + 1 }),
    exercises: [{ exerciseId, slot: 'cuisses', sets: sets.length, range: [10, 15], restSeconds: 90, done: sets.map(([weightKg, reps]) => ({ weightKg, reps, at })) }],
  }
}
const press = EXERCISE_BY_ID.get('presse-cuisses')!

describe('suivi', () => {
  it('compte les séances par semaine, semaines vides comprises, depuis la première', () => {
    const sessions = [session('2027-01-06', press.id, [[40, 10]]), session('2027-01-22', press.id, [[40, 10]]), session('2027-01-23', press.id, [[40, 10]]), session('2027-01-24', press.id, [[40, 10]], false)]
    expect(attendance(sessions, '2027-01-24')).toEqual([
      { start: '2027-01-04', done: 1 },
      { start: '2027-01-11', done: 0 },
      { start: '2027-01-18', done: 2 },
    ])
    expect(attendance([], '2027-01-24')).toEqual([{ start: '2027-01-18', done: 0 }])
  })

  it('trace la meilleure série de chaque séance terminée et garde le premier record', () => {
    const sessions = [session('2027-01-13', press.id, [[45, 8], [40, 15]]), session('2027-01-06', press.id, [[40, 12]]), session('2027-01-20', press.id, [[45, 8]]), session('2027-01-27', press.id, [[90, 8]], false)]
    const points = exercisePoints(sessions, press)
    expect(points.map((p) => p.value)).toEqual([40, 45, 45])
    expect(record(points, 'kg')?.date).toBe('2027-01-13')
    expect(formatSet(points[1].best, 'kg')).toBe('45 kg × 8')
    expect(trainedExercises(sessions)).toEqual([press.id])
  })

  it('sur une machine assistée, moins d’aide est un record', () => {
    const exercise = EXERCISE_BY_ID.get('traction-assistee')!
    const points = exercisePoints([session('2027-01-06', exercise.id, [[40, 10]]), session('2027-01-13', exercise.id, [[35, 8]])], exercise)
    expect(unitOf(exercise)).toBe('aide')
    expect(record(points, 'aide')?.value).toBe(35)
  })

  it('lit les mesures saisies et refuse les valeurs impossibles', () => {
    expect(readMeasures({ weightKg: '70,46', waistCm: '', hipsCm: '5' })).toEqual({ values: { weightKg: 70.5 }, errors: { hipsCm: 'Entre 50 et 200 cm' } })
    expect(measurePoints([{ date: '2027-01-13', weightKg: 69 }, { date: '2027-01-06', weightKg: 70 }, { date: '2027-01-20', waistCm: 80 }], 'weightKg')).toEqual([
      { date: '2027-01-06', value: 70 },
      { date: '2027-01-13', value: 69 },
    ])
  })
})
