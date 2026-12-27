import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { EXERCISE_BY_ID } from '../data/exercises'
import { coachMessage, reportDue, weekReport, type MessageKind } from '../engines/coach'
import { addDays, weekday } from '../engines/dates'
import { computeGame } from '../engines/game'
import type { Profile } from '../engines/profile'
import { isBossSession, isDeloadWeek } from '../engines/program'
import { prescribe, suggestSet } from '../engines/progression'
import { logSet } from '../engines/workout'
import { AppDatabase } from './db'
import { loadGame, markReportRead, syncQuests } from './game'
import { createMenu } from './menu'
import { loadPlan, saveProfile, skipCalibration } from './program'
import { saveMeasure } from './tracking'
import { activeSession, finishedSessions, finishSession, startSession, updateSession } from './workout'

const MONDAY = '2001-01-01'
const profile: Profile = {
  id: 1, sex: 'femme', birthYear: 1970, heightCm: 170, weightKg: 70,
  goal: 'perte', why: 'monter les escaliers', target: '', trainingDays: [0, 2, 4], sessionMinutes: 60,
  equipment: ['machine', 'poulie', 'halteres', 'cardio'], constraints: [], food: { servings: 1, excluded: [] },
}

/** Programme sans séances de calibrage : elles ont leurs propres tests. */
async function saveWithoutCalibration(...args: Parameters<typeof saveProfile>) {
  await saveProfile(...args)
  await skipCalibration(args[0])
}

let db: AppDatabase
let count = 0
beforeEach(() => {
  db = new AppDatabase(`jeu-${count++}`)
})
afterEach(() => db.delete())

const mainQuest = async (period: string) => (await db.quests.where('period').equals(period).toArray()).find((q) => q.type === 'semaine')

/** Fait la séance du jour en suivant exactement les consignes du coach. */
async function train(today: string) {
  const plan = (await loadPlan(db, today))!
  const now = Date.parse(today)
  // Comme sur l'écran Aujourd'hui : une séance manquée passe d'abord.
  const { templateKey } = plan.missed[0] ?? plan.upcoming[0]
  const id = await startSession(db, plan.program.templates.find((t) => t.key === templateKey)!, today, now)
  const sessions = await finishedSessions(db)
  const session = (await activeSession(db))!
  for (const [index, entry] of session.exercises.entries()) {
    const exercise = EXERCISE_BY_ID.get(entry.exerciseId)!
    const target = prescribe(exercise, entry, { sessions, date: today, deload: session.deload, bodyWeightKg: 70 })
    for (let i = 0; i < entry.sets; i++) {
      const current = (await db.sessions.get(id))!.exercises[index]
      await updateSession(db, id, (w) => logSet(w, index, { ...suggestSet(current, target), at: now }))
    }
  }
  await updateSession(db, id, (w) => ({ ...w, ...(w.cardio && { cardio: { ...w.cardio, done: true } }) }))
  await finishSession(db, id, now + 3_600_000, { feeling: 'correct' })
}

describe('quêtes enregistrées', () => {
  it('ne demandent pas de faire mieux au retour d’une longue absence', async () => {
    await saveWithoutCalibration(db, profile, MONDAY)
    await train(MONDAY)
    await train('2001-01-03')
    await syncQuests(db, '2001-01-08')
    await syncQuests(db, '2001-02-05')
    const types = async (period: string) => (await db.quests.where('period').equals(period).toArray()).map((q) => q.type)
    expect(await types('2001-01-08')).toContain('mieux')
    expect(await types('2001-02-05')).not.toContain('mieux')
  })

  it('se créent une seule fois par semaine, même en cas d’appels simultanés', async () => {
    await syncQuests(db, MONDAY)
    expect(await db.quests.count()).toBe(0)
    await saveWithoutCalibration(db, profile, MONDAY)
    await Promise.all([syncQuests(db, MONDAY), syncQuests(db, MONDAY)])
    const quests = await db.quests.toArray()
    expect(quests.map((q) => q.type).filter((t) => t === 'semaine')).toHaveLength(1)
    expect(quests).toHaveLength(3)
    expect(await mainQuest(MONDAY)).toMatchObject({ target: 3 })
  })

  it('l’objectif suit un nouveau programme, et reste figé ensuite', async () => {
    await saveWithoutCalibration(db, profile, MONDAY)
    await syncQuests(db, MONDAY)
    await saveProfile(db, { ...profile, trainingDays: [0, 3] }, MONDAY)
    await syncQuests(db, MONDAY)
    expect(await mainQuest(MONDAY)).toMatchObject({ target: 2 })
    await syncQuests(db, '2001-01-05')
    expect(await mainQuest(MONDAY)).toMatchObject({ target: 2 })
  })

  it('un menu créé valide sa quête', async () => {
    await saveWithoutCalibration(db, profile, MONDAY)
    await db.quests.bulkAdd([{ type: 'menu', target: 1, period: MONDAY, status: 'active' }])
    await syncQuests(db, MONDAY)
    expect((await db.quests.where('type').equals('menu').first())!.status).toBe('active')
    await createMenu(db, MONDAY, MONDAY, { target: { calories: 2000, protein: 130 }, excluded: [], seed: 1 })
    await syncQuests(db, MONDAY)
    expect((await db.quests.where('type').equals('menu').first())!.status).toBe('done')
  })

  it('le bilan ne rapporte qu’une fois', async () => {
    await markReportRead(db, MONDAY)
    await markReportRead(db, MONDAY)
    expect(computeGame(await loadGame(db, MONDAY)).xp).toBe(20)
  })

  it('le ton du coach survit à une modification du questionnaire', async () => {
    await saveWithoutCalibration(db, profile, MONDAY)
    await db.profile.update(1, { tone: 'exigeant' })
    await saveWithoutCalibration(db, profile, MONDAY)
    expect((await db.profile.get(1))!.tone).toBe('exigeant')
  })
})

describe('historique simulé de 8 semaines', () => {
  // Une séance manquée puis rattrapée décale la fin du programme au lundi de la 9e semaine.
  it('déclenche les bons messages, jalons, boss et bilans', async () => {
    await saveWithoutCalibration(db, profile, MONDAY)
    const messages = new Map<string, MessageKind>()
    const levels: number[] = []
    const reports: string[] = []

    for (let day = 0; day < 63; day++) {
      const today = addDays(MONDAY, day)
      const week = Math.floor(day / 7)
      await syncQuests(db, today)
      if (weekday(today) === 0 && day > 0) await saveMeasure(db, today, { weightKg: 70 - 0.3 * week })

      const plan = (await loadPlan(db, today))!
      const [next] = plan.upcoming
      const state = await loadGame(db, today)
      const game = computeGame(state)
      messages.set(today, coachMessage({
        today, game, goal: 'perte', why: profile.why, measures: state.measures, library: EXERCISE_BY_ID,
        ...(next && { next: { date: next.date, name: 'A', deload: isDeloadWeek(next.week), boss: isBossSession(next, plan.upcoming) } }),
      }).kind)

      const due = reportDue(game, state.quests.filter((q) => q.type === 'bilan').map((q) => q.period), today)
      if (due) {
        reports.push(weekReport(game, state.measures, due, EXERCISE_BY_ID, 'perte').boss ?? '-')
        await markReportRead(db, due)
      }
      // Une séance manquée en semaine 6, le vendredi.
      if (next?.date === today && day !== 39) await train(today)
      if (weekday(today) === 6) levels.push(computeGame(await loadGame(db, today)).level)
    }

    const game = computeGame(await loadGame(db, addDays(MONDAY, 62)))
    const sessions = await finishedSessions(db)
    expect(sessions).toHaveLength(24)

    // Boss : la dernière séance des semaines 4 et 8, à charge normale ; les deux autres sont allégées.
    expect(sessions.filter((s) => s.boss).map((s) => s.date)).toEqual(['2001-01-26', '2001-02-26'])
    expect(sessions.filter((s) => s.deload)).toHaveLength(4)
    expect(sessions.some((s) => s.boss && s.deload)).toBe(false)
    expect(reports).toEqual(['-', '-', '-', 'beaten', '-', '-', '-', '-', 'beaten'])

    expect(messages.get(MONDAY)).toBe('debut')
    expect(messages.get('2001-01-02')).toBe('veille')
    expect(messages.get('2001-01-22')).toBe('allegee')
    expect(messages.get('2001-01-25')).toBe('veille')
    expect(messages.get('2001-01-26')).toBe('boss')
    expect([...messages.values()]).toEqual(expect.arrayContaining(['jour', 'record', 'semaine']))
    expect([...messages.values()]).not.toContain('retour')

    // La séance manquée use le joker de février : la série continue.
    expect(game.weeks.map((w) => w.success)).toEqual([true, true, true, true, true, false, true, true, true])
    expect(game.weeks[5].joker).toBe(true)
    expect(game.streak).toEqual({ current: 8, best: 8 })
    expect(game.achievements).toEqual(
      expect.arrayContaining(['premiere-seance', 'dix-seances', 'premier-record', 'une-tonne', 'premier-mois', 'premier-kilo', 'premier-boss', 'deux-mois']),
    )
    expect(game.strength).toBeGreaterThan(105)

    // Les premiers niveaux tombent vite, puis environ un par semaine, sans jamais redescendre.
    expect(levels[0]).toBeGreaterThanOrEqual(2)
    expect(levels).toEqual(levels.toSorted((a, b) => a - b))
    expect(levels.at(-1)).toBeGreaterThanOrEqual(8)
    expect(levels.at(-1)).toBeLessThanOrEqual(20)

    // Trois semaines plus tard : message de retour avec la raison personnelle, XP intacte.
    const later = await loadGame(db, '2001-03-18')
    const back = computeGame(later)
    const message = coachMessage({ today: '2001-03-18', game: back, goal: 'perte', why: profile.why, measures: later.measures, library: EXERCISE_BY_ID })
    expect(message).toMatchObject({ kind: 'retour', text: expect.stringContaining(profile.why) })
    expect(back.xp).toBe(game.xp)
  })
})
