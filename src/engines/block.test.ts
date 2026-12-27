import { describe, expect, it } from 'vitest'
import { EXERCISE_BY_ID } from '../data/exercises'
import { blockReport, nextBlockSettings } from './block'
import type { Workout } from './workout'

const session = (date: string, weightKg: number, boss = false): Workout => {
  const at = Date.parse(date)
  return {
    date, name: '', templateKey: '', express: false, ...(boss && { boss }), startedAt: at, endedAt: at + 1,
    exercises: [{ exerciseId: 'presse-cuisses', slot: 'cuisses', sets: 1, range: [10, 15], restSeconds: 90, done: [{ weightKg, reps: 12, at }] }],
  }
}

describe('bilan de fin de bloc', () => {
  const sessions = [session('2027-01-06', 40), session('2027-01-28', 45, true), session('2027-02-03', 45), session('2027-02-25', 55, true)]
  const measures = [{ date: '2027-01-05', weightKg: 72 }, { date: '2027-01-27', weightKg: 71 }, { date: '2027-02-24', weightKg: 69.5 }]
  const report = (index: number) => blockReport(sessions, measures, sessions[index].startedAt, EXERCISE_BY_ID)!

  it('compare le premier bloc à son propre début', () => {
    expect(report(1)).toMatchObject({
      number: 1, sessions: 2, loads: [{ exerciseId: 'presse-cuisses', from: 40, to: 45 }], weightKg: { from: 72, to: 71 },
    })
    expect(report(1).previousSessions).toBeUndefined()
  })

  it('compare ensuite au bloc précédent', () => {
    expect(report(3)).toMatchObject({
      number: 2, sessions: 2, previousSessions: 2, loads: [{ from: 45, to: 55 }], weightKg: { from: 71, to: 69.5 },
    })
    expect(report(3).waistCm).toBeUndefined()
    expect(blockReport(sessions, measures, sessions[0].startedAt, EXERCISE_BY_ID)).toBeNull()
  })

  it('annonce la suite selon la place dans le programme', () => {
    const lines = (programOver: boolean) => nextBlockSettings({ report: report(3), programOver, weeklyGoal: 2, freeWeights: true }).join(' ')
    expect(lines(false)).toMatch(/Même programme.*Priorité du bloc : venir/)
    expect(lines(true)).toMatch(/Crée la suite.*poids libres/)
  })
})
