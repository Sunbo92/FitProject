import { describe, expect, it } from 'vitest'
import { addDays } from './dates'
import { activityFactor, adaptiveNeeds, averageSteps, calorieOffset, realSessionsPerWeek, weightTrend, type Dated, type EnergyContext } from './energy'

const DAY_ONE = '2001-01-01'
/** Une pesée par semaine : poids de départ, puis variation par semaine. */
const weekly = (start: number, perWeek: number, weeks: number): Dated[] =>
  Array.from({ length: weeks + 1 }, (_, i) => ({ date: addDays(DAY_ONE, 7 * i), value: Math.round((start + perWeek * i) * 10) / 10 }))
const person = (context: Partial<EnergyContext>): EnergyContext => ({
  today: addDays(DAY_ONE, 28), sex: 'homme', age: 30, heightCm: 180, weightKg: 85, goal: 'perte',
  plannedSessions: 3, sessionDates: [], weights: [], steps: [], ...context,
})

describe('activité réelle', () => {
  it('garde le rythme prévu tant que l’historique est court, puis compte les séances faites', () => {
    expect(realSessionsPerWeek([], DAY_ONE, 3)).toBe(3)
    expect(realSessionsPerWeek([DAY_ONE, addDays(DAY_ONE, 3)], addDays(DAY_ONE, 10), 3)).toBe(3)
    const dates = [0, 7, 14, 21, 26].map((day) => addDays(DAY_ONE, day))
    expect(realSessionsPerWeek(dates, addDays(DAY_ONE, 27), 3)).toBe(1.3)
  })

  it('fait la moyenne des pas seulement avec assez de jours notés', () => {
    const steps = (count: number, value: number) => Array.from({ length: count }, (_, i) => ({ date: addDays(DAY_ONE, i), value }))
    expect(averageSteps(steps(4, 9000), addDays(DAY_ONE, 5))).toBeUndefined()
    expect(averageSteps(steps(6, 9040), addDays(DAY_ONE, 6))).toBe(9000)
  })

  it('retrouve le facteur de départ sans pas notés, et suit les pas ensuite', () => {
    expect(activityFactor(2.5)).toBe(1.375)
    expect(activityFactor(2, 3000)).toBeLessThan(activityFactor(2))
    expect(activityFactor(2, 11_000)).toBeGreaterThan(activityFactor(2, 8000))
  })
})

describe('évolution du poids', () => {
  it('demande 3 pesées sur au moins 2 semaines', () => {
    expect(weightTrend(weekly(85, -0.5, 1), addDays(DAY_ONE, 7))).toBeNull()
    expect(weightTrend(weekly(85, -0.5, 4), addDays(DAY_ONE, 28))).toBe(-0.5)
    expect(weightTrend(weekly(85, 0, 4), addDays(DAY_ONE, 28))).toBe(0)
  })

  it('ne touche à rien quand la perte suit le rythme visé', () => {
    const needs = adaptiveNeeds(person({ weights: weekly(85, -0.5, 6), today: addDays(DAY_ONE, 42) }))
    expect(needs).toMatchObject({ offset: 0, status: 'bon-rythme', trendKgPerWeek: -0.5 })
    expect(needs.note).toContain('bon rythme')
  })

  it('retire 100 kcal tous les 15 jours quand le poids stagne, sans dépasser 300', () => {
    const at = (weeks: number) => calorieOffset({ weights: weekly(85, 0, weeks), goal: 'perte', today: addDays(DAY_ONE, 7 * weeks) })
    expect(at(2)).toBe(0)
    expect(at(3)).toBe(-100)
    expect(at(5)).toBe(-200)
    expect(at(20)).toBe(-300)
    const needs = adaptiveNeeds(person({ weights: weekly(85, 0, 3), today: addDays(DAY_ONE, 21) }))
    expect(needs.status).toBe('baisse')
    expect(needs.note).toContain('100 kcal')
  })

  it('ne change pas de décision quand la pesée du jour arrive', () => {
    const today = addDays(DAY_ONE, 21)
    const morning = adaptiveNeeds(person({ weights: weekly(85, 0, 2), today }))
    const after = adaptiveNeeds(person({ weights: [...weekly(85, 0, 2), { date: today, value: 82 }], today }))
    expect(morning.offset).toBe(-100)
    expect(after).toMatchObject({ offset: -100, note: morning.note })
  })

  it('repart de zéro quand l’objectif change', () => {
    const losing = { weights: weekly(85, -0.6, 8), today: addDays(DAY_ONE, 58), goal: 'forme' as const }
    expect(calorieOffset(losing)).toBeGreaterThan(0)
    expect(calorieOffset({ ...losing, goalSince: addDays(DAY_ONE, 56) })).toBe(0)
  })

  it('ne baisse pas si les repas notés dépassaient déjà le repère', () => {
    const today = addDays(DAY_ONE, 21)
    const needs = adaptiveNeeds(person({ weights: weekly(85, 0, 3), today, overeatingWeeks: [addDays(DAY_ONE, 7)] }))
    expect(needs).toMatchObject({ offset: 0, status: 'repas-d-abord' })
  })

  it('remonte franchement quand la perte est trop rapide', () => {
    const needs = adaptiveNeeds(person({ weights: weekly(85, -1.2, 3), today: addDays(DAY_ONE, 21) }))
    expect(needs).toMatchObject({ offset: 150, status: 'hausse' })
  })

  it('pour une prise de muscle, ajoute quand le poids ne monte pas', () => {
    expect(calorieOffset({ weights: weekly(70, 0, 3), goal: 'muscle', today: addDays(DAY_ONE, 21) })).toBe(100)
    expect(calorieOffset({ weights: weekly(70, 0.6, 3), goal: 'muscle', today: addDays(DAY_ONE, 21) })).toBe(-100)
  })

  it('ne descend jamais sous le métabolisme de repos et plafonne les protéines des grands gabarits', () => {
    const small = adaptiveNeeds(person({ sex: 'femme', heightCm: 155, weightKg: 50, age: 50, weights: weekly(50, 0, 20), today: addDays(DAY_ONE, 140), steps: [] }))
    expect(small.calories).toBeGreaterThanOrEqual(small.basal - 5)
    const heavy = adaptiveNeeds(person({ weightKg: 130 }))
    expect(heavy.protein).toBeLessThan(130 * 1.8)
    expect(adaptiveNeeds(person({})).status).toBe('apprentissage')
  })
})
