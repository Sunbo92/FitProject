import { describe, expect, it } from 'vitest'
import type { Decision } from './advisor'
import { addDays } from './dates'
import { lighterPending, sessionLoad, weekRecovery, type PlannedLike } from './recovery'

const START = '2001-01-01'

/** 4 semaines de `perWeek` séances ; les 3 premières semaines faites, une séance tous les `every` jours. */
function block(perWeek: number, every: number, week4 = addDays(START, 21)): PlannedLike[] {
  const done = Array.from({ length: perWeek * 3 }, (_, i): PlannedLike => ({ week: Math.floor(i / perWeek) + 1, date: addDays(START, Math.round(i * every)), status: 'done' }))
  const last = Array.from({ length: perWeek }, (_, i): PlannedLike => ({ week: 4, date: addDays(week4, i * 2), status: 'planned' }))
  return [...done, ...last]
}

describe('semaine allégée', () => {
  it('n’existe qu’en fin de bloc', () => {
    const planned = block(3, 7 / 3)
    expect(weekRecovery(3, { planned, today: START })).toEqual({ light: false })
    expect(weekRecovery(4, { planned, today: addDays(START, 21) })).toEqual({ light: true })
  })

  it('reste prévue tant que le bloc n’est pas fini', () => {
    const planned = block(3, 5).map((s, i): PlannedLike => (i === 8 ? { ...s, status: 'planned' } : s))
    expect(weekRecovery(4, { planned, today: addDays(START, 40) }).light).toBe(true)
  })

  it('reste après une semaine de retard, saute quand le bloc a traîné', () => {
    // 9 séances en 28 jours : 75 % du rythme, on garde.
    expect(weekRecovery(4, { planned: block(3, 3), today: addDays(START, 28) }).light).toBe(true)
    // 9 séances en 35 jours au lieu de 21 : 60 %.
    const slow = weekRecovery(4, { planned: block(3, 4), today: addDays(START, 35) })
    expect(slow.light).toBe(false)
    expect(slow.skipped).toContain('9 séances en 35 jours, là où le plan en prévoyait 15')
  })

  it('saute après plus de 14 jours sans séance', () => {
    const planned = block(2, 3.5)
    planned[5].date = addDays(planned[4].date, 16)
    const week = weekRecovery(4, { planned, today: planned[5].date })
    expect(week.light).toBe(false)
    expect(week.skipped).toContain('16 jours sans séance')
  })

  it('ne change plus une fois la semaine entamée', () => {
    const planned = block(3, 7 / 3)
    planned[9] = { ...planned[9], status: 'done' }
    expect(weekRecovery(4, { planned, today: addDays(START, 60) }).light).toBe(true)
  })

  it('ignore les séances de calibrage', () => {
    const planned: PlannedLike[] = [{ week: 1, date: addDays(START, -30), status: 'done', calibration: {} }, ...block(3, 7 / 3)]
    expect(weekRecovery(4, { planned, today: addDays(START, 21) }).light).toBe(true)
  })
})

describe('séance du jour', () => {
  const planned = block(2, 3.5)
  const today = addDays(START, 21)
  const [first, boss] = planned.slice(-2)

  it('allège la semaine allégée, sauf le boss', () => {
    expect(sessionLoad(first, { planned, today })).toEqual({ boss: false, deload: true, reason: 'week' })
    expect(sessionLoad(boss, { planned, today })).toEqual({ boss: true, deload: false })
    expect(sessionLoad(boss, { planned, today }, { express: true })).toMatchObject({ boss: false, deload: true })
  })

  it('garde le boss quand la semaine allégée saute', () => {
    const slow = block(2, 6, addDays(START, 36))
    const history = { planned: slow, today: addDays(START, 36) }
    expect(sessionLoad(slow.at(-2), history)).toMatchObject({ boss: false, deload: false, skipped: expect.any(String) })
    expect(sessionLoad(slow.at(-1), history)).toMatchObject({ boss: true, deload: false })
  })

  it('remet le boss quand ses charges reprennent après une longue absence', () => {
    const own = planned.map((s, i) => ({ ...s, templateKey: i % 2 ? 'b' : 'a' }))
    const last = own.at(-1)!
    const at = (date: string, templateKey: string) => ({ date, templateKey, startedAt: Date.parse(date) })
    const day = addDays(START, 45)
    // Revenu il y a 3 jours, mais pas refait cette séance type depuis l'arrêt.
    const back = sessionLoad(last, { planned: own, today: day, sessions: [at(addDays(START, 15), 'b'), at(addDays(START, 42), 'a')] })
    expect(back).toMatchObject({ boss: false, deload: false, skipped: expect.stringContaining('27 jours') })
    expect(sessionLoad(last, { planned: own, today: day, sessions: [at(addDays(START, 38), 'b'), at(addDays(START, 42), 'a')] }).boss).toBe(true)
  })

  it('« à plat » allège n’importe quelle séance, boss compris', () => {
    expect(sessionLoad(planned[0], { planned, today }, { form: 'plat' })).toEqual({ boss: false, deload: true, reason: 'form' })
    expect(sessionLoad(boss, { planned, today }, { form: 'plat' })).toEqual({ boss: false, deload: true, reason: 'form' })
    expect(sessionLoad(undefined, { planned, today }, { form: 'plat' }).deload).toBe(true)
    expect(sessionLoad(planned[0], { planned, today }, { form: 'moyen' }).deload).toBe(false)
  })

  it('le conseil accepté allège la prochaine séance, une seule fois, pendant 14 jours', () => {
    const decisions: Decision[] = [{ date: today, adviceId: 'fatigue', choice: 'applied', label: '', at: 1000 }]
    const history = { planned, today, decisions, sessions: [{ startedAt: 500 }] }
    expect(lighterPending(history)).toBe(true)
    expect(sessionLoad(planned[0], history)).toEqual({ boss: false, deload: true, reason: 'advice' })
    expect(lighterPending({ ...history, sessions: [{ startedAt: 2000 }] })).toBe(false)
    expect(lighterPending({ ...history, today: addDays(today, 15) })).toBe(false)
    expect(lighterPending({ ...history, decisions: [{ ...decisions[0], choice: 'later' }] })).toBe(false)
  })
})
