import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react'
import { Button } from './controls'
import { Icon, type IconName } from './Icon'

const TONES = {
  settled: { colour: 'text-settled', icon: 'check' },
  broken: { colour: 'text-broken', icon: 'broken' },
  waiting: { colour: 'text-waiting', icon: 'clock' },
  plain: { colour: 'text-muted', icon: 'close' },
} satisfies Record<string, { colour: string; icon: IconName }>

export type Tone = keyof typeof TONES

/** Always an icon and a word, never a colour alone. */
export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  const { colour, icon } = TONES[tone]
  return (
    <span className={`inline-flex items-center gap-1.5 align-middle text-sm font-semibold whitespace-nowrap ${colour}`}>
      <Icon name={icon} className="size-4" />
      {children}
    </span>
  )
}

export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="flex gap-2.5 rounded-control border border-broken-mark/25 bg-broken-wash py-2.5 pr-3 pl-3 text-broken">
      <Icon name="broken" className="mt-0.5 size-5" />
      <div className="min-w-0 break-words">{children}</div>
    </div>
  )
}

export function Panel({ className = '', children }: { className?: string; children: ReactNode }) {
  return <div className={`rounded-panel border border-line bg-surface ${className}`}>{children}</div>
}

export function PageTitle({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <header className="full-bleed relative -mt-6 mb-6 flex min-h-22 flex-wrap items-center justify-between gap-x-6 gap-y-3 bg-surface py-4 md:-mt-8">
      <div>
        <h1 className="text-2xl leading-tight font-bold text-ink">{title}</h1>
        <p className="mt-0.5 max-w-prose text-muted">{children}</p>
      </div>
      {action}
    </header>
  )
}

export function EmptyState({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 p-6 md:p-10">
      <h2 className="text-xl font-bold text-ink">{title}</h2>
      <p className="max-w-prose text-muted">{children}</p>
      {action}
    </div>
  )
}

/** Grey shapes where the content will be, so that the page does not jump. */
export function Skeleton() {
  return (
    <div role="status" className="space-y-4">
      <span className="sr-only">Loading</span>
      <div className="h-44 animate-breathe rounded-panel bg-sunken" />
      <div className="h-11 w-72 max-w-full animate-breathe rounded-control bg-sunken" />
      <div className="space-y-px overflow-hidden rounded-panel">
        {[0, 1, 2, 3, 4].map((row) => <div key={row} className="h-14 animate-breathe bg-sunken" />)}
      </div>
    </div>
  )
}

/** If a refresh fails, the old data stays and the error is shown above it. */
export function Loaded<T>({ data, error, reload, children }: {
  data: T | null
  error: string | null
  reload: () => Promise<void>
  children: (data: T) => ReactNode
}) {
  return (
    <>
      {error && (
        <div className="mb-6 space-y-3">
          <ErrorNote>{error}</ErrorNote>
          <Button look="plain" onClick={() => void reload()}>Try again</Button>
        </div>
      )}
      {data !== null ? children(data) : !error && <Skeleton />}
    </>
  )
}

interface Toast {
  id: number
  text: string
}

let toasts: Toast[] = []
let lastToastId = 0
const toastListeners = new Set<() => void>()

function setToasts(next: Toast[]) {
  toasts = next
  toastListeners.forEach((listener) => listener())
}

/** A short message that something worked. Errors stay next to what failed instead. */
export function showToast(text: string) {
  setToasts([...toasts, { id: ++lastToastId, text }].slice(-3))
}

/** The next person must not see the messages of the previous one. */
export const clearToasts = () => setToasts([])

export function Toasts() {
  const shown = useSyncExternalStore(
    (listener) => {
      toastListeners.add(listener)
      return () => toastListeners.delete(listener)
    },
    () => toasts,
  )
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-4 bottom-24 z-30 flex flex-col items-center gap-2 md:right-6 md:bottom-6 md:left-auto md:items-end">
      {shown.map((toast) => <ToastCard key={toast.id} toast={toast} />)}
    </div>
  )
}

const TOAST_TIME = 6000

function ToastCard({ toast: { id, text } }: { toast: Toast }) {
  const [held, setHeld] = useState(false)
  const close = () => setToasts(toasts.filter((toast) => toast.id !== id))

  useEffect(() => {
    if (held) {
      return
    }
    const timer = setTimeout(() => setToasts(toasts.filter((toast) => toast.id !== id)), TOAST_TIME)
    return () => clearTimeout(timer)
  }, [id, held])

  return (
    <div
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      className="pointer-events-auto flex max-w-md animate-toast items-center gap-3 rounded-panel bg-ink py-2 pr-2 pl-4 text-white shadow-raised"
    >
      <Icon name="check" className="size-5 text-ink-pale" />
      <p>{text}</p>
      <button type="button" aria-label="Close message" onClick={close} className="flex size-9 items-center justify-center rounded-control hover:bg-white/10">
        <Icon name="close" className="size-4" />
      </button>
    </div>
  )
}
