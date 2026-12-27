import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useMemo } from 'react'
import { db } from '../db/db'
import { loadGame, syncQuests } from '../db/game'
import { toIsoDate } from '../engines/dates'
import { computeGame, type Game, type GameData } from '../engines/game'

export interface GameState {
  data: GameData
  game: Game
  /** Succès et niveaux déjà fêtés. */
  celebrated: string[]
}

/** Tient les quêtes à jour et recalcule le jeu ; à utiliser une seule fois, dans App. `undefined` pendant la lecture. */
export function useGame(): GameState | undefined {
  const today = toIsoDate(new Date())
  const loaded = useLiveQuery(() => loadGame(db, today), [today])
  // Programme, menus et placards ne sont pas dans les données du jeu, mais décident des quêtes.
  const trigger = useLiveQuery(
    () => Promise.all([db.programs.count(), db.weeklyMenus.toArray(), db.pantry.count(), db.quests.count()]),
    [],
  )
  useEffect(() => {
    void syncQuests(db, today)
  }, [today, trigger])
  return useMemo(() => {
    if (!loaded) return undefined
    const { celebrated, ...data } = loaded
    return { data, game: computeGame(data), celebrated }
  }, [loaded])
}
