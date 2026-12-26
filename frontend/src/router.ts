import { useMemo, useSyncExternalStore } from 'react'

/** An address such as #/payments?status=matched has the path "payments" and the parameter status. */
export interface Route {
  path: string
  params: URLSearchParams
}

const listeners = new Set<() => void>()

function subscribe(listener: () => void) {
  listeners.add(listener)
  window.addEventListener('hashchange', listener)
  window.addEventListener('popstate', listener)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('hashchange', listener)
    window.removeEventListener('popstate', listener)
  }
}

function parse(hash: string): Route {
  const [path = '', query = ''] = hash.replace(/^#\/?/, '').split('?')
  return { path, params: new URLSearchParams(query) }
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  return useMemo(() => parse(hash), [hash])
}

/** Parameters without a value are left out. */
export function href(path: string, params: Record<string, string | null | undefined> = {}): string {
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries(params)) {
    if (value) {
      query.set(name, value)
    }
  }
  return `#/${path}${query.size > 0 ? `?${query}` : ''}`
}

/** Changes some parameters of the open page and keeps the others. The Back button skips these changes. */
export function setParams(changes: Record<string, string | null>) {
  const { path, params } = parse(window.location.hash)
  window.history.replaceState(null, '', href(path, { ...Object.fromEntries(params), ...changes }))
  listeners.forEach((listener) => listener())
}
