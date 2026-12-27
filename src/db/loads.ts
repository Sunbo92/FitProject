import { addDays } from '../engines/dates'
import type { Load } from '../engines/loads'
import { weekStart } from '../engines/tracking'
import type { AppDatabase } from './db'
import { loadPlan, postponeSession } from './program'
import { finishedSessions } from './workout'

/** Complète ce que l'on sait d'un exercice. */
export async function saveLoad(db: AppDatabase, id: string, values: Partial<Omit<Load, 'id'>>): Promise<void> {
  await db.transaction('rw', db.loads, async () => {
    await db.loads.put({ ...(await db.loads.get(id)), ...values, id })
  })
}

/** Fixe la charge de départ : la progression repart de là. */
export function setStartingLoad(db: AppDatabase, id: string, found: Pick<Load, 'weightKg' | 'maxKg'>, date: string, at: number): Promise<void> {
  return saveLoad(db, id, { ...found, date, at, trials: undefined, guessKg: undefined })
}

/** Garde des estimations faites à la maison ; elles restent à vérifier à la salle. */
export async function saveGuesses(db: AppDatabase, guesses: { id: string; guessKg: number }[]): Promise<void> {
  await db.transaction('rw', db.loads, async () => {
    for (const { id, guessKg } of guesses) await saveLoad(db, id, { guessKg, trials: undefined })
  })
}

/**
 * Fin de la séance de calibrage : gain d'XP (une seule fois), et la séance prévue ce jour-là
 * (ou manquée) passe au jour choisi suivant.
 */
export async function finishCalibration(db: AppDatabase, today: string): Promise<void> {
  const tables = [db.quests, db.plannedSessions, db.sessions, db.measures, db.profile, db.programs]
  await db.transaction('rw', tables, async () => {
    const period = weekStart(today)
    if ((await db.quests.where('type').equals('calibrage').count()) === 0) {
      await db.quests.add({ type: 'calibrage', target: 1, period, status: 'done' })
    }
    // Deux passages : une séance manquée reprend d'abord aujourd'hui, puis cède la place.
    for (let pass = 0; pass < 2; pass++) {
      const plan = await loadPlan(db, today)
      const due = plan?.missed[0] ?? plan?.upcoming[0]
      if (due && due.date <= today) await postponeSession(db, due.id, today)
    }
    // L'objectif de la semaine suit : le calibrage a pris la place d'une séance.
    const main = await db.quests.where('period').equals(period).filter((q) => q.type === 'semaine').first()
    const plan = await loadPlan(db, today)
    if (main && plan) {
      const end = addDays(period, 6)
      const done = (await finishedSessions(db)).filter((s) => s.date >= period && s.date <= end).length
      const target = Math.max(1, done + plan.upcoming.filter((s) => s.date <= end).length)
      if (target < main.target) await db.quests.update(main.id, { target })
    }
  })
}
