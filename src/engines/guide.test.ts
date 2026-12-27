import { describe, expect, it } from 'vitest'
import { EXERCISE_BY_ID } from '../data/exercises'
import { calibrationReason, loadInstruction, setInstruction, warmupInstruction } from './guide'
import type { Target } from './progression'

const exercise = (id: string) => EXERCISE_BY_ID.get(id)!
const target: Target = { kind: 'hold', weightKg: 45, reps: [10], message: '' }

describe('consignes', () => {
  it('dit quoi prendre selon le matériel', () => {
    expect(loadInstruction(exercise('chest-press'), 22.5)).toBe('Règle la charge sur 22,5 kg')
    expect(loadInstruction(exercise('goblet-squat'), 6)).toBe('Prends un haltère de 6 kg')
    expect(loadInstruction(exercise('curl-halteres'), 4)).toBe('Prends deux haltères de 4 kg chacun')
    expect(loadInstruction(exercise('squat-barre'), 20)).toBe('Prends la barre à vide (20 kg)')
    expect(loadInstruction(exercise('squat-barre'), 25)).toBe('Mets 2,5 kg de chaque côté de la barre (25 kg avec la barre)')
    expect(loadInstruction(exercise('traction-assistee'), 40)).toBe('Règle l’aide sur 40 kg')
  })

  it('compte par côté ou en secondes quand il le faut', () => {
    expect(setInstruction(exercise('rowing-haltere'), { weightKg: 8, reps: 10 })).toBe('Prends un haltère de 8 kg et fais 10 répétitions de chaque côté.')
    expect(setInstruction(exercise('dead-bug'), { reps: 12 })).toBe('Fais 12 répétitions de chaque côté.')
    expect(setInstruction(exercise('planche'), { reps: 20 })).toBe('Touche « Chronométrer » et tiens 20 secondes.')
  })

  it('explique la charge suivante, aussi avec une assistance', () => {
    const set = { weightKg: 20, reps: 10, at: 0 }
    expect(calibrationReason(exercise('chest-press'), set, 25, 10)).toMatch('on monte')
    expect(calibrationReason(exercise('traction-assistee'), set, 25, 10)).toMatch('on baisse')
    expect(calibrationReason(exercise('chest-press'), { ...set, feeling: 'dur' }, 20, 10)).toMatch('limite')
    expect(calibrationReason(exercise('chest-press'), { ...set, reps: 5 }, 20, 10)).toMatch('ce que tu peux')
  })

  it('échauffe à la moitié de la charge, sauf la première fois', () => {
    expect(warmupInstruction(exercise('chest-press'), target, false)).toMatch('22,5 kg')
    expect(warmupInstruction(exercise('squat-barre'), { ...target, weightKg: 30 }, false)).toMatch('barre à vide')
    expect(warmupInstruction(exercise('traction-assistee'), target, false)).toMatch('60 kg')
    expect(warmupInstruction(exercise('chest-press'), target, true)).toMatch('sera légère')
  })
})
