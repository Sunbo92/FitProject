import { useEffect, useState } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'

export function UpdateBanner() {
  const [registration, setRegistration] = useState<ServiceWorkerRegistration>()
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({ onRegisteredSW: (_url, registered) => setRegistration(registered) })

  // iOS garde l'app ouverte plusieurs jours : on cherche aussi une nouvelle version à chaque retour.
  useEffect(() => {
    if (!registration) return
    const check = () => {
      if (document.visibilityState === 'visible') registration.update().catch(() => undefined) // hors ligne
    }
    document.addEventListener('visibilitychange', check)
    return () => document.removeEventListener('visibilitychange', check)
  }, [registration])

  if (!needRefresh) return null
  return (
    <div className="banner" role="status">
      Nouvelle version disponible
      <button type="button" onClick={() => void updateServiceWorker(true)}>
        Mettre à jour
      </button>
    </div>
  )
}
