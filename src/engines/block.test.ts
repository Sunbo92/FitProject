import { describe, expect, it } from 'vitest'
import { EXERCISE_BY_ID } from '../data/exercises'
import { blockReport, blockTunings, nextBlockSettings } from './block'
import { generateProgram } from './program'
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
    const lines = (programOver: boolean, tunings: string[] = []) =>
      nextBlockSettings({ report: report(3), programOver, weeklyGoal: 2, freeWeights: true, tunings, sessions, library: EXERCISE_BY_ID }).join(' ')
    expect(lines(false)).toMatch(/Même programme.*Pas encore assez de recul.*2 séances en 4 semaines, pour 2 par semaine prévues : la priorité du prochain bloc, c’est de venir/)
    expect(lines(true)).toMatch(/suite sur mesure.*poids libres/)
    expect(lines(false, ['Dos en retard.'])).toMatch(/Même programme.*Dos en retard\. 2 séances/)
  })

  describe('dosage réévalué', () => {
    const { templates } = generateProgram(
      { goal: 'perte', trainingDays: [0, 2, 4], sessionMinutes: 60, equipment: ['machine', 'poulie', 'halteres', 'cardio'], constraints: [] },
      EXERCISE_BY_ID,
      '2027-01-01',
    )
    const DAY = 86_400_000
    const work = (day: number, exerciseId: string, weightKg: number, more: Partial<Workout['exercises'][number]> = {}): Workout => {
      const at = Date.parse('2027-01-01') + day * DAY
      return {
        date: new Date(at).toISOString().slice(0, 10), name: '', templateKey: '', express: false, startedAt: at, endedAt: at + 50 * 60_000,
        exercises: [{ exerciseId, slot: 'pectoraux', sets: 3, range: [8, 12], restSeconds: 120, done: [{ weightKg, reps: 10, at }], ...more }],
      }
    }
    const history = [
      ...[0, 7, 14, 21].map((day, i) => work(day, 'chest-press', 40 + 5 * i)),
      ...[2, 9, 16, 23].map((day) => work(day, 'rowing-machine', 40)),
      ...[4, 11, 18].map((day) => work(day, 'presse-cuisses', 80, { feeling: 'dur' })),
      ...[17, 20, 22].map((day) => work(day, 'elevations-laterales', 4, { replacedId: 'shoulder-press-machine' })),
    ]
    const tunings = (decisions: Parameters<typeof blockTunings>[0]['decisions'] = []) =>
      blockTunings({ today: '2027-01-25', sessions: history, library: EXERCISE_BY_ID, sessionMinutes: 60, templates, decisions })

    it('retire, ajoute et remplace, chaque fois avec les chiffres', () => {
      const { applied, templates: next } = tunings()
      expect(applied.map((a) => a.tuning)).toEqual([
        { type: 'sets', group: 'jambes', delta: -1 },
        { type: 'sets', group: 'dos', delta: 1 },
        { type: 'swap', from: 'shoulder-press-machine', to: 'elevations-laterales' },
      ])
      expect(applied[0].label).toMatch(/^Jambes et fessiers : exercices jugés durs 3 séances de suite\. Leg curl assis passe de 3 à 2 séries et Leg extension passe de 3 à 2 séries, pour mieux récupérer\.$/)
      expect(applied[1].label).toMatch(/^Dos en retard : \+0 % de force, contre \+\d+ % pour pectoraux\. Rowing machine poitrine appuyée passe de 3 à 4 séries/)
      expect(applied[2].label).toContain('3 fois de suite')
      const all = next.flatMap((t) => t.exercises)
      expect(all.find((e) => e.exerciseId === 'leg-curl-assis')!.sets).toBe(2)
      expect(all.find((e) => e.exerciseId === 'presse-cuisses')!.sets).toBe(3)
      expect(all.some((e) => e.exerciseId === 'shoulder-press-machine')).toBe(false)
    })

    it('ne retire rien à un groupe dur qui progresse, et rend une série retirée au groupe bien digéré', () => {
      const day = [0, 3, 7, 10, 14]
      const legs = (feeling: 'dur' | 'correct', step: number) => day.map((d, i) => work(d, 'presse-cuisses', 80 + step * i, { feeling }))
      const run = (sessions: Workout[], from = templates, sessionMinutes: 30 | 60 = 60) =>
        blockTunings({ today: '2027-01-25', sessions, library: EXERCISE_BY_ID, sessionMinutes, templates: from })
      expect(run(legs('dur', 5)).applied).toEqual([])
      const reduced = run(legs('dur', 0)).templates
      expect(reduced).not.toEqual(templates)
      expect(run(legs('dur', 5), reduced).applied).toEqual([])
      const back = run(legs('correct', 5), reduced)
      expect(back.applied[0].label).toContain('de 2 à 3 séries')
      expect(back.templates.flatMap((t) => t.exercises.map((e) => e.sets))).toEqual(templates.flatMap((t) => t.exercises.map((e) => e.sets)))
      expect(run(legs('correct', 5), reduced, 30).applied).toEqual([])
    })

    it('respecte un « plus tard » récent', () => {
      const later = [{ date: '2027-01-20', adviceId: 'retard' as const, choice: 'later' as const, label: '' }]
      expect(tunings(later).applied.map((a) => a.adviceId)).toEqual(['trop-dur', 'remplace'])
    })
  })
})
