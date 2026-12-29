import { describe, expect, it } from 'vitest'
import { EXERCISE_BY_ID } from '../data/exercises'
import { addDays } from './dates'
import type { Exercise } from './exercises'
import { generateCalendar, generateProgram, isDeloadWeek } from './program'
import { nextTrial, stepOf, type Load, type Trial } from './loads'
import { adaptSet, nextIncreases, prescribe, suggestSet, type Context, type Target } from './progression'
import { isAssisted, logSet, startWorkout, usesWeight, type Feeling, type SetLog, type Workout } from './workout'

const exercise = (id: string) => EXERCISE_BY_ID.get(id)!
const press = exercise('chest-press')
const legs = exercise('presse-cuisses')
const plan = { sets: 3, range: [8, 12] as [number, number] }
const DAY_ONE = '2001-01-01'

/** Une séance terminée d'un seul exercice : [charge, répétitions] par série. */
function done(day: number, sets: [number, number][], feeling?: Feeling, options: Partial<Workout> = {}, id = press.id): Workout {
  return {
    date: addDays(DAY_ONE, day), name: '', templateKey: '', express: false, startedAt: day, endedAt: day + 1,
    exercises: [{
      exerciseId: id, slot: 'pectoraux', ...plan, restSeconds: 90, feeling,
      done: sets.map(([weightKg, reps]) => ({ weightKg, reps, at: day })),
    }],
    ...options,
  }
}
const three = (weightKg: number, reps: number): [number, number][] => [[weightKg, reps], [weightKg, reps], [weightKg, reps]]
const ask = (sessions: Workout[], day: number, item: Exercise = press, context: Partial<Context> = {}) =>
  prescribe(item, plan, { sessions, date: addDays(DAY_ONE, day), ...context })

describe('double progression', () => {
  it('monte quand toutes les séries atteignent le haut de la fourchette', () => {
    expect(ask([done(0, three(40, 12), 'correct')], 3)).toMatchObject({ kind: 'increase', weightKg: 42.5, reps: [8, 8, 8] })
    expect(ask([done(0, three(40, 12), 'facile', {}, legs.id), done(3, three(40, 12), 'facile', {}, legs.id)], 6, legs)).toMatchObject({ kind: 'increase', weightKg: 45 })
    expect(prescribe(exercise('curl-halteres'), plan, { sessions: [done(0, three(5, 12), 'correct', {}, 'curl-halteres')], date: '2001-01-04' }).weightKg).toBe(6)
  })

  it('sinon garde la charge et vise une répétition de plus', () => {
    expect(ask([done(0, [[40, 12], [40, 11], [40, 9]], 'correct')], 3)).toMatchObject({ kind: 'hold', weightKg: 40, reps: [12, 12, 10] })
    // Une série manquante ne suffit pas pour monter.
    expect(ask([done(0, [[40, 12], [40, 12]], 'correct')], 3)).toMatchObject({ kind: 'hold', weightKg: 40 })
    // Une seule série à la charge la plus haute non plus.
    expect(ask([done(0, [[40, 12], [40, 12], [42.5, 12]], 'correct')], 3)).toMatchObject({ kind: 'hold', weightKg: 42.5 })
  })

  it('si c’était dur au maximum, demande une confirmation puis monte', () => {
    const first = done(0, three(40, 12), 'dur')
    expect(ask([first], 3)).toMatchObject({ kind: 'hold', weightKg: 40, reps: [12, 12, 12] })
    expect(ask([first, done(3, three(40, 12), 'dur')], 6)).toMatchObject({ kind: 'increase', weightKg: 42.5 })
  })

  it('baisse de 10 % après 3 séances sans progrès, pas avant', () => {
    const sessions = [0, 3, 6, 9].map((day) => done(day, three(40, 9), 'dur'))
    expect(ask(sessions.slice(0, 3), 9).kind).toBe('hold')
    expect(ask(sessions, 12)).toMatchObject({ kind: 'lighter', weightKg: 35 })
    // La baisse remet le compteur à zéro.
    expect(ask([...sessions, done(12, three(35, 10), 'correct')], 15)).toMatchObject({ kind: 'hold', weightKg: 35 })
  })

  it('baisse tout de suite si la charge était bien trop lourde', () => {
    expect(ask([done(0, three(40, 10)), done(3, three(60, 4), 'dur')], 6)).toMatchObject({ kind: 'lighter', weightKg: 55 })
  })

  it('inverse le sens sur une machine d’assistance', () => {
    const pull = exercise('traction-assistee')
    const at = (reps: number) => [0, 3, 6, 9].map((day) => done(day, three(40, reps), 'correct', {}, pull.id))
    expect(ask(at(12), 12, pull)).toMatchObject({ kind: 'increase', weightKg: 37.5 })
    expect(ask(at(9), 12, pull)).toMatchObject({ kind: 'lighter', weightKg: 45 })
    expect(ask([done(0, three(0, 12), 'correct', {}, pull.id)], 3, pull)).toMatchObject({ kind: 'hold', weightKg: 0 })
  })

  it('au poids du corps, vise plus de répétitions ou de secondes, jusqu’à un plafond', () => {
    const bodyweight = (id: string, reps: number, range: [number, number]) =>
      prescribe(exercise(id), { sets: 2, range }, {
        sessions: [done(0, [[0, reps], [0, reps]], 'correct', {}, id)], date: '2001-01-04',
      })
    expect(bodyweight('planche', 30, [20, 40])).toMatchObject({ reps: [35, 35] })
    expect(bodyweight('planche', 60, [20, 40])).toMatchObject({ reps: [60, 60] })
    expect(bodyweight('pompes', 9, [8, 12])).toMatchObject({ reps: [10, 10] })
    expect(bodyweight('pompes', 9, [8, 12]).weightKg).toBeUndefined()
  })
})

describe('absence et semaine allégée', () => {
  const last = done(0, three(50, 12), 'correct')

  it('reprend à 90 % après plus de 2 semaines, pas à 2 semaines pile', () => {
    expect(ask([last], 14).kind).toBe('increase')
    expect(ask([last], 15)).toMatchObject({ kind: 'comeback', weightKg: 45, reps: [12, 12, 12] })
  })

  it('reprend aussi en douceur les exercices retrouvés à la deuxième séance du retour', () => {
    const other = done(30, three(20, 10), 'correct', {}, 'rowing-machine')
    expect(ask([last, other], 33)).toMatchObject({ kind: 'comeback', weightKg: 45 })
    // Mais pas si la personne s'est entraînée entre-temps.
    const between = [10, 20].map((day) => done(day, three(20, 10), 'correct', {}, 'rowing-machine'))
    expect(ask([last, ...between, other], 33).kind).toBe('increase')
  })

  it('retrouve la charge d’avant dès que la reprise est bien tenue', () => {
    const back = (feeling: Feeling, reps = 8) => ask([last, done(20, three(45, reps), feeling)], 23)
    expect(back('correct')).toMatchObject({ kind: 'increase', weightKg: 50, reps: [8, 8, 8] })
    expect(back('dur').kind).toBe('hold')
    expect(back('correct', 7).kind).toBe('hold')
  })

  it('allège, puis reprend la progression là où elle en était', () => {
    expect(ask([last], 3, press, { deload: true })).toMatchObject({ kind: 'deload', weightKg: 45, reps: [8, 8, 8] })
    const light = done(3, [[45, 8], [45, 8]], 'facile', { deload: true })
    expect(ask([last, light], 7)).toMatchObject({ kind: 'increase', weightKg: 52.5 })
  })
})

describe('charge de départ', () => {
  const load = { id: press.id, weightKg: 30, date: DAY_ONE, at: 0.5 }

  it('sans charge connue, il faut la chercher', () => {
    expect(ask([], 0).kind).toBe('calibration')
  })

  it('donne la charge trouvée, puis progresse depuis les séances', () => {
    expect(ask([], 0, press, { loads: [load] })).toMatchObject({ kind: 'start', weightKg: 30, reps: [8, 8, 8] })
    expect(ask([done(0, three(30, 8), 'correct')], 3, press, { loads: [load] })).toMatchObject({ kind: 'hold', weightKg: 30, reps: [9, 9, 9] })
  })

  it('une charge corrigée remplace les séances d’avant', () => {
    const before = done(3, three(50, 10), 'correct')
    expect(ask([before], 6, press, { loads: [{ ...load, date: '2001-01-05', at: 4.5 }] })).toMatchObject({ kind: 'start', weightKg: 30 })
  })

  it('allège après une longue absence ou en semaine allégée', () => {
    expect(ask([], 20, press, { loads: [load] })).toMatchObject({ kind: 'comeback', weightKg: 27.5 })
    expect(ask([], 0, press, { loads: [load], deload: true })).toMatchObject({ kind: 'deload', weightKg: 27.5 })
  })

  it('affine pendant les premières séances si c’est facile', () => {
    expect(ask([done(0, three(50, 8), 'facile')], 3)).toMatchObject({ kind: 'increase', weightKg: 55 })
    const more = [0, 3, 6, 9].map((day) => done(day, three(50, 8), 'facile'))
    expect(ask(more.slice(0, 3), 9).kind).toBe('increase')
    expect(ask(more, 12).kind).not.toBe('increase')
  })
})

describe('crans de la machine', () => {
  const loads = (step: number) => [{ id: press.id, step }]

  it('monte et baisse par crans qui existent', () => {
    expect(ask([done(0, three(49, 14), 'correct')], 3, press, { loads: loads(7) })).toMatchObject({ kind: 'increase', weightKg: 56 })
    expect(ask([done(0, three(50, 12), 'correct')], 20, press, { loads: loads(5) })).toMatchObject({ kind: 'comeback', weightKg: 45 })
  })

  it('fait gagner des répétitions quand le cran suivant est trop loin', () => {
    const target = ask([done(0, three(20, 12), 'correct')], 3, press, { loads: loads(5) })
    expect(target).toMatchObject({ kind: 'hold', weightKg: 20, reps: [13, 13, 13] })
    expect(target.message).toMatch('cran suivant est loin')
    expect(ask([done(0, three(20, 17), 'correct')], 3, press, { loads: loads(5) })).toMatchObject({ kind: 'increase', weightKg: 25 })
  })
})

describe('valeurs préremplies', () => {
  const target: Target = { kind: 'hold', weightKg: 40, reps: [12, 11, 10], message: '' }
  const entry = done(0, []).exercises[0]
  const after = (...sets: [number, number][]) =>
    suggestSet({ ...entry, done: sets.map(([weightKg, reps]) => ({ weightKg, reps, at: 0 })) }, target)

  it('suit l’objectif, ou la réalité si on s’en écarte', () => {
    expect(after()).toEqual({ weightKg: 40, reps: 12 })
    expect(after([40, 12])).toEqual({ weightKg: 40, reps: 11 })
    expect(after([40, 9])).toEqual({ weightKg: 40, reps: 9 })
    expect(after([35, 12])).toEqual({ weightKg: 35, reps: 12 })
  })

  it('annonce les hausses à la fin de la séance', () => {
    const now = { ...done(3, three(40, 12), 'correct'), endedAt: undefined }
    expect(nextIncreases(now, [], EXERCISE_BY_ID)).toMatchObject([{ exerciseId: press.id, target: { weightKg: 42.5 } }])
    expect(nextIncreases({ ...now, deload: true }, [], EXERCISE_BY_ID)).toEqual([])
  })
})

/**
 * Personne simulée : elle suit les valeurs préremplies et s'arrête à ce qu'elle peut faire.
 * `strength(id, day)` est sa charge maximale sur une répétition (formule d'Epley).
 */
function simulate({ days, strength, skip = () => false, weeks = 12 }: {
  days: number[]
  strength: (item: Exercise, day: number) => number
  skip?: (day: number) => boolean
  weeks?: number
}) {
  const bodyWeightKg = 80
  const settings = { goal: 'perte' as const, trainingDays: days, sessionMinutes: 60 as const, equipment: ['machine' as const, 'halteres' as const, 'poulie' as const, 'cardio' as const], constraints: [] }
  const sessions: Workout[] = []
  const loads: Load[] = []
  const log: { id: string; day: number; week: number; target: Target; sets: SetLog[] }[] = []
  // Deux programmes de 8 semaines à la suite, coupés à la durée voulue.
  const calendar = [DAY_ONE, addDays(DAY_ONE, 56)].flatMap((start) => {
    const program = generateProgram(settings, EXERCISE_BY_ID, start)
    return generateCalendar(program, days).map((entry) => ({ ...entry, template: program.templates.find((t) => t.key === entry.templateKey)! }))
  })
  for (const { date, week, template } of calendar) {
    const day = (Date.parse(date) - Date.parse(DAY_ONE)) / 86_400_000
    if (day >= weeks * 7 || skip(day)) continue
    let workout = startWorkout(template, date, day * 86_400_000, false, isDeloadWeek(week))
    workout.exercises.forEach((_, index) => {
      const item = exercise(workout.exercises[index].exerciseId)
      // Première fois : séries d'essai, comme à l'écran.
      if (usesWeight(item) && !loads.some(({ id }) => id === item.id)) {
        const trials: Trial[] = []
        let result = nextTrial(item, trials, stepOf(item), bodyWeightKg)
        while ('next' in result) {
          const weightKg = result.next
          const load = isAssisted(item.id) ? bodyWeightKg - weightKg : weightKg
          const reserve = 30 * (strength(item, day) / Math.max(load, 1) - 1) - 10
          trials.push({ weightKg, feeling: reserve >= 5 ? 'facile' : reserve >= 2 ? 'correct' : 'dur' })
          result = nextTrial(item, trials, stepOf(item), bodyWeightKg)
        }
        loads.push({ id: item.id, ...result.found, date, at: 0 })
      }
      const target = prescribe(item, workout.exercises[index], { sessions, date, deload: workout.deload, bodyWeightKg, loads })
      let feeling: Feeling = 'correct'
      for (let i = 0; i < workout.exercises[index].sets; i++) {
        const next = suggestSet(workout.exercises[index], target)
        const load = isAssisted(item.id) ? bodyWeightKg - next.weightKg! : (next.weightKg ?? 0)
        // Une répétition de moins à chaque série, avec la fatigue.
        const possible = usesWeight(item) ? Math.max(1, Math.floor(30 * (strength(item, day) / Math.max(load, 1) - 1)) - i) : 200
        const reps = Math.min(next.reps, possible)
        feeling = possible - reps >= 5 ? 'facile' : possible - reps >= 1 ? 'correct' : 'dur'
        workout = logSet(workout, index, { ...next, reps, at: i })
      }
      workout.exercises[index] = { ...workout.exercises[index], feeling }
      log.push({ id: item.id, day, week, target, sets: workout.exercises[index].done })
    })
    sessions.push({ ...workout, endedAt: day * 86_400_000 + 1 })
  }
  return log
}

describe('12 semaines simulées', () => {
  const base = (item: Exercise) =>
    isAssisted(item.id) ? 55 : item.equipment === 'halteres' ? 14 : item.group === 'jambes' ? 90 : 45
  const byExercise = (log: ReturnType<typeof simulate>) => [...new Set(log.map((l) => l.id))].map((id) => log.filter((l) => l.id === id))
  const loadedOnly = (log: ReturnType<typeof simulate>) => byExercise(log).filter(([first]) => usesWeight(exercise(first.id)))

  it.each([[[0, 3]], [[0, 2, 4]], [[0, 1, 3, 4]]])('progresse sans à-coup, jours %j', (days) => {
    const log = simulate({ days, strength: (item, day) => base(item) * (1 + day / 280) })
    for (const lines of loadedOnly(log)) {
      const item = exercise(lines[0].id)
      const sign = isAssisted(item.id) ? -1 : 1
      const normal = lines.filter((l) => !isDeloadWeek(l.week))
      const settled = normal.filter((l) => l.target.kind !== 'calibration')
      expect(sign * (settled.at(-1)!.target.weightKg! - settled[0].target.weightKg!), item.id).toBeGreaterThan(0)
      settled.slice(1).forEach((line, i) => {
        // Jamais plus d'un cran de hausse entre deux séances.
        const jump = sign * (line.target.weightKg! - settled[i].sets.at(-1)!.weightKg!)
        expect(jump, `${item.id} jour ${line.day}`).toBeLessThanOrEqual(5)
      })
      // Jamais une charge impossible à tenir.
      for (const line of normal) expect(Math.max(...line.sets.map((s) => s.reps)), `${item.id} jour ${line.day}`).toBeGreaterThanOrEqual(5)
      for (const line of lines.filter((l) => isDeloadWeek(l.week) && l.target.kind === 'deload')) {
        const before = normal.filter((l) => l.day < line.day).at(-1)!
        expect(sign * line.target.weightKg!).toBeLessThanOrEqual(sign * before.sets.at(-1)!.weightKg!)
        expect(line.sets).toHaveLength(2)
      }
    }
  })

  it('sans gain de force, baisse puis repart, sans jamais s’emballer', () => {
    const log = simulate({ days: [0, 2, 4], strength: base })
    for (const lines of loadedOnly(log)) {
      const item = exercise(lines[0].id)
      const loads = lines.map((l) => (isAssisted(item.id) ? 80 - l.target.weightKg! : l.target.weightKg!))
      expect(Math.max(...loads), item.id).toBeLessThan(base(item))
    }
    expect(log.some((l) => l.target.kind === 'lighter')).toBe(true)
  })

  it('après 3 semaines d’absence, tout est repris plus léger puis retrouve au moins l’ancien niveau', () => {
    const log = simulate({ days: [0, 3], skip: (day) => day >= 35 && day < 56, strength: (item, day) => base(item) * (1 + day / 280), weeks: 16 })
    for (const lines of loadedOnly(log)) {
      const item = exercise(lines[0].id)
      const sign = isAssisted(item.id) ? -1 : 1
      const back = lines.findIndex((l) => l.day >= 56)
      const before = lines.slice(0, back).filter((l) => !isDeloadWeek(l.week)).at(-1)!.sets.at(-1)!.weightKg!
      expect(lines[back].target.kind, item.id).toBe('comeback')
      expect(sign * lines[back].target.weightKg!).toBeLessThanOrEqual(sign * before)
      expect(lines.slice(back + 1).some((l) => l.target.kind === 'comeback')).toBe(false)
      const end = lines.filter((l) => !isDeloadWeek(l.week)).at(-1)!
      expect(sign * end.target.weightKg!, item.id).toBeGreaterThanOrEqual(sign * before)
    }
  })
})

describe('correction en cours d’exercice', () => {
  const target: Target = { kind: 'hold', weightKg: 40, reps: [10, 10, 10], message: '' }
  const entry = (sets: [number, number][]) => ({
    exerciseId: press.id, slot: 'pectoraux' as const, ...plan, restSeconds: 90,
    done: sets.map(([weightKg, reps]) => ({ weightKg, reps, at: 0 })),
  })

  it('suit la consigne quand la série est dans les clous', () => {
    expect(adaptSet(press, entry([]), target)).toEqual({ weightKg: 40, reps: 10 })
    expect(adaptSet(press, entry([[40, 9]]), target)).toEqual({ weightKg: 40, reps: 9 })
  })

  it('allège la série suivante après une série très en dessous de la fourchette', () => {
    expect(adaptSet(press, entry([[40, 5]]), target)).toMatchObject({ weightKg: 35, reps: 8 })
    expect(adaptSet(press, entry([[40, 5]]), target, 5).note).toContain('35 kg')
  })

  it('monte dès la deuxième série quand la première dépasse largement l’objectif', () => {
    expect(adaptSet(press, entry([[40, 15]]), target)).toMatchObject({ weightKg: 42.5, reps: 8 })
    // Pas en semaine allégée, ni après la première série.
    expect(adaptSet(press, entry([[40, 15]]), { ...target, kind: 'deload' }).note).toBeUndefined()
    expect(adaptSet(press, entry([[40, 10], [40, 15]]), target).note).toBeUndefined()
  })
})
