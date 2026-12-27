import { describe, expect, it } from 'vitest'
import { EXERCISE_BY_ID } from '../data/exercises'
import { weekday } from './dates'
import type { Constraint, Equipment } from './exercises'
import { canTrainWith, GOALS, GYM_EQUIPMENT, SESSION_MINUTES, type Goal, type TrainingSettings } from './profile'
import { calibrationParts,
  describeSets, estimateMinutes, fitSession, generateCalendar, generateProgram, isGuidedPhase, lacksRest, slotReason,
  type SessionTemplate,
} from './program'

const MONDAY = '2001-01-01'
const DAYS: Record<number, number[]> = { 2: [0, 3], 3: [0, 2, 4], 4: [0, 1, 3, 4] }

function subsets<T>(items: readonly T[]): T[][] {
  return items.reduce<T[][]>((all, item) => [...all, ...all.map((set) => [...set, item])], [[]])
}

const base: TrainingSettings = {
  goal: 'forme',
  trainingDays: DAYS[3],
  sessionMinutes: 60,
  equipment: [...GYM_EQUIPMENT],
  constraints: [],
}
const generate = (changes: Partial<TrainingSettings> = {}, guided = true) =>
  generateProgram({ ...base, ...changes }, EXERCISE_BY_ID, MONDAY, guided)
const exercisesOf = (template: SessionTemplate) => template.exercises.map((e) => EXERCISE_BY_ID.get(e.exerciseId)!)

/** Tout ce qui rend une séance invalide ; liste vide si elle est bonne. */
function problems(template: SessionTemplate, settings: TrainingSettings): string[] {
  const found: string[] = []
  const exercises = exercisesOf(template)
  const groups = new Set(exercises.map((e) => e.group))
  const min = settings.sessionMinutes === 60 ? 5 : 4
  if (exercises.length < min || exercises.length > 6) found.push(`${exercises.length} exercices`)
  if (new Set(exercises).size !== exercises.length) found.push('doublon')
  for (const e of exercises) {
    if (e.contraindications.some((c) => settings.constraints.includes(c))) found.push(`contre-indiqué : ${e.id}`)
    if (e.spotter) found.push(`pareur : ${e.id}`)
    if (e.equipment !== 'poids-du-corps' && !settings.equipment.includes(e.equipment)) found.push(`matériel : ${e.id}`)
  }
  if (template.estimatedMinutes > settings.sessionMinutes) found.push(`${template.estimatedMinutes} min`)
  const legs = groups.has('jambes')
  const push = groups.has('pectoraux') || groups.has('epaules')
  const pull = groups.has('dos')
  if (template.key.startsWith('corps') && !(legs && push && pull)) found.push('corps entier incomplet')
  if (template.key.startsWith('haut') && !(push && pull)) found.push('haut incomplet')
  if (template.key.startsWith('bas') && !legs) found.push('bas incomplet')
  if (!groups.has('abdos')) found.push('sans gainage')
  if (template.cardio && EXERCISE_BY_ID.get(template.cardio.exerciseId)!.contraindications.length > 0) found.push('cardio')
  if (settings.equipment.includes('cardio') !== Boolean(template.cardio)) found.push('cardio absent ou de trop')
  return found
}

describe('programme', () => {
  const goals = Object.keys(GOALS) as Goal[]
  const equipments = subsets<Equipment>(GYM_EQUIPMENT).filter(canTrainWith)
  const constraintSets = subsets<Constraint>(['dos', 'genoux', 'epaules'])

  for (const goal of goals) {
    for (const count of [2, 3, 4]) {
      it(`${goal}, ${count} séances : valide pour toute contrainte, durée et tout matériel`, () => {
        const failures: string[] = []
        for (const constraints of constraintSets)
          for (const sessionMinutes of SESSION_MINUTES)
            for (const equipment of equipments)
              for (const guided of [true, false]) {
                const settings = { goal, trainingDays: DAYS[count], sessionMinutes, equipment, constraints }
                const program = generateProgram(settings, EXERCISE_BY_ID, MONDAY, guided)
                expect(program.templates).toHaveLength(count === 4 ? 4 : 2)
                for (const template of program.templates)
                  for (const problem of problems(template, settings))
                    failures.push(`${template.key} ${sessionMinutes} [${equipment}] [${constraints}] ${guided} : ${problem}`)
              }
        expect(failures).toEqual([])
      })
    }
  }

  it('donne le même programme pour les mêmes réponses', () => {
    expect(generate()).toEqual(generate())
  })

  it('évite les poids libres pendant l’apprentissage, puis en propose', () => {
    const free = (guided: boolean, count: number) =>
      generate({ trainingDays: DAYS[count] }, guided)
        .templates.flatMap(exercisesOf)
        .filter((e) => e.equipment === 'halteres' || e.equipment === 'barre').length
    for (const count of [2, 4]) {
      expect(free(true, count)).toBe(0)
      expect(free(false, count)).toBeGreaterThan(0)
    }
    expect(isGuidedPhase(15)).toBe(true)
    expect(isGuidedPhase(16)).toBe(false)
  })

  it('place les mouvements complets au début et le gainage à la fin', () => {
    for (const template of generate({ trainingDays: DAYS[4] }, false).templates) {
      const exercises = exercisesOf(template)
      const lastCompound = exercises.findLastIndex((e) => e.compound)
      expect(exercises.slice(0, lastCompound).every((e) => e.compound)).toBe(true)
      expect(exercises.at(-1)!.group).toBe('abdos')
    }
  })

  it('explique un remplacement dû à une zone sensible', () => {
    const replaced = generate({ constraints: ['epaules'] }).templates[1].exercises.find((e) => e.slot === 'epaules')!
    expect(replaced.exerciseId).toBe('chest-press')
    expect(replaced.replaces).toEqual({ exerciseId: 'shoulder-press-machine', constraints: ['epaules'] })
    expect(generate().templates.flatMap((t) => t.exercises).some((e) => e.replaces)).toBe(false)
    expect(slotReason('epaules').length).toBeGreaterThan(10)
  })

  it('adapte répétitions et repos', () => {
    const [press] = generate({ goal: 'perte' }).templates[0].exercises
    expect(press).toMatchObject({ exerciseId: 'presse-cuisses', sets: 3, range: [8, 12], restSeconds: 120 })
    expect(describeSets(press, 'reps')).toBe('3 × 8 à 12 répétitions')
    const plank = generate().templates[0].exercises.find((e) => e.exerciseId === 'planche')!
    expect(describeSets(plank, 'time')).toBe('3 × 20 à 40 secondes')
  })

  it('termine une heure de perte de graisse par 10 à 15 minutes de cardio', () => {
    for (const template of generate({ goal: 'perte' }).templates) {
      expect(template.cardio!.minutes).toBeGreaterThanOrEqual(10)
      expect(template.cardio!.minutes).toBeLessThanOrEqual(15)
      expect(template.estimatedMinutes).toBe(estimateMinutes(template.exercises, template.cardio!.minutes))
    }
  })
})

describe('calendrier', () => {
  it.each([2, 3, 4])('%i séances par semaine pendant 8 semaines, les bons jours, sans doublon', (count) => {
    const calendar = generateCalendar(generate({ trainingDays: DAYS[count] }), DAYS[count])
    expect(calendar).toHaveLength(count * 8)
    expect(new Set(calendar.map((s) => s.date)).size).toBe(count * 8)
    expect(calendar.every((s) => DAYS[count].includes(weekday(s.date)))).toBe(true)
    expect(calendar.at(-1)!.week).toBe(8)
  })

  it('alterne A-B-A puis B-A-B', () => {
    const keys = generateCalendar(generate(), DAYS[3]).slice(0, 6).map((s) => s.templateKey.at(-1))
    expect(keys.join('')).toBe('ababab')
  })

  it('commence au premier jour choisi après la date de début', () => {
    const program = { ...generate(), startDate: '2001-01-02' }
    expect(generateCalendar(program, DAYS[3])[0].date).toBe('2001-01-03')
  })

  it('repère les séances sans jour de repos, dimanche et lundi compris', () => {
    expect(lacksRest([0, 2, 4])).toBe(false)
    expect(lacksRest([0, 1, 4])).toBe(true)
    expect(lacksRest([0, 6])).toBe(true)
    expect(lacksRest([0, 1, 3, 4])).toBe(false)
  })
})

describe('séance raccourcie', () => {
  const settings = {
    goal: 'perte' as const, trainingDays: [0, 3], sessionMinutes: 60 as const,
    equipment: ['machine' as const, 'cardio' as const, 'poulie' as const, 'halteres' as const], constraints: [],
  }
  const { templates } = generateProgram(settings, EXERCISE_BY_ID, '2001-01-01')
  const compounds = (t: (typeof templates)[number]) => t.exercises.filter((e) => EXERCISE_BY_ID.get(e.exerciseId)!.compound)

  it('tient dans le temps choisi, en retirant d’abord l’isolation', () => {
    for (const template of templates) {
      for (const minutes of [30, 45]) {
        const short = fitSession(template, minutes, EXERCISE_BY_ID)
        expect(short.estimatedMinutes).toBeLessThanOrEqual(minutes)
        expect(short.exercises.length).toBeGreaterThanOrEqual(2)
      }
      const medium = fitSession(template, 45, EXERCISE_BY_ID)
      expect(compounds(medium)).toEqual(compounds(template))
      expect(fitSession(template, 60, EXERCISE_BY_ID)).toBe(template)
    }
  })
})

it('répartit le calibrage selon la durée des séances', () => {
  const ids = Array.from({ length: 10 }, (_, i) => `e${i}`)
  const sizes = (count: number, minutes: number) => calibrationParts(ids.slice(0, count), minutes).map((p) => p.exerciseIds.length)
  expect(sizes(10, 60)).toEqual([10])
  expect(sizes(10, 45)).toEqual([5, 5])
  expect(sizes(7, 30)).toEqual([4, 3])
  // Deux séances au plus : le reste se trouve pendant les séances normales.
  expect(sizes(10, 25)).toEqual([4, 4])
  expect(sizes(0, 60)).toEqual([])
})
