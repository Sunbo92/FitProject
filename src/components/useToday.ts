import { useEffect, useState } from 'react'
import { toIsoDate } from '../engines/dates'

/**
 * Date du jour. iOS garde l'app ouverte en arrière-plan plusieurs jours : sans ce suivi,
 * elle afficherait encore la veille au retour. Utilisé dans App, qui redessine tous les écrans.
 */
export function useToday(): string {
  const [today, setToday] = useState(() => toIsoDate(new Date()))
  useEffect(() => {
    const check = () => setToday(toIsoDate(new Date()))
    const timer = setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('pageshow', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      window.removeEventListener('pageshow', check)
    }
  }, [])
  return today
}
