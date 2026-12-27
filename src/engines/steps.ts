// Pas du jour : saisis à la main ou collés depuis le raccourci qui lit l'app Santé.

export const STEP_GOAL = 7000
/** Jours à l'objectif demandés par la quête de la semaine. */
export const STEP_QUEST_DAYS = 3
const MAX_STEPS = 100_000

/**
 * Lit un total de pas, tel que saisi ou copié (« 2324 », « 2 324 pas », « 2324 count »).
 * Tout autre texte est refusé : le presse-papiers peut contenir n'importe quoi.
 */
export function readSteps(text: string): number | null {
  const match = /^(\d+(?:[.,]\d+)?)(?:count|pas|steps|nombre)?$/i.exec(text.trim().replace(/[ \u00a0\u202f]/g, ''))
  if (!match) return null
  const steps = Math.round(Number(match[1].replace(',', '.')))
  return steps <= MAX_STEPS ? steps : null
}
