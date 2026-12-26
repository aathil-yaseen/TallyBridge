import { useId } from 'react'

/**
 * Two linked rings: what the shop sold and what the bank received belong together.
 * Each ring is cut where the other one passes over it, so the logo works on every background and in any two colours.
 */
export function LogoMark({ className = '' }: { className?: string }) {
  const id = useId()
  return (
    <svg viewBox="3 2 42 28" aria-hidden="true" className={className} fill="none" strokeWidth="5">
      <mask id={`${id}left`} maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="32">
        <path d="M0 0h48v32H0z" fill="#fff" />
        <path d="M28.85 26.28A10.5 10.5 0 0 1 21.03 19.28" stroke="#000" strokeWidth="8.4" />
      </mask>
      <mask id={`${id}right`} maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="32">
        <path d="M0 0h48v32H0z" fill="#fff" />
        <path d="M19.18 5.73A10.5 10.5 0 0 1 26.99 12.76" stroke="#000" strokeWidth="8.4" />
      </mask>
      <circle cx="17" cy="16" r="10.5" stroke="currentColor" mask={`url(#${id}left)`} />
      <circle cx="31" cy="16" r="10.5" className="stroke-(color:--logo-second)" mask={`url(#${id}right)`} />
    </svg>
  )
}

/** `short` shows only the mark. The name stays for screen readers. */
export function Logo({ short = false, onDark = false }: { short?: boolean; onDark?: boolean }) {
  return (
    <span className={`flex items-center gap-2.5 font-display text-xl font-extrabold tracking-[-0.025em] ${onDark ? 'text-white [--logo-second:var(--color-ink-pale)]' : 'text-ink [--logo-second:var(--color-ink-mark)]'}`}>
      <LogoMark className="h-6 w-9 shrink-0" />
      <span className={short ? 'sr-only' : ''}>TallyBridge</span>
    </span>
  )
}

/** The first letter of a person, like initials next to a signature. Without a name, the place is still empty. */
export function Person({ name, small = false, className = '' }: { name: string | null; small?: boolean; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full font-bold uppercase ${small ? 'size-6 text-xs' : 'size-8 text-sm'} ${name === null ? 'border-[1.5px] border-dashed border-line-strong' : 'bg-ink-pale text-ink'} ${className}`}
    >
      {name?.slice(0, 1)}
    </span>
  )
}
