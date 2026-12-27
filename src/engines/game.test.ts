import { describe, expect, it } from 'vitest'
import { EXERCISE_BY_ID } from '../data/exercises'
import { addDays } from './dates'
import { computeGame, gameWeeks, levelCost, levelFor, questState, rankOf, sessionReports, streakOf, type GameData, type SessionReport } from './game'
import { secondaryQuests, type QuestInfo } from './quests'
import type { Workout } from './workout'

const MONDAY = '2001-01-01'
const at = (date: string) => Date.parse(date)

function workout(date: string, weightKg: number, extra: Partial<Workout> = {}, reps = 12): Workout {
  const done = Array.from({ length: 3 }, () => ({ weightKg, reps, at: at(date) }))
  return {
    date, name: 'A', templateKey: 'a', express: false, startedAt: at(date), endedAt: at(date) + 1,
    exercises: [{ exerciseId: 'presse-cuisses', slot: 'cuisses', sets: 3, range: [10, 15], restSeconds: 90, done }],
    ...extra,
  }
}

const data = (extra: Partial<GameData>): GameData => ({
  sessions: [], quests: [], measures: [], menus: [], mealDays: [], today: MONDAY, weeklyGoal: 2, library: EXERCISE_BY_ID, ...extra,
})

const main = (period: string, target: number): QuestInfo => ({ type: 'semaine', period, target, status: 'active' })

describe('niveaux', () => {
  it('coûtent 200 + 50 × n XP, et le rang change tous les 5 niveaux', () => {
    expect(levelCost(1)).toBe(250)
    expect(levelFor(0)).toEqual({ level: 1, rank: 'Mousse', current: 0, needed: 250 })
    expect(levelFor(249).level).toBe(1)
    expect(levelFor(250)).toMatchObject({ level: 2, current: 0, needed: 300 })
    expect(levelFor(560)).toMatchObject({ level: 3, current: 10 })
    expect([1, 5, 6, 11, 16, 21, 60].map(rankOf)).toEqual(['Mousse', 'Mousse', 'Matelot', 'Second', 'Capitaine', 'Légende des mers', 'Légende des mers'])
  })
})

describe('XP des séances', () => {
  it('compte les séries, la séance et les records', () => {
    const [first, second, express] = sessionReports(
      [workout(MONDAY, 40), workout('2001-01-03', 40, {}, 13), workout('2001-01-05', 40, { express: true }, 10)],
      EXERCISE_BY_ID,
    )
    expect(first).toMatchObject({ sets: 3, records: [], xp: 115 })
    expect(second).toMatchObject({ records: ['presse-cuisses'], rewarded: ['presse-cuisses'], xp: 165 })
    expect(express).toMatchObject({ records: [], xp: 75 })
  })

  it('ne récompense pas une charge au-dessus de la consigne', () => {
    const [, tooHeavy] = sessionReports([workout(MONDAY, 40), workout('2001-01-03', 80)], EXERCISE_BY_ID)
    expect(tooHeavy).toMatchObject({ records: ['presse-cuisses'], rewarded: [], better: [], xp: 115 })
    const [, nextNotch] = sessionReports([workout(MONDAY, 40, {}, 15), workout('2001-01-03', 50)], EXERCISE_BY_ID)
    expect(nextNotch.rewarded).toEqual(['presse-cuisses'])
  })

  it('ignore une séance en cours, et une séance supprimée retire son XP', () => {
    const { endedAt: _, ...running } = workout('2001-01-03', 40)
    const one = computeGame(data({ sessions: [workout(MONDAY, 40)] })).xp
    expect(computeGame(data({ sessions: [workout(MONDAY, 40), running] })).xp).toBe(one)
    expect(computeGame(data({})).xp).toBe(0)
  })

  it('ne perd rien après une absence', () => {
    const sessions = [workout(MONDAY, 40), workout('2001-01-03', 40)]
    const before = computeGame(data({ sessions, today: '2001-01-03' }))
    const after = computeGame(data({ sessions, today: '2001-06-01' }))
    expect(after.xp).toBe(before.xp)
    expect(after.streak).toEqual({ current: 0, best: 1 })
  })

  it('une pesée par semaine rapporte, pas davantage', () => {
    const measures = ['2001-01-01', '2001-01-02', '2001-01-08'].map((date) => ({ date, weightKg: 70 }))
    expect(computeGame(data({ measures })).xp).toBe(40)
  })
})

describe('série de semaines', () => {
  const weeksFor = (done: number[], today: string) => {
    const sessions = done.flatMap((count, week) => Array.from({ length: count }, (_, i) => workout(addDays(MONDAY, 7 * week + i), 40)))
    return gameWeeks(sessionReports(sessions, EXERCISE_BY_ID), [], 2, today)
  }

  it('un joker par mois protège la série', () => {
    const weeks = weeksFor([2, 2, 1, 2], '2001-01-28')
    expect(weeks.map((w) => w.joker)).toEqual([false, false, true, false])
    expect(streakOf(weeks, '2001-01-28')).toEqual({ current: 3, best: 3 })
  })

  it('un second raté dans le mois la remet à zéro, sans toucher au record', () => {
    expect(streakOf(weeksFor([2, 2, 1, 1, 2], '2001-02-04'), '2001-02-04')).toEqual({ current: 1, best: 2 })
  })

  it('la semaine en cours ne casse rien et n’use pas de joker', () => {
    const weeks = weeksFor([2, 1], '2001-01-10')
    expect(weeks.at(-1)).toMatchObject({ success: false, joker: false })
    expect(streakOf(weeks, '2001-01-10').current).toBe(1)
  })

  it('l’objectif figé de la semaine prime sur le rythme actuel', () => {
    const reports = [{ session: workout(MONDAY, 40) }] as SessionReport[]
    expect(gameWeeks(reports, [main(MONDAY, 1)], 3, MONDAY)[0]).toMatchObject({ target: 1, success: true })
  })
})

describe('quêtes', () => {
  const situation = { period: MONDAY, remaining: [], lighter: false, trained: new Set<string>(), menu: 'ready' as const, waistDue: false, stepsTracked: false }
  const template = {
    key: 'a', name: 'A', estimatedMinutes: 60, cardio: { exerciseId: 'tapis', minutes: 10 }, exercises: workout(MONDAY, 40).exercises,
  }

  it('choisit au plus deux quêtes selon la situation', () => {
    expect(secondaryQuests(situation)).toEqual([])
    const all = { ...situation, remaining: [template, template], trained: new Set(['presse-cuisses']), menu: 'shopping' as const, waistDue: true }
    const quests = secondaryQuests(all)
    expect(quests).toHaveLength(2)
    expect(quests[0]).toMatchObject({ type: 'mieux', exerciseId: 'presse-cuisses' })
    expect(secondaryQuests({ ...all, lighter: true }).map((q) => q.type)).not.toContain('mieux')
    expect(secondaryQuests({ ...situation, remaining: [template, template] })).toMatchObject([{ type: 'cardio', target: 20 }])
  })

  it('propose les pas une fois suivis et compte les jours à l’objectif', () => {
    expect(secondaryQuests({ ...situation, stepsTracked: true })).toMatchObject([{ type: 'pas', target: 3 }])
    const quest: QuestInfo = { type: 'pas', target: 3, period: MONDAY, status: 'active' }
    const days = (steps: number[]) => steps.map((value, i) => ({ date: addDays(MONDAY, i), steps: value }))
    expect(questState(quest, [], days([7000, 6999, 9000]))).toMatchObject({ value: 2, done: false })
    expect(questState(quest, [], days([7000, 8000, 9000]))).toMatchObject({ done: true })
  })

  it('se valident depuis les séances et les mesures de la semaine', () => {
    const quests: QuestInfo[] = [
      { type: 'mieux', target: 1, period: '2001-01-08', status: 'active', exerciseId: 'presse-cuisses' },
      { type: 'cardio', target: 20, period: '2001-01-08', status: 'active' },
      main('2001-01-08', 1),
    ]
    const cardio = { exerciseId: 'tapis', minutes: 12, done: true }
    const game = computeGame(data({ sessions: [workout(MONDAY, 40, { cardio }), workout('2001-01-08', 40, { cardio }, 13)], quests, today: '2001-01-09' }))
    expect(game.quests.map(({ quest, value, done }) => [quest.type, value, done])).toEqual([
      ['semaine', 1, true],
      ['mieux', 1, true],
      ['cardio', 12, false],
    ])
  })
})

describe('attributs et score de force', () => {
  it('le score part de 100 et suit les progrès', () => {
    expect(computeGame(data({ sessions: [workout(MONDAY, 40)] })).strength).toBe(100)
    const game = computeGame(data({ sessions: [workout(MONDAY, 40), workout('2001-01-08', 50)], today: '2001-01-08' }))
    expect(game.strength).toBe(125)
    expect(game.attributes.force).toEqual({ level: 3, value: 5, max: 10 })
    expect(game.muscles).toEqual({ jambes: { level: 1, value: 6, max: 30 } })
  })
})

describe('jauge Nutrition', () => {
  it('part de zéro, même avec un menu créé, comme les autres attributs', () => {
    const { attributes } = computeGame(data({ menus: [{ weekStart: MONDAY, bought: {} }] }))
    for (const gauge of Object.values(attributes)) expect(gauge).toMatchObject({ level: 1, value: 0 })
  })

  it('monte avec les articles achetés, les repas et les habitudes', () => {
    const menus = [{ weekStart: MONDAY, bought: { riz: 300 } }]
    expect(computeGame(data({ menus })).attributes.nutrition).toEqual({ level: 1, value: 1, max: 30 })
    const full = [{ weekStart: MONDAY, bought: Object.fromEntries(Array.from({ length: 25 }, (_, i) => [`article-${i}`, 1])) }]
    expect(computeGame(data({ menus: full })).attributes.nutrition.value).toBe(15)
    const mealDays = [{ habits: ['eau' as const, 'legumes' as const], dinnerDone: true }]
    expect(computeGame(data({ menus, mealDays })).attributes.nutrition.value).toBe(4)
  })
})
