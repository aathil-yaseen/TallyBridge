import { useEffect, useSyncExternalStore } from 'react'
import { getCorrections, getLedger, getMatching, messageOf } from './api'

interface Snapshot<T> {
  data: T | null
  error: string | null
}

export interface Resource<T> {
  subscribe: (listener: () => void) => () => void
  read: () => Snapshot<T>
  /** Loads now, even if an older request is still running. Use it after a change. */
  refresh: () => Promise<void>
  /** Loads unless a request is already running. Use it when a screen opens. */
  visit: () => Promise<void>
  /** The data is out of date. It loads again now if a screen shows it, and otherwise when one opens. */
  expire: () => void
  /** Forgets the data and loads nothing. */
  clear: () => void
}

/** Keeps the last answer, so a screen opens at once and then updates itself. */
function createResource<T>(load: () => Promise<T>): Resource<T> {
  const empty: Snapshot<T> = { data: null, error: null }
  const listeners = new Set<() => void>()
  let snapshot = empty
  let running: Promise<void> | null = null
  let newest = 0

  const publish = (next: Snapshot<T>) => {
    snapshot = next
    listeners.forEach((listener) => listener())
  }

  const refresh = () => {
    const mine = ++newest
    const request = load()
      .then(
        (data): Snapshot<T> => ({ data, error: null }),
        (error: unknown): Snapshot<T> => ({ data: snapshot.data, error: messageOf(error) }),
      )
      .then((next) => {
        if (mine === newest) { // An answer that is older than another request, or than a sign-out, is thrown away.
          running = null
          publish(next)
        }
      })
    running = request
    return request
  }

  const clear = () => {
    newest++
    running = null
    publish(empty)
  }

  return {
    subscribe: (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    read: () => snapshot,
    refresh,
    visit: () => running ?? refresh(),
    expire: () => {
      clear()
      if (listeners.size > 0) {
        void refresh()
      }
    },
    clear,
  }
}

export const matching = createResource(getMatching)
export const corrections = createResource(getCorrections)
export const ledger = createResource(getLedger)

/** Forgets everything, so that the next person never sees the data of the previous one. */
export function clearAll() {
  matching.clear()
  corrections.clear()
  ledger.clear()
}

export function useResource<T>(resource: Resource<T>) {
  const { data, error } = useSyncExternalStore(resource.subscribe, resource.read)
  useEffect(() => {
    void resource.visit()
  }, [resource])
  return { data, error, reload: resource.refresh }
}

/** The payments and the corrections together. If both fail for the same reason, it is said once. */
export function useDecidedReport() {
  const report = useResource(matching)
  const list = useResource(corrections)
  const errors = new Set([report.error, list.error].filter((error) => error !== null))
  return {
    data: report.data && list.data ? { report: report.data, corrections: list.data } : null,
    error: errors.size > 0 ? [...errors].join(' ') : null,
    reload: async () => {
      await Promise.all([report.reload(), list.reload()])
    },
  }
}
