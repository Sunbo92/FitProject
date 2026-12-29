import { describe, expect, it } from 'vitest'
import { EXERCISE_BY_ID } from '../data/exercises'
import { generateProgram } from './program'
import { addSet, isTuned, MAX_SETS, removeSet, retune, swapExercise, type Tuned } from './volume'

const settings = { goal: 'perte', trainingDays: [0, 2, 4], sessionMinutes: 60, equipment: ['machine', 'poulie', 'halteres', 'cardio'], constraints: [] } as const
const { templates } = generateProgram({ ...settings, trainingDays: [...settings.trainingDays], equipment: [...settings.equipment], constraints: [] }, EXERCISE_BY_ID, '2001-01-01')
const sets = (list: typeof templates, id: string) => list.flatMap((t) => t.exercises).find((e) => e.exerciseId === id)?.sets
const room = { planned: 60, real: 50 }

describe('volume par muscle', () => {
  it('ajoute une série par séance au premier exercice du groupe, et le dit', () => {
    const result = addSet(templates, 'dos', EXERCISE_BY_ID, room) as Tuned
    expect(result.changes).toEqual(['Rowing machine poitrine appuyée passe de 3 à 4 séries', 'Tirage vertical à la poulie passe de 3 à 4 séries'])
    expect(sets(result.templates, 'rowing-machine')).toBe(4)
    expect(sets(result.templates, 'reverse-pec-deck')).toBe(sets(templates, 'reverse-pec-deck'))
    expect(result.templates[0].estimatedMinutes).toBeGreaterThan(templates[0].estimatedMinutes)
    expect(sets(templates, 'rowing-machine')).toBe(3)
  })

  it('n’ajoute rien quand les séances durent déjà trop longtemps', () => {
    expect(addSet(templates, 'dos', EXERCISE_BY_ID, { planned: 60, real: 64 })).toEqual({ refused: 'time' })
    expect(isTuned(addSet(templates, 'dos', EXERCISE_BY_ID, { planned: 60, real: 62 }))).toBe(true)
  })

  it(`s’arrête à ${MAX_SETS} séries`, () => {
    const once = addSet(templates, 'pectoraux', EXERCISE_BY_ID, room) as Tuned
    expect(sets(once.templates, 'chest-press')).toBe(4)
    expect(addSet(once.templates, 'pectoraux', EXERCISE_BY_ID, room)).toEqual({ refused: 'limit' })
    expect(addSet(templates, 'cardio', EXERCISE_BY_ID, room)).toEqual({ refused: 'none' })
  })

  it('retire une série au groupe trop dur, jamais sous 2', () => {
    const once = removeSet(templates, 'pectoraux', EXERCISE_BY_ID) as Tuned
    expect(once.changes).toEqual(['Développé à la machine passe de 3 à 2 séries'])
    expect(removeSet(once.templates, 'pectoraux', EXERCISE_BY_ID)).toEqual({ refused: 'limit' })
  })

  it('remplace un exercice dans les séances types', () => {
    const result = swapExercise(templates, 'chest-press', 'pompes-inclinees', EXERCISE_BY_ID) as Tuned
    expect(sets(result.templates, 'chest-press')).toBeUndefined()
    expect(sets(result.templates, 'pompes-inclinees')).toBe(3)
    expect(result.changes[0]).toContain('remplace « Développé à la machine »')
    expect(swapExercise(result.templates, 'chest-press', 'pompes-inclinees', EXERCISE_BY_ID)).toEqual({ refused: 'none' })
    expect(swapExercise(templates, 'chest-press', 'developpe-couche-halteres', EXERCISE_BY_ID)).toEqual({ refused: 'none' })
  })

  it('rejoue les réglages sur un programme recalculé et abandonne ceux qui ne tiennent plus', () => {
    const { templates: next, tuning } = retune(
      templates,
      [{ type: 'swap', from: 'chest-press', to: 'pompes-inclinees' }, { type: 'sets', group: 'bras', delta: -1 }, { type: 'swap', from: 'inconnu', to: 'planche' }],
      EXERCISE_BY_ID,
      60,
    )
    expect(sets(next, 'pompes-inclinees')).toBe(3)
    expect(sets(next, 'triceps-poulie')).toBe(2)
    expect(tuning).toHaveLength(2)
  })
})
