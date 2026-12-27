import { useRegisterSW } from 'virtual:pwa-register/react'

export function UpdateBanner() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW()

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
