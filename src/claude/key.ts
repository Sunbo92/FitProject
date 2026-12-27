import { looksLikeKey } from '../engines/mealPhoto'

// Clé d'API de l'utilisateur : seulement dans le stockage de ce téléphone, hors de Dexie donc hors de la sauvegarde.
const STORAGE_KEY = 'fitcoach.claudeKey'

export const readKey = (): string | null => localStorage.getItem(STORAGE_KEY)

/** Faux si le texte n'est pas une clé développeur. */
export function saveKey(text: string): boolean {
  const key = text.trim()
  if (!looksLikeKey(key)) return false
  localStorage.setItem(STORAGE_KEY, key)
  return true
}

export const forgetKey = () => localStorage.removeItem(STORAGE_KEY)
