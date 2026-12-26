import { type KeyboardEvent, useState } from 'react'
import type { PaymentStatus } from '../api'
import { formatDay, formatMonth, formatShortDay, PAYMENT_STATUS_NAMES } from '../labels'
import { formatMoney, sizeOf } from '../money'
import type { Period } from '../reconcile'

/** From the ground up. Matched is pale on purpose: the days with a problem should stand out. */
const SERIES: { status: PaymentStatus; colour: string }[] = [
  { status: 'MATCHED', colour: 'bg-ink-pale' },
  { status: 'UNMATCHED', colour: 'bg-broken-mark' },
  { status: 'WAITING', colour: 'bg-waiting-mark' },
]

const sizeIn = ({ counts, sums }: Period, status: PaymentStatus) => (sums ? sizeOf(sums[status]) : counts[status])
const textIn = ({ counts, sums }: Period, status: PaymentStatus) => (sums ? formatMoney(sums[status]) : String(counts[status]))

/** The next clean number, such as 5, 10, 20 or 50, so that the lines between are clean too. */
function roundUp(value: number): number {
  const power = 10 ** Math.floor(Math.log10(Math.max(value, 1)))
  return [1, 2, 4, 6, 8, 10].map((step) => step * power).find((step) => step >= value && step >= 2) ?? value
}

const shortNumber = new Intl.NumberFormat('en', { notation: 'compact' })

/** The money of each day or month, or the number of payments if there are several currencies. Every column opens its payments. */
export function PeriodChart({ periods, byMonth, hrefOf }: {
  periods: Period[]
  byMonth: boolean
  hrefOf: (period: Period, status?: PaymentStatus) => string
}) {
  const [active, setActive] = useState<number | null>(null)
  const [tabStop, setTabStop] = useState(0)
  const [onlyOpen, setOnlyOpen] = useState(false)
  const nameOf = (period: Period) => (byMonth ? formatMonth(period.from) : formatDay(period.from))
  const present = SERIES.filter(({ status }) => periods.some((period) => period.counts[status] > 0))
  const isShown = (status: PaymentStatus) => !onlyOpen || status !== 'MATCHED'
  const top = roundUp(Math.max(...periods.map((period) => present
    .filter(({ status }) => isShown(status))
    .reduce((sum, { status }) => sum + sizeIn(period, status), 0))))
  const lines = (top % 4 === 0 ? [4, 3, 2, 1, 0] : [4, 2, 0]).map((quarter) => (top * quarter) / 4)
  const labelEvery = Math.max(1, Math.ceil(periods.length / 5))
  const activePeriod = active === null ? undefined : periods[active]
  const canSwitch = present.length > 1 && present.some(({ status }) => status === 'MATCHED')

  const moveFocus = (event: KeyboardEvent<HTMLUListElement>) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key]
    const next = event.currentTarget.children[tabStop + (step ?? 0)]?.querySelector('a')
    if (step && next) {
      event.preventDefault()
      setTabStop(tabStop + step)
      next.focus()
    }
  }

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
          {present.map(({ status, colour }) => (
            <li key={status} className="flex items-center gap-2">
              <span aria-hidden="true" className={`size-2.5 rounded-[2px] ${colour}`} />
              {PAYMENT_STATUS_NAMES[status]}
            </li>
          ))}
        </ul>
        {canSwitch && (
          <div role="group" aria-label="Show in the chart" className="relative grid grid-cols-2 rounded-control bg-sunken p-1 text-sm font-medium">
            <span aria-hidden="true" className={`absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-control bg-surface shadow-control transition-transform duration-250 ease-soft ${onlyOpen ? 'translate-x-full' : ''}`} />
            {[false, true].map((open) => (
              <button
                key={String(open)}
                type="button"
                aria-pressed={onlyOpen === open}
                onClick={() => setOnlyOpen(open)}
                className="relative min-h-10 rounded-control px-3 text-muted transition-colors hover:text-ink aria-pressed:text-ink md:min-h-8"
              >
                {open ? 'Unmatched' : 'All orders'}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="relative pl-12">
        <div aria-hidden="true" className="absolute inset-x-0 top-0 h-60 text-sm xl:h-88 text-muted tabular-nums">
          {lines.map((value, index) => (
            <div key={index} className="absolute inset-x-0 flex -translate-y-1/2 items-center gap-2" style={{ top: `${100 - (value / top) * 100}%` }}>
              <span className="w-10 text-right leading-none">{shortNumber.format(value)}</span>
              <span className="h-px flex-1 bg-line" />
            </div>
          ))}
        </div>
        <ul className="group/chart relative flex h-60 xl:h-88" aria-label={byMonth ? 'Payments by month' : 'Payments by day'} onKeyDown={moveFocus} onPointerLeave={() => setActive(null)}>
          {periods.map((period, index) => (
            <li key={period.from} className="min-w-0 flex-1">
              <a
                href={hrefOf(period)}
                tabIndex={index === tabStop ? 0 : -1}
                aria-label={`${nameOf(period)}: ${present.map(({ status }) => `${period.counts[status]} ${PAYMENT_STATUS_NAMES[status].toLowerCase()}`).join(', ')}`}
                onPointerEnter={() => setActive(index)}
                onFocus={() => {
                  setActive(index)
                  setTabStop(index)
                }}
                onBlur={() => setActive(null)}
                className={`flex h-full items-end justify-center rounded-sm px-px transition-opacity duration-150 ${active !== null && active !== index ? 'opacity-45' : ''}`}
              >
                <span className="flex h-full w-4/5 max-w-7 origin-bottom animate-grow flex-col-reverse" style={{ animationDelay: `${150 + (index * 360) / periods.length}ms` }}>
                  {present.filter(({ status }) => period.counts[status] > 0).map(({ status, colour }) => (
                    <span
                      key={status}
                      className={`border-surface transition-[height] duration-450 ease-soft not-first:border-b-2 last:rounded-t-[4px] ${colour}`}
                      style={{ height: isShown(status) ? `${(sizeIn(period, status) / top) * 100}%` : '0%' }}
                    />
                  ))}
                </span>
              </a>
            </li>
          ))}
        </ul>
        <div aria-hidden="true" className="relative mt-2 flex h-5 text-sm text-muted">
          {periods.map((period, index) => (
            <span key={period.from} className="relative min-w-0 flex-1">
              {index % labelEvery === 0 && (
                <span className="absolute left-0 whitespace-nowrap">{byMonth ? formatMonth(period.from) : formatShortDay(period.from)}</span>
              )}
            </span>
          ))}
        </div>
        {activePeriod && active !== null && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 z-20 w-52 rounded-control bg-ink p-3 text-sm text-white shadow-raised"
            style={active < periods.length / 2
              ? { left: `calc(3rem + (100% - 3rem) * ${(active + 1) / periods.length} + 0.5rem)` }
              : { right: `calc((100% - 3rem) * ${1 - active / periods.length} + 0.5rem)` }}
          >
            <p className="mb-1.5 text-white/75">{nameOf(activePeriod)}</p>
            {present.map(({ status, colour }) => (
              <p key={status} className="flex items-center gap-2">
                <span className={`size-2 shrink-0 rounded-[2px] ${colour}`} />
                <span className="text-white/85">{PAYMENT_STATUS_NAMES[status]}</span>
                <strong className="ml-auto whitespace-nowrap tabular-nums">{textIn(activePeriod, status)}</strong>
              </p>
            ))}
          </div>
        )}
      </div>
      <details className="group mt-3">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-semibold text-ink md:min-h-8">
          <span className="group-open:hidden">Show as a table</span>
          <span className="hidden group-open:inline">Hide the table</span>
        </summary>
        <div className="mt-2 max-h-72 overflow-auto rounded-control border border-line">
          <table className="w-full text-sm tabular-nums">
            <caption className="sr-only">{byMonth ? 'Payments by month' : 'Payments by day'}</caption>
            <thead className="sticky top-0 bg-sunken text-left">
              <tr>
                <th scope="col" className="px-3 py-2">{byMonth ? 'Month' : 'Day'}</th>
                {present.map(({ status }) => <th key={status} scope="col" className="px-3 py-2 text-right">{PAYMENT_STATUS_NAMES[status]}</th>)}
              </tr>
            </thead>
            <tbody>
              {periods.map((period) => (
                <tr key={period.from} className="border-t border-line">
                  <th scope="row" className="px-3 py-2 text-left font-normal">{nameOf(period)}</th>
                  {present.map(({ status }) => <td key={status} className="px-3 py-2 text-right">{textIn(period, status)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  )
}

/** A thin bar on a pale track. `length` is from 0 to 1. */
export function Bar({ length, onDark = false }: { length: number; onDark?: boolean }) {
  return (
    <span aria-hidden="true" className={`block h-1.5 overflow-hidden rounded-full ${onDark ? 'bg-white/20' : 'bg-sunken'}`}>
      <span className={`block h-full min-w-1 origin-left animate-stretch rounded-full [animation-delay:300ms] ${onDark ? 'bg-ink-pale' : 'bg-ink-mark'}`} style={{ width: `${length * 100}%` }} />
    </span>
  )
}

/** All bars have the same colour, because the length already says how much. */
export function BarList({ bars }: { bars: { key: string; name: string; note: string; value: string; length: number; href: string }[] }) {
  return (
    <ul className="-mx-2">
      {bars.map(({ key, name, note, value, length, href }) => (
        <li key={key}>
          <a href={href} className="block rounded-control px-2 py-2 transition-colors hover:bg-ink-wash">
            <span className="mb-1.5 flex items-baseline justify-between gap-x-3">
              <span>{name}</span>
              <span className="font-semibold whitespace-nowrap tabular-nums">{value}</span>
            </span>
            <Bar length={length} />
            <span className="mt-1 block text-sm text-muted">{note}</span>
          </a>
        </li>
      ))}
    </ul>
  )
}
