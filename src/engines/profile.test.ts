import { describe, expect, it } from 'vitest'
import { canTrainWith, checkBody, sameTraining, type TrainingSettings } from './profile'

const settings: TrainingSettings = {
  goal: 'forme',
  trainingDays: [0, 3],
  sessionMinutes: 45,
  equipment: ['machine', 'poulie'],
  constraints: [],
}

describe('profil', () => {
  it('signale les valeurs peu plausibles ou absentes', () => {
    expect(checkBody({ birthYear: 1980, heightCm: 170, weightKg: 70.5 }, 2020)).toEqual({})
    expect(Object.keys(checkBody({ birthYear: 2015, heightCm: 1.7, weightKg: NaN }, 2020))).toEqual([
      'birthYear',
      'heightCm',
      'weightKg',
    ])
  })
  it('exige de quoi travailler le dos', () => {
    expect(canTrainWith(['halteres'])).toBe(true)
    expect(canTrainWith(['barre', 'cardio'])).toBe(false)
  })
  it('ne voit un changement que si l’entraînement change', () => {
    expect(sameTraining(settings, { ...settings, equipment: ['poulie', 'machine'] })).toBe(true)
    expect(sameTraining(settings, { ...settings, trainingDays: [0, 4] })).toBe(false)
  })
})
