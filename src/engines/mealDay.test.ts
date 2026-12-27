import { describe, expect, it } from 'vitest'
import plates from '../data/plates.json'
import { dayStrip, examplePlates, mealPoints, restOfDay } from './mealDay'
import { FOODS } from './profile'

describe('journée de repas', () => {
  it('montre deux jours passés, aujourd’hui et quatre jours à venir', () => {
    expect(dayStrip('2001-01-01')).toEqual(['2000-12-30', '2000-12-31', '2001-01-01', '2001-01-02', '2001-01-03', '2001-01-04', '2001-01-05'])
  })

  it('répartit le reste entre petit-déjeuner et déjeuner, en chiffres ronds', () => {
    const rest = restOfDay({ calories: 2000, protein: 140 }, { calories: 700, protein: 60 })
    expect(rest).toEqual({ 'petit-dejeuner': { calories: 500, protein: 30 }, dejeuner: { calories: 800, protein: 50 } })
    expect(restOfDay({ calories: 600, protein: 40 }, { calories: 700, protein: 60 }).dejeuner).toEqual({ calories: 0, protein: 0 })
  })

  it('un point par habitude et par repas noté, sans compter deux fois le dîner', () => {
    expect(mealPoints([{ habits: ['eau', 'legumes'], dinnerDone: true }, { habits: [], dinnerDone: false }])).toBe(3)
    const log = { source: 'assiette' as const, label: '', calories: 500, protein: 30, vegetables: true }
    expect(mealPoints([{ habits: [], dinnerDone: true, meals: { diner: log, dejeuner: log, 'petit-dejeuner': log, collation: log } }])).toBe(2)
  })
})

describe('exemples d’assiettes', () => {
  it.each(Object.entries(plates))('%s : aliments connus, sans vinaigrette, deux choix même en excluant tout', (_, list) => {
    for (const { text, foods } of list) {
      expect(text.toLowerCase()).not.toContain('vinaig')
      for (const food of foods) expect(FOODS).toContain(food)
    }
    const free = list.filter((plate) => plate.foods.length === 0).map((plate) => plate.text)
    expect(new Set(examplePlates(list, [...FOODS], '2001-01-01'))).toEqual(new Set(free))
    expect(free).toHaveLength(2)
  })

  it('changent d’un jour à l’autre, sans doublon', () => {
    const list = plates.dejeuner
    const [monday, tuesday] = ['2001-01-01', '2001-01-02'].map((date) => examplePlates(list, [], date))
    expect(new Set([...monday, ...tuesday]).size).toBe(4)
    expect(examplePlates(list, [], '1999-12-31')).toHaveLength(2)
  })
})
