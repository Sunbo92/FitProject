import { useEffect, useState } from 'react'

export type WakeLockState = 'off' | 'active' | 'unsupported' | 'refused'

/** Garde l'écran allumé tant que `wanted` est vrai, et reprend au retour dans l'app. */
export function useWakeLock(wanted: boolean): WakeLockState {
  const [state, setState] = useState<WakeLockState>('off')

  useEffect(() => {
    if (!wanted) return
    if (!('wakeLock' in navigator)) {
      setState('unsupported')
      return
    }
    let sentinel: WakeLockSentinel | null = null
    let cancelled = false

    const acquire = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const lock = await navigator.wakeLock.request('screen')
        if (cancelled) return void lock.release()
        sentinel = lock
        setState('active')
        lock.addEventListener('release', () => {
          if (!cancelled) setState('off')
        })
      } catch {
        if (!cancelled) setState('refused')
      }
    }

    void acquire()
    document.addEventListener('visibilitychange', acquire)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', acquire)
      void sentinel?.release()
      setState('off')
    }
  }, [wanted])

  return state
}
