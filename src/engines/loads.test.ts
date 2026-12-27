import { describe, expect, it } from 'vitest'
import { EXERCISE_BY_ID } from '../data/exercises'
import { easier, loadFromKnown, nextTrial, startingLoad, type Trial } from './loads'

const exercise = (id: string) => EXERCISE_BY_ID.get(id)!
const press = exercise('chest-press')
const pull = exercise('traction-assistee')
const trials = (...list: [number, Trial['feeling']][]): Trial[] => list.map(([weightKg, feeling]) => ({ weightKg, feeling }))

describe('séries d’essai', () => {
  it('partent très léger, selon l’exercice et les crans', () => {
    expect(startingLoad(press, 70)).toBe(15)
    expect(startingLoad(exercise('presse-cuisses'), 70, 5)).toBe(30)
    expect(startingLoad(exercise('squat-barre'))).toBe(20)
    expect(startingLoad(exercise('dips-assistes'), 100)).toBe(60)
    expect(nextTrial(press, [], 5, 70)).toEqual({ next: 15 })
  })

  it('facile : 25 % de plus, au cran près, 4 essais au plus', () => {
    expect(nextTrial(press, trials([20, 'facile']), 5)).toEqual({ next: 25 })
    expect(nextTrial(press, trials([21, 'facile']), 7)).toEqual({ next: 28 })
    expect(nextTrial(press, trials([5, 'facile']), 5)).toEqual({ next: 10 })
    expect(nextTrial(press, trials([20, 'facile'], [25, 'facile'], [30, 'facile'], [40, 'facile']), 5)).toEqual({ found: { weightKg: 40, maxKg: 60 } })
  })

  it('correct : on garde ; dur : un cran en dessous', () => {
    expect(nextTrial(press, trials([30, 'correct']), 5)).toEqual({ found: { weightKg: 30, maxKg: 43 } })
    expect(nextTrial(press, trials([30, 'dur']), 5)).toEqual({ found: { weightKg: 25, maxKg: 40 } })
    // Jamais sous la plus petite charge.
    expect(nextTrial(press, trials([5, 'dur']), 5)).toMatchObject({ found: { weightKg: 5 } })
    expect(nextTrial(exercise('squat-barre'), trials([20, 'dur']), 2.5)).toMatchObject({ found: { weightKg: 20 } })
  })

  it('sur une machine d’assistance, le sens s’inverse', () => {
    expect(nextTrial(pull, trials([40, 'facile']), 5, 80)).toEqual({ next: 30 })
    expect(nextTrial(pull, trials([40, 'dur']), 5, 80)).toEqual({ found: { weightKg: 45, maxKg: 53 } })
    expect(nextTrial(pull, trials([0, 'facile']), 5, 80)).toMatchObject({ found: { weightKg: 0 } })
  })
})

describe('charge connue', () => {
  it('garde de la réserve, sur un cran qui existe', () => {
    expect(loadFromKnown(press, { weightKg: 40, reps: 10 }, 5)).toEqual({ weightKg: 35, maxKg: 53 })
    expect(loadFromKnown(press, { weightKg: 60, reps: 1 }, 5)).toEqual({ weightKg: 40, maxKg: 60 })
    expect(loadFromKnown(press, { weightKg: 20, reps: 25 }, 5)).toEqual({ weightKg: 20, maxKg: 30 })
    expect(loadFromKnown(press, { weightKg: 5, reps: 3 }, 5)).toMatchObject({ weightKg: 5 })
    expect(loadFromKnown(pull, { weightKg: 20, reps: 8 }, 5, 80)).toEqual({ weightKg: 30, maxKg: 76 })
  })
})

it('allège par crans entiers, sauf si un cran est une trop grosse baisse', () => {
  expect(easier(press, 49, 7)).toBe(42)
  expect(easier(press, 10, 5)).toBe(10)
  expect(easier(pull, 40, 5)).toBe(45)
})
