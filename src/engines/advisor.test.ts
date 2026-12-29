import { describe, expect, it } from 'vitest'
import { EXERCISE_BY_ID } from '../data/exercises'
import { advise, groupProgress, hardGroups, mutedAdvice, realRhythm, typicalSession, type AdvisorContext, type Decision, type DecisionChoice } from './advisor'
import { addDays } from './dates'
import { generateProgram } from './program'
import type { Feeling, Workout } from './workout'

// Lundi.
const DAY_ONE = '2001-01-01'
const MINUTE = 60_000

interface Options { minutes?: number; feeling?: Feeling; pause?: number; cardio?: boolean; exerciseId?: string; weightKg?: number; replacedId?: string; skipped?: boolean }

function session(day: number, { minutes = 55, feeling, pause = 160, cardio, exerciseId = 'chest-press', weightKg = 40, replacedId, skipped }: Options = {}): Workout {
  const startedAt = day * 24 * 60 * MINUTE
  return {
    date: addDays(DAY_ONE, day), name: '', templateKey: '', express: false, startedAt, endedAt: startedAt + minutes * MINUTE, feeling,
    exercises: [{
      exerciseId, slot: 'pectoraux', sets: 3, range: [8, 12], restSeconds: 120, feeling, replacedId, skipped,
      done: skipped ? [] : [0, 1, 2].map((i) => ({ weightKg, reps: 10, at: startedAt + i * pause * 1000 })),
    }],
    ...(cardio !== undefined && { cardio: { exerciseId: 'velo', minutes: 10, done: cardio } }),
  }
}

const context = (sessions: Workout[], more: Partial<AdvisorContext> = {}): AdvisorContext => ({
  today: addDays(DAY_ONE, 35), goal: 'perte', trainingDays: [0, 2, 4], sessionMinutes: 60, sessions,
  weighIns: [addDays(DAY_ONE, 34)], library: EXERCISE_BY_ID, ...more,
})
const ids = (advices: ReturnType<typeof advise>) => advices.map((a) => a.id)
/** Séances aux jours donnés (0 = lundi) pendant 5 semaines. */
const weeksOf = (days: number[], options: Options = {}) => [0, 1, 2, 3, 4].flatMap((week) => days.map((day) => session(week * 7 + day, options)))

describe('rythme', () => {
  it('ne dit rien quand le plan est tenu', () => {
    expect(advise(context(weeksOf([0, 2, 4])))).toEqual([])
  })

  it('propose de retirer le jour qui saute le plus souvent', () => {
    const [advice] = advise(context(weeksOf([0, 2])))
    expect(advice).toMatchObject({ id: 'rythme-moins', action: { type: 'days', days: [0, 2] } })
    expect(advice.text).toContain('vendredi')
    expect(advice.text).toContain('2 séances en moyenne pour 3 prévues')
  })

  it('aligne le plan sur les jours où la personne vient vraiment', () => {
    const [advice] = advise(context(weeksOf([1, 3, 5])))
    expect(advice).toMatchObject({ id: 'rythme-jour', action: { type: 'days', days: [1, 3, 5] } })
  })

  it('propose une troisième séance après 4 semaines parfaites à 2 séances', () => {
    const [advice] = advise(context(weeksOf([0, 3], { feeling: 'correct' }), { trainingDays: [0, 3] }))
    expect(advice).toMatchObject({ id: 'rythme-plus', action: { type: 'days', days: [0, 3, 5] } })
    expect(ids(advise(context(weeksOf([0, 3], { feeling: 'dur' }), { trainingDays: [0, 3] })))).not.toContain('rythme-plus')
  })

  it('ne confond pas des vacances avec un rythme trop ambitieux', () => {
    const before = weeksOf([0, 2, 4])
    for (const day of [49, 56, 63]) {
      expect(ids(advise(context(before, { today: addDays(DAY_ONE, day) })))).not.toContain('rythme-moins')
      expect(ids(advise(context([...before, session(day)], { today: addDays(DAY_ONE, day + 1) })))).not.toContain('rythme-moins')
    }
  })

  it('attend 3 semaines entières avant de juger', () => {
    expect(advise(context([session(21), session(23)], { today: addDays(DAY_ONE, 30), weighIns: [addDays(DAY_ONE, 29)] }))).toEqual([])
  })
})

describe('durée et pauses', () => {
  it('montre que le temps part dans les pauses', () => {
    const advice = advise(context(weeksOf([0, 2, 4], { minutes: 78, pause: 260 }))).find((a) => a.id === 'pauses')!
    expect(advice.text).toContain('78 minutes')
    expect(advice.text).toContain('3 min 45')
    expect(advice.text).toContain('2 min conseillées')
  })

  it('sinon propose une durée réaliste', () => {
    const advice = advise(context(weeksOf([0, 2, 4], { minutes: 58 }), { sessionMinutes: 45 })).find((a) => a.id === 'duree')!
    expect(advice.action).toEqual({ type: 'minutes', minutes: 60 })
    expect(ids(advise(context(weeksOf([0, 2, 4], { minutes: 64 }))))).not.toContain('duree')
  })
})

describe('conseils qui se croisent', () => {
  const tiring = (more: Partial<AdvisorContext> = {}) => context(weeksOf([0, 2, 4], { feeling: 'dur' }), more)

  it('ne propose pas d’alléger une séance déjà allégée, et prévient quand c’est le boss', () => {
    expect(ids(advise(tiring({ next: { deload: true, boss: false } })))).not.toContain('fatigue')
    expect(advise(tiring({ next: { deload: false, boss: true } }))[0].text).toContain('boss')
    expect(advise(tiring())[0].text).not.toContain('boss')
  })

  it('juge la durée sur le programme en cours seulement', () => {
    const long = context(weeksOf([0, 2, 4], { minutes: 75 }))
    expect(ids(advise(long))).toContain('duree')
    expect(ids(advise({ ...long, programStart: addDays(DAY_ONE, 33) }))).not.toContain('duree')
  })

  it('oublie un exercice sorti du programme pour comparer les groupes', () => {
    const old = [0, 1, 2, 3].map((day) => session(day, { exerciseId: 'rowing-machine' }))
    const now = Array.from({ length: 12 }, (_, i) => session(7 + i, { weightKg: 40 + i }))
    expect(groupProgress([...old, ...now], EXERCISE_BY_ID).map((g) => g.group)).toEqual(['pectoraux'])
  })
})

describe('ressenti, cardio, pesée', () => {
  it('propose d’alléger après deux séances dures d’affilée', () => {
    const sessions = [...weeksOf([0, 2, 4]).slice(0, -2), session(30, { feeling: 'dur' }), session(32, { feeling: 'dur' })]
    expect(advise(context(sessions))[0]).toMatchObject({ id: 'fatigue', action: { type: 'lighter' } })
  })

  it('signale le cardio qui saute, seulement pour une perte de graisse', () => {
    const sessions = weeksOf([0, 2, 4], { cardio: false })
    expect(ids(advise(context(sessions)))).toContain('cardio')
    expect(ids(advise(context(sessions, { goal: 'muscle' })))).not.toContain('cardio')
    expect(ids(advise(context(weeksOf([0, 2, 4], { cardio: true }))))).not.toContain('cardio')
  })

  it('réclame une pesée après 10 jours sans', () => {
    const advice = advise(context(weeksOf([0, 2, 4]), { weighIns: [addDays(DAY_ONE, 20)] })).find((a) => a.id === 'pesee')!
    expect(advice.text).toContain('15 jours')
    expect(ids(advise(context(weeksOf([0, 2, 4]), { weighIns: [], goal: 'forme' })))).not.toContain('pesee')
  })
})

describe('ce que le coach apprend', () => {
  it('compare les progrès par groupe musculaire', () => {
    const chest = [0, 7, 14, 21, 28].map((day, i) => session(day, { weightKg: 40 + 5 * i }))
    const back = [2, 9, 16, 23, 30].map((day) => session(day, { exerciseId: 'rowing-machine', weightKg: 40 }))
    const sessions = [...chest, ...back, ...[4, 11, 18, 25, 32].map((day) => session(day, { exerciseId: 'planche' }))]
    expect(groupProgress(sessions, EXERCISE_BY_ID)).toEqual([
      { group: 'pectoraux', progress: 0.35, exercises: 1 },
      { group: 'dos', progress: 0, exercises: 1 },
    ])
    const advice = advise(context(sessions)).find((a) => a.id === 'retard')!
    expect(advice.action).toEqual({ type: 'extra-set', group: 'dos' })
    expect(advice.text).toContain('pectoraux +35 %')
  })

  it('retient un remplacement fait à chaque fois', () => {
    const sessions = weeksOf([0, 2, 4], { exerciseId: 'pompes-inclinees', replacedId: 'chest-press' })
    const advice = advise(context(sessions)).find((a) => a.id === 'remplace')!
    expect(advice.action).toEqual({ type: 'swap', from: 'chest-press', to: 'pompes-inclinees' })
  })

  it('propose un autre exercice à la place de celui qui est toujours passé', () => {
    const advice = advise(context(weeksOf([0, 2, 4], { skipped: true }))).find((a) => a.id === 'remplace')!
    expect(advice.action).toEqual({ type: 'swap', from: 'chest-press', to: 'pompes-inclinees' })
  })

  const { templates } = generateProgram(
    { goal: 'perte', trainingDays: [0, 2, 4], sessionMinutes: 60, equipment: ['machine', 'poulie', 'halteres', 'cardio'], constraints: [] },
    EXERCISE_BY_ID,
    DAY_ONE,
  )

  it('ne propose une série de plus que si la durée réelle le permet', () => {
    const history = (minutes: number) => [
      ...[0, 7, 14, 21, 28].map((day, i) => session(day, { weightKg: 40 + 5 * i, minutes })),
      ...[2, 9, 16, 23, 30].map((day) => session(day, { exerciseId: 'rowing-machine', weightKg: 40, minutes })),
    ]
    const retard = (minutes: number) => advise(context(history(minutes), { templates })).find((a) => a.id === 'retard')!
    expect(retard(55).action).toEqual({ type: 'extra-set', group: 'dos' })
    expect(retard(64).action).toBeUndefined()
    expect(retard(64).text).toContain('tes séances durent déjà 64 minutes pour 60 prévues')
  })

  it('propose une série de moins au groupe jugé dur 3 séances de suite', () => {
    const hard = [0, 2, 4].map((day) => session(day, { feeling: 'dur' }))
    expect(hardGroups(hard, EXERCISE_BY_ID)).toEqual(['pectoraux'])
    expect(hardGroups([...hard, session(7, { feeling: 'correct' })], EXERCISE_BY_ID)).toEqual([])
    expect(hardGroups(hard.slice(1), EXERCISE_BY_ID)).toEqual([])
    // Dur mais en progrès : l'entraînement marche, on n'y touche pas.
    expect(hardGroups([0, 2, 4, 7, 9].map((day, i) => session(day, { feeling: 'dur', weightKg: 40 + 5 * i })), EXERCISE_BY_ID)).toEqual([])
    const tired = context(weeksOf([0, 2, 4], { feeling: 'dur' }), { templates })
    // Un seul allègement à la fois : la séance allégée d'abord.
    expect(ids(advise(tired))).toContain('fatigue')
    expect(ids(advise(tired))).not.toContain('trop-dur')
    const decisions = [{ date: tired.today, adviceId: 'fatigue' as const, choice: 'later' as const, label: '' }]
    const advice = advise({ ...tired, decisions }).find((a) => a.id === 'trop-dur')!
    expect(advice.action).toEqual({ type: 'fewer-sets', group: 'pectoraux' })
    expect(advice.text).toContain('pectoraux durs 3 séances de suite')
  })

  it('ne propose plus un remplacement déjà inscrit au programme, ni un exercice infaisable', () => {
    const replaced = weeksOf([0, 2, 4], { exerciseId: 'pompes-inclinees', replacedId: 'chest-press' })
    const without = templates.map((t) => ({ ...t, exercises: t.exercises.filter((e) => e.exerciseId !== 'chest-press') }))
    expect(ids(advise(context(replaced, { templates: without })))).not.toContain('remplace')
    // Les pompes sont déjà dans la séance : le coach passe au remplaçant suivant, s'il est faisable dans cette salle.
    const both = templates.map((t) => ({ ...t, exercises: t.exercises.map((e) => (e.slot === 'gainage' ? { ...e, exerciseId: 'pompes-inclinees' } : e)) }))
    const skipped = (equipment: AdvisorContext['equipment']) =>
      advise(context(weeksOf([0, 2, 4], { skipped: true }), { templates: both, equipment })).find((a) => a.id === 'remplace')
    expect(skipped(['machine'])?.action).toEqual({ type: 'swap', from: 'chest-press', to: 'pec-deck' })
    expect(skipped([])).toBeUndefined()
  })

  it('reprend la décision sur les calories', () => {
    const energy = { status: 'baisse', note: 'note du coach' } as AdvisorContext['energy']
    expect(advise(context(weeksOf([0, 2, 4]), { energy }))[0]).toMatchObject({ id: 'energie', text: 'note du coach' })
  })
})

describe('réponses aux conseils', () => {
  const sessions = weeksOf([0, 2])
  const today = addDays(DAY_ONE, 35)
  const answer = (choice: DecisionChoice, daysAgo: number): Decision =>
    ({ date: addDays(today, -daysAgo), adviceId: 'rythme-moins', choice, label: '' })
  const after = (choice: DecisionChoice, daysAgo: number) => ids(advise(context(sessions, { decisions: [answer(choice, daysAgo)] })))

  it('une série ajoutée n’est pas retirée la semaine suivante', () => {
    const answer = (choice: DecisionChoice) => [...mutedAdvice([{ date: DAY_ONE, adviceId: 'retard', choice, label: '' }], addDays(DAY_ONE, 7))]
    expect(answer('applied')).toEqual(['retard', 'trop-dur'])
    expect(answer('later')).toEqual(['retard'])
  })

  it('« Plus tard » fait taire le conseil 14 jours', () => {
    expect(after('later', 0)).not.toContain('rythme-moins')
    expect(after('later', 13)).not.toContain('rythme-moins')
    expect(after('later', 14)).toContain('rythme-moins')
  })

  it('un réglage appliqué laisse 4 semaines avant d’en reparler', () => {
    expect(after('applied', 27)).not.toContain('rythme-moins')
    expect(after('applied', 28)).toContain('rythme-moins')
  })

  it('répondre à un conseil fait taire ceux qui touchent le même réglage', () => {
    expect([...mutedAdvice([answer('applied', 0)], today)]).toEqual(['rythme-moins', 'rythme-jour', 'rythme-plus'])
  })
})

describe('ce que le coach sait', () => {
  it('rend le rythme, la durée et la pause habituels', () => {
    const sessions = weeksOf([0, 2], { minutes: 50, pause: 200 })
    expect(realRhythm(sessions, addDays(DAY_ONE, 33))).toBe(2)
    expect(typicalSession(sessions)).toMatchObject({ sessions: 5, minutes: 50, pauses: { real: 160, planned: 120 } })
  })

  it('attend assez de recul', () => {
    expect(realRhythm([session(0)], addDays(DAY_ONE, 7))).toBeNull()
    expect(typicalSession([session(0), session(2)])).toBeNull()
  })
})
