import { type ComponentProps, type ReactNode, useLayoutEffect, useRef, useState } from 'react'
import { Icon, type IconName } from './Icon'

const LOOKS = {
  main: 'bg-ink-mark text-white hover:bg-[#1f66b4]',
  plain: 'border border-line-strong/60 bg-surface text-ink hover:border-line-strong hover:bg-ink-wash',
  quiet: 'text-ink hover:bg-ink-wash',
}

const BUTTON = 'inline-flex min-h-11 items-center justify-center gap-2 rounded-control px-4 font-semibold whitespace-nowrap '
  + 'transition duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-55 md:min-h-10'

type Look = keyof typeof LOOKS

export function Button({ look = 'main', busy = false, className = '', disabled, children, ...props }: {
  look?: Look
  busy?: boolean
} & ComponentProps<'button'>) {
  return (
    <button
      type="button"
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`${BUTTON} ${LOOKS[look]} ${className}`}
      {...props}
    >
      {busy && <span aria-hidden="true" className="size-4 animate-spin rounded-full border-2 border-current border-r-transparent" />}
      {children}
    </button>
  )
}

export function ButtonLink({ look = 'main', className = '', ...props }: { look?: Look } & ComponentProps<'a'>) {
  return <a className={`${BUTTON} ${LOOKS[look]} ${className}`} {...props} />
}

export function IconButton({ icon, label, className = '', ...props }: {
  icon: IconName
  label: string
} & ComponentProps<'button'>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`inline-flex size-11 shrink-0 items-center justify-center rounded-control transition duration-150 disabled:opacity-40 md:size-10 ${className}`}
      {...props}
    >
      <Icon name={icon} />
    </button>
  )
}

/** The area that can be pressed is bigger than the words. */
export function TextLink({ className = '', ...props }: ComponentProps<'a'>) {
  return (
    <a
      className={`relative font-semibold text-ink underline after:absolute after:-inset-x-1 after:-inset-y-2.5 decoration-ink-mark/40 underline-offset-4 transition hover:decoration-ink ${className}`}
      {...props}
    />
  )
}

export const FIELD = 'h-11 w-full rounded-control border border-line-strong/70 bg-surface px-3 transition '
  + 'placeholder:text-muted hover:border-line-strong md:h-10'

export function Field({ label, className = '', children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-sm font-semibold text-muted">{label}</span>
      {children}
    </label>
  )
}

export interface Choice {
  name: string
  count: number
  href: string
  current: boolean
}

/** Links that look like one switch. They are links, so that every choice has its own address. */
export function Choices({ label, choices }: { label: string; choices: Choice[] }) {
  const nav = useRef<HTMLElement>(null)
  const current = choices.findIndex((choice) => choice.current)

  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null)
  const counts = choices.map((choice) => choice.count).join()

  useLayoutEffect(() => {
    const chosen = nav.current?.querySelectorAll('li')[current]
    setThumb(chosen ? { left: chosen.offsetLeft, width: chosen.offsetWidth } : null)
    if (nav.current && chosen) { // On a phone the row is wider than the screen, so the chosen one is moved into view.
      nav.current.scrollLeft = chosen.offsetLeft - (nav.current.clientWidth - chosen.offsetWidth) / 2
    }
  }, [current, counts])

  return (
    <nav ref={nav} aria-label={label} className="relative -mx-4 overflow-x-auto px-4 py-1 scrollbar-none md:mx-0 md:px-0">
      <ul className="relative flex w-max gap-1 rounded-panel bg-sunken p-1">
        {thumb && <span aria-hidden="true" className="absolute inset-y-1 left-0 rounded-control bg-surface shadow-control transition-[transform,width] duration-250 ease-soft" style={{ width: thumb.width, transform: `translateX(${thumb.left}px)` }} />}
        {choices.map(({ name, count, href, current }) => (
          <li key={name}>
            <a
              href={href}
              aria-current={current ? 'true' : undefined}
              className="relative flex min-h-10 items-center gap-2 rounded-control px-3 font-medium whitespace-nowrap text-muted transition-colors duration-150 hover:text-ink aria-[current=true]:text-ink md:min-h-8"
            >
              {name} <span className="tabular-nums">{count}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  )
}
