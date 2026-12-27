import { describe, expect, it } from 'vitest'
import { EXERCISE_BY_ID, EXERCISES } from '../data/exercises'
import { CONSTRAINTS, EQUIPMENT, MUSCLE_GROUPS, searchExercises } from './exercises'

describe('bibliothèque d’exercices', () => {
  it('compte au moins 60 exercices aux identifiants uniques', () => {
    expect(EXERCISES.length).toBeGreaterThanOrEqual(60)
    expect(EXERCISE_BY_ID.size).toBe(EXERCISES.length)
  })

  it.each(EXERCISES)('$id : fiche complète et remplacements valides', (exercise) => {
    expect(MUSCLE_GROUPS).toHaveProperty(exercise.group)
    expect(EQUIPMENT).toHaveProperty(exercise.equipment)
    expect(['reps', 'time']).toContain(exercise.measure)
    for (const text of [exercise.name, exercise.setup]) expect(text.length).toBeGreaterThan(3)
    for (const list of [exercise.primary, exercise.steps, exercise.cautions, exercise.mistakes]) {
      expect(list.length).toBeGreaterThan(0)
    }
    expect(exercise.substitutes.length).toBeGreaterThan(0)
    for (const id of exercise.substitutes) {
      expect(id).not.toBe(exercise.id)
      expect(EXERCISE_BY_ID.has(id), id).toBe(true)
      expect(EXERCISE_BY_ID.get(id)!.spotter, `${id} demande un pareur`).toBeUndefined()
    }
  })

  // Le moteur de programme (lot 2) remplace automatiquement les exercices contre-indiqués.
  it.each(EXERCISES)('$id : un remplaçant sûr pour chaque contre-indication', (exercise) => {
    for (const constraint of exercise.contraindications) {
      expect(CONSTRAINTS).toHaveProperty(constraint)
      const safe = exercise.substitutes.some((id) => !EXERCISE_BY_ID.get(id)!.contraindications.includes(constraint))
      expect(safe, constraint).toBe(true)
    }
  })
})

describe('recherche', () => {
  it('ignore les accents et la casse', () => {
    expect(searchExercises(EXERCISES, 'DEVELOPPE epaules', null).map((e) => e.id)).toContain('shoulder-press-machine')
  })

  it('combine le texte et le groupe', () => {
    const found = searchExercises(EXERCISES, 'poulie', 'dos')
    expect(found.length).toBeGreaterThan(0)
    expect(found.every((e) => e.group === 'dos')).toBe(true)
  })

  it('rend tout sans filtre et rien pour un mot inconnu', () => {
    expect(searchExercises(EXERCISES, '', null)).toHaveLength(EXERCISES.length)
    expect(searchExercises(EXERCISES, 'zzz', null)).toHaveLength(0)
  })
})
