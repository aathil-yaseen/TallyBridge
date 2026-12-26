import type { ReactNode } from 'react'
import type { Stop } from '../reconcile'
import { Icon, type IconName } from './Icon'

const STOP_COLOURS: Record<Stop, string> = {
  ok: 'text-ink-mark',
  broken: 'text-broken-mark',
  waiting: 'text-waiting-mark',
  quiet: 'text-line-strong',
}

/** The three stops of the money as a small sign in a list: shop, payment company, bank. The words next to it say the same, so screen readers skip it. */
export function TrailSign({ company, bank }: { company: Stop; bank: Stop }) {
  return (
    <svg viewBox="0 0 56 14" aria-hidden="true" className="h-3.5 w-14 shrink-0" fill="none" stroke="currentColor" strokeWidth="2">
      <SignRoad from={9} stop={company} />
      <SignRoad from={32} stop={bank} />
      <circle cx="5" cy="7" r="3.5" className="text-ink-mark" fill="currentColor" stroke="none" />
      <SignStop at={28} stop={company} />
      <SignStop at={51} stop={bank} />
    </svg>
  )
}

function SignRoad({ from, stop }: { from: number; stop: Stop }) {
  const road = {
    ok: `M${from} 7h15`,
    broken: `M${from} 7h4.5M${from + 10.5} 7h4.5`,
    waiting: `M${from + 1} 7h2.5m3 0h2.5m3 0h2.5`,
    quiet: `M${from} 7h15`,
  }[stop]
  return <path d={road} className={STOP_COLOURS[stop]} opacity={stop === 'quiet' ? 0.4 : 1} />
}

function SignStop({ at, stop }: { at: number; stop: Stop }) {
  return stop === 'ok'
    ? <circle cx={at} cy="7" r="3.5" className={STOP_COLOURS.ok} fill="currentColor" stroke="none" />
    : <circle cx={at} cy="7" r="3" className={STOP_COLOURS[stop]} opacity={stop === 'quiet' ? 0.6 : 1} />
}

const STEP_LOOKS: Record<Stop, { icon: IconName; colours: string; road: string }> = {
  ok: { icon: 'check', colours: 'bg-ink-mark text-white', road: 'border-solid border-ink-mark' },
  broken: { icon: 'close', colours: 'bg-broken-mark text-white', road: 'border-dashed border-broken-mark' },
  waiting: { icon: 'clock', colours: 'bg-waiting-wash text-waiting', road: 'border-dashed border-waiting-mark' },
  quiet: { icon: 'minus', colours: 'bg-waiting-wash text-waiting', road: 'border-dashed border-line-strong/50' },
}

/** The way of one payment, stop by stop. The steps appear in the order in which the money moves. */
export function TrailSteps({ stops }: { stops: { name: string; stop: Stop; children: ReactNode }[] }) {
  return (
    <ol>
      {stops.map(({ name, stop, children }, index) => {
        const next = stops[index + 1]
        return (
          <li key={name} className="relative animate-rise pb-7 pl-11 last:pb-0" style={{ animationDelay: `${index * 160}ms` }}>
            {next && <span aria-hidden="true" className={`absolute top-8 bottom-1 left-3.25 border-l-2 ${STEP_LOOKS[next.stop].road}`} />}
            <span aria-hidden="true" className={`absolute top-0 left-0 flex size-7 items-center justify-center rounded-full ${STEP_LOOKS[stop].colours}`}>
              <Icon name={STEP_LOOKS[stop].icon} className="size-4" />
            </span>
            <h3 className="pt-0.5 font-bold">{name}</h3>
            <div className="mt-0.5 text-muted">{children}</div>
          </li>
        )
      })}
    </ol>
  )
}
