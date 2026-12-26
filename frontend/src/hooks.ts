import { useCallback, useState, useSyncExternalStore } from 'react'
import { messageOf } from './api'

/** Runs something the user asked for, and remembers whether it is still busy or failed. */
export function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const run = async (action: () => Promise<void>) => {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (failure) {
      setError(messageOf(failure))
    } finally {
      setBusy(false)
    }
  }

  return { busy, error, run }
}

/** True from this width. 48rem is the md: size of Tailwind, 80rem is xl:. */
export function useIsWide(width: '48rem' | '80rem'): boolean {
  const media = `(width >= ${width})`
  const subscribe = useCallback((listener: () => void) => {
    const query = window.matchMedia(media)
    query.addEventListener('change', listener)
    return () => query.removeEventListener('change', listener)
  }, [media])
  return useSyncExternalStore(subscribe, () => window.matchMedia(media).matches)
}
