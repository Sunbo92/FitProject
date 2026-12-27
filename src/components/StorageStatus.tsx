import { useEffect, useState } from 'react'
import { db } from '../db/db'
import { requestPersistentStorage } from '../db/storage'

export function StorageStatus() {
  const [status, setStatus] = useState('Vérification…')

  useEffect(() => {
    void (async () => {
      try {
        await db.open()
        const persistent = await requestPersistentStorage()
        setStatus(
          persistent
            ? 'Base locale prête, stockage protégé.'
            : 'Base locale prête. Stockage non protégé pour l’instant.',
        )
      } catch {
        setStatus('Impossible d’ouvrir la base locale.')
      }
    })()
  }, [])

  return <p>{status} Tout reste sur ce téléphone.</p>
}
