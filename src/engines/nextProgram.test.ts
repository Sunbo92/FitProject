import { describe, expect, it } from 'vitest'
import { EXERCISE_BY_ID } from '../data/exercises'
import { addDays } from './dates'
import { planNextProgram, reviewExercise, type NextProgramInput } from './nextProgram'
import { GYM_EQUIPMENT, type TrainingSettings } from './profile'
import { generateProgram, type SessionTemplate } from './program'
import type { Workout } from './workout'

// Lundi.
const DAY_ONE = '2001-01-01'
const MINUTE = 60_000
const settings: TrainingSettings = { goal: 'perte', trainingDays: [0, 3], sessionMinutes: 60, equipment: [...GYM_EQUIPMENT], constraints: [] }
const { templates } = generateProgram(settings, EXERCISE_BY_ID, DAY_ONE)
const [a, b] = templates

interface Shape {
  /** Charge (ou secondes, ou répétitions) par exercice selon le rang de la séance ; 40 kg × 10 par défaut. */
  load?: (exerciseId: string, rank: number) => { weightKg?: number; reps: number } | 'skip' | { replacedBy: string }
  minutes?: number
  days?: number[]
}

/** 8 semaines de séances A puis B, aux jours donnés. */
function history({ load = () => ({ weightKg: 40, reps: 10 }), minutes = 55, days = [0, 3] }: Shape = {}): Workout[] {
  return Array.from({ length: 16 }, (_, i) => {
    const template: SessionTemplate = i % 2 ? b : a
    const day = Math.floor(i / 2) * 7 + days[i % 2]
    const startedAt = Date.parse(DAY_ONE) + day * 24 * 60 * MINUTE
    return {
      date: addDays(DAY_ONE, day), name: template.name, templateKey: template.key, express: false, startedAt, endedAt: startedAt + minutes * MINUTE,
      exercises: template.exercises.map(({ exerciseId, slot, sets, range, restSeconds }) => {
        const result = load(exerciseId, Math.floor(i / 2))
        const entry = { exerciseId, slot, sets, range, restSeconds }
        if (result === 'skip') return { ...entry, skipped: true, done: [] }
        const set = 'replacedBy' in result ? { reps: 4 + Math.floor(i / 2) } : result
        return {
          ...entry,
          ...('replacedBy' in result && { exerciseId: result.replacedBy, replacedId: exerciseId }),
          done: Array.from({ length: sets }, (_, n) => ({ ...set, at: startedAt + n * 160_000 })),
        }
      }),
    }
  })
}

const plan = (sessions: Workout[], more: Partial<NextProgramInput> = {}) =>
  planNextProgram({ settings, library: EXERCISE_BY_ID, today: addDays(DAY_ONE, 56), startDate: addDays(DAY_ONE, 56), guided: true, templates, sessions, ...more })
const idsOf = (list: SessionTemplate[]) => list.map((t) => t.exercises.map((e) => e.exerciseId))
const rising = (id: string, rank: number) =>
  EXERCISE_BY_ID.get(id)!.equipment === 'poids-du-corps' ? { reps: (id === 'planche' ? 20 : 6) + rank } : { weightKg: 40 + rank * 2.5, reps: 10 }

describe('bilan d’un exercice', () => {
  const press = EXERCISE_BY_ID.get('presse-cuisses')!
  it('juge sur les 8 dernières séances, à partir de 4', () => {
    expect(reviewExercise(history().slice(0, 6), press, [8, 12])).toMatchObject({ verdict: 'recul', sessions: 3 })
    expect(reviewExercise(history(), press, [8, 12])).toMatchObject({ verdict: 'stagne', sessions: 8, progress: 0 })
    expect(reviewExercise(history({ load: rising }), press, [8, 12]).verdict).toBe('progresse')
    expect(reviewExercise(history({ load: (_, rank) => ({ weightKg: 60 - rank * 2.5, reps: 10 }) }), press, [8, 12]).verdict).toBe('baisse')
  })

  it('sans charge, le haut de la fourchette tenu deux fois de suite est acquis', () => {
    const planche = EXERCISE_BY_ID.get('planche')!
    expect(reviewExercise(history({ load: () => ({ reps: 40 }) }), planche, [20, 40]).verdict).toBe('acquis')
    expect(reviewExercise(history({ load: (_, rank) => ({ reps: 20 + rank * 2 }) }), planche, [20, 40]).verdict).toBe('progresse')
  })
})

describe('programme suivant', () => {
  it('garde tout ce qui progresse, séries comprises', () => {
    const tuned = templates.map((t) => ({ ...t, exercises: t.exercises.map((e) => (e.exerciseId === 'chest-press' ? { ...e, sets: 4 } : e)) }))
    const next = plan(history({ load: rising }), { templates: tuned })
    expect(idsOf(next.program.templates)).toEqual(idsOf(templates))
    expect(next.program.templates[0].exercises.find((e) => e.exerciseId === 'chest-press')!.sets).toBe(4)
    expect(next.changed).toEqual([])
    expect(next.kept.join(' ')).toContain('« Presse à cuisses » : +36 % de force sur tes 8 dernières séances. Je le garde.')
    expect(next.label).toMatch(/gardés, 0 changé$/)
  })

  it('change ce qui stagne ou recule pour un exercice du même groupe, faisable seul, et dit pourquoi', () => {
    const next = plan(history({ load: (id, rank) => (id === 'presse-cuisses' ? { weightKg: 80, reps: 10 } : id === 'tirage-vertical' ? { weightKg: 50 - rank * 2.5, reps: 10 } : rising(id, rank)) }))
    const after = next.program.templates.flatMap((t) => t.exercises.map((e) => EXERCISE_BY_ID.get(e.exerciseId)!))
    expect(after.map((e) => e.id)).not.toContain('presse-cuisses')
    expect(after.map((e) => e.id)).not.toContain('tirage-vertical')
    expect(after.some((e) => e.spotter)).toBe(false)
    expect(next.program.templates.map((t) => t.key)).toEqual(['corps-a', 'corps-b'])
    expect(next.changed).toHaveLength(2)
    expect(next.changed[0]).toMatch(/^« Presse à cuisses » : 0 % de force sur tes 8 dernières séances, ça ne bouge plus\. « .+ » prend sa place/)
    expect(next.changed[1]).toMatch(/^« Tirage vertical .*» : −\d+ % de force sur tes 8 dernières séances, ça recule/)
    // Même groupe musculaire, même place dans la séance.
    const heir = next.program.templates[0].exercises.find((e) => e.slot === 'cuisses')!
    expect(EXERCISE_BY_ID.get(heir.exerciseId)!.group).toBe('jambes')
    expect(next.notes.join(' ')).toContain('je te guide à la première série')
  })

  it('ne change rien sans assez de séances pour juger', () => {
    const next = plan(history().slice(0, 6))
    expect(idsOf(next.program.templates)).toEqual(idsOf(templates))
    expect(next.kept).toHaveLength(1)
    expect(next.kept[0]).toMatch(/^Moins de 4 séances, pas assez pour juger : je garde « Presse à cuisses », .+ et « Dead bug »\.$/)
  })

  it('inscrit le remplacement fait à chaque séance et ne ramène jamais un exercice évité', () => {
    const next = plan(history({
      load: (id, rank) => (id === 'chest-press' ? { replacedBy: 'pompes-inclinees' } : id === 'leg-curl-assis' ? 'skip' : rising(id, rank)),
    }), { avoided: ['reverse-pec-deck'] })
    const after = next.program.templates.flat().flatMap((t) => t.exercises.map((e) => e.exerciseId))
    expect(after).toContain('pompes-inclinees')
    expect(after).not.toContain('chest-press')
    expect(after).not.toContain('leg-curl-assis')
    expect(next.kept.join(' ')).toContain('comme tu l’as fait 4 fois de suite')
    expect(next.changed.join(' ')).toMatch(/Leg curl assis » : tu l’as passé \d fois de suite/)
  })

  it('réduit le contenu quand les séances réelles débordent', () => {
    const next = plan(history({ load: rising, minutes: 75 }))
    const minutes = (list: SessionTemplate[]) => Math.max(...list.map((t) => t.estimatedMinutes))
    expect(minutes(next.program.templates)).toBeLessThan(minutes(templates))
    expect(minutes(next.program.templates)).toBeGreaterThanOrEqual(40)
    expect(next.notes[0]).toContain('75 minutes pour 60 prévues')
    expect(plan(history({ load: rising, minutes: 62 })).notes.join(' ')).not.toContain('prévues')
  })

  it('ne remplit pas à nouveau une séance qui vient d’être réduite', () => {
    const cut = plan(history({ load: rising, minutes: 75 })).program.templates
    const estimated = Math.max(...cut.map((t) => t.estimatedMinutes))
    // Même lenteur sur le contenu réduit : la durée est enfin tenue, le contenu ne doit pas remonter.
    const next = plan(history({ load: rising, minutes: 60 }), { templates: cut })
    expect(Math.max(...next.program.templates.map((t) => t.estimatedMinutes))).toBeLessThanOrEqual(estimated + 1)
    expect(next.notes.join(' ')).not.toContain('prévues')
  })

  it('suit les jours où la personne vient vraiment, sauf si elle préfère garder les siens', () => {
    const sessions = history({ load: rising, days: [1, 4] })
    const next = plan(sessions)
    expect(next.days).toMatchObject({ days: [1, 4], applied: true })
    expect(next.trainingDays).toEqual([1, 4])
    expect(next.label).toContain('Jours : mardi et vendredi')
    expect(plan(sessions, { keepDays: true }).trainingDays).toEqual([0, 3])
    const later = [{ date: addDays(DAY_ONE, 50), adviceId: 'rythme-jour' as const, choice: 'later' as const, label: '' }]
    expect(plan(sessions, { decisions: later }).days).toBeUndefined()
    expect(plan(history({ load: rising })).days).toBeUndefined()
  })
})
