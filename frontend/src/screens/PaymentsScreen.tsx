import { type ReactNode, useState } from 'react'
import type { Correction, MatchingReport, Payment, PaymentStatus, Problem } from '../api'
import { TrailSign, TrailSteps } from '../components/Trail'
import { Button, ButtonLink, Choices, FIELD, Field, IconButton, TextLink } from '../components/controls'
import { Dialog } from '../components/Dialog'
import { Badge, EmptyState, Loaded, PageTitle, Panel, type Tone } from '../components/feedback'
import { Icon } from '../components/Icon'
import { useIsWide } from '../hooks'
import { companyName, formatDay, PAYMENT_STATUS_NAMES, PROBLEM_NAMES, readable } from '../labels'
import { formatMoney } from '../money'
import {
  filterPayments,
  fixOf,
  keyOf,
  openCorrectionFor,
  type PaymentFilter,
  problemsOf,
  SORT_COLUMNS,
  type SortColumn,
  sortPayments,
  trailOf,
} from '../reconcile'
import { href, setParams, useRoute } from '../router'
import { useDecidedReport } from '../store'

const PAGE_SIZE = 25

const STATUS_TONES: Record<PaymentStatus, Tone> = { MATCHED: 'settled', UNMATCHED: 'broken', WAITING: 'waiting' }

const STATUSES: PaymentFilter['status'][] = ['UNMATCHED', 'MATCHED', 'WAITING', 'ALL']

const COLUMN_NAMES: Record<SortColumn, string> = { order: 'Order', date: 'Date', company: 'Company', amount: 'Amount' }

export function PaymentsScreen() {
  return (
    <>
      <PageTitle title="Payments">One line for every order in the shop. Open a line to see how far its money came.</PageTitle>
      <Loaded {...useDecidedReport()}>
        {({ report, corrections }) => (report.payments.length === 0
          ? (
            <Panel>
              <EmptyState title="There are no payments yet" action={<ButtonLink href={href('upload')}>Upload files</ButtonLink>}>
                Every order in the shop’s order file becomes a payment here.
              </EmptyState>
            </Panel>
          )
          : <Payments report={report} corrections={corrections} />)}
      </Loaded>
    </>
  )
}

/** The address holds the filter, so that a filtered list can be reloaded, sent to someone or opened from a chart. */
function readFilter(params: URLSearchParams, summary: MatchingReport['summary']) {
  const wanted = params.get('status')?.toUpperCase()
  const sort = SORT_COLUMNS.find((column) => column === params.get('sort')) ?? 'order'
  const filter: PaymentFilter = {
    status: STATUSES.find((status) => status === wanted) ?? (summary.unmatched > 0 ? 'UNMATCHED' : 'ALL'),
    company: params.get('company') ?? '',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    search: params.get('search') ?? '',
  }
  return { filter, sort, down: params.get('down') === 'yes', page: Number(params.get('page')) || 1 }
}

function Payments({ report: { summary, payments, problems }, corrections: list }: {
  report: MatchingReport
  corrections: Correction[]
}) {
  const { params } = useRoute()
  const isWide = useIsWide('80rem') // Beside the menu, the table needs a big screen.
  const [isFilterOpen, setIsFilterOpen] = useState(false)
  const { filter, sort, down, page: wantedPage } = readFilter(params, summary)

  const inEveryStatus = filterPayments(payments, { ...filter, status: 'ALL' })
  const found = sortPayments(filterPayments(inEveryStatus, filter), sort, down)
  const pages = Math.max(1, Math.ceil(found.length / PAGE_SIZE))
  const page = Math.min(Math.max(1, Math.trunc(wantedPage)), pages)
  const shown = found.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)
  const opened = payments.find((payment) => payment.orderRef === params.get('order'))
  const companies = [...new Set(payments.map((payment) => payment.provider))].sort()
  const extraFilters = [filter.company, filter.from, filter.to].filter((value) => value !== '').length
  const others = Object.fromEntries([...params].filter(([name]) => name !== 'page' && name !== 'order'))

  const fields = <FilterFields filter={filter} companies={companies} />
  const rows = { payments: shown, problems, corrections: list, hrefOf: (payment: Payment) => href('payments', { ...Object.fromEntries(params), order: payment.orderRef }) }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <Choices
          label="Show payments"
          choices={STATUSES.map((status) => ({
            name: status === 'ALL' ? 'All' : PAYMENT_STATUS_NAMES[status],
            count: filterPayments(inEveryStatus, { ...filter, status }).length,
            href: href('payments', { ...others, status: status.toLowerCase() }),
            current: filter.status === status,
          }))}
        />
        <div className="flex w-full gap-2 md:w-72">
          <label className="relative block flex-1">
            <span className="sr-only">Search by order or reason</span>
            <Icon name="search" className="absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted" />
            <input
              type="search"
              placeholder="Order or reason"
              value={filter.search}
              onChange={(event) => setParams({ search: event.target.value, page: null })}
              className={`${FIELD} pl-10`}
            />
          </label>
          {!isWide && (
            <Button look="plain" onClick={() => setIsFilterOpen(true)}>
              <Icon name="filter" />Filter{extraFilters > 0 && <span className="tabular-nums"> ({extraFilters})</span>}
            </Button>
          )}
        </div>
      </div>

      {isWide && <div className="mb-4 flex items-end gap-3">{fields}<ClearFilters active={extraFilters > 0 || filter.search !== ''} /></div>}
      {!isWide && isFilterOpen && (
        <Dialog title="Filter payments" onClosed={() => setIsFilterOpen(false)}>
          {(close) => (
            <div className="space-y-4">
              {fields}
              <SortField sort={sort} down={down} />
              <div className="flex gap-3 pt-2">
                <Button className="flex-1" onClick={close}>Show {found.length} payments</Button>
                <ClearFilters active={extraFilters > 0} />
              </div>
            </div>
          )}
        </Dialog>
      )}

      <Panel className="overflow-hidden">
        {shown.length === 0
          ? <EmptyState title="No payments fit">Change the search or the filters to see more.</EmptyState>
          : isWide ? <PaymentsTable {...rows} sort={sort} down={down} /> : <PaymentsList {...rows} />}
        <Pages page={page} pages={pages} count={found.length} />
      </Panel>

      {opened && (
        <Dialog key={opened.orderRef} title={opened.orderRef} onClosed={() => setParams({ order: null })}>
          {() => <PaymentDetails payment={opened} problems={problems} corrections={list} />}
        </Dialog>
      )}
    </>
  )
}

function FilterFields({ filter, companies }: { filter: PaymentFilter; companies: string[] }) {
  return (
    <>
      <Field label="Company" className="md:w-44">
        <select value={filter.company} onChange={(event) => setParams({ company: event.target.value, page: null })} className={FIELD}>
          <option value="">Every company</option>
          {companies.map((company) => <option key={company} value={company}>{companyName(company)}</option>)}
        </select>
      </Field>
      <Field label="From" className="md:w-44">
        <input type="date" value={filter.from} max={filter.to} onChange={(event) => setParams({ from: event.target.value, page: null })} className={FIELD} />
      </Field>
      <Field label="To" className="md:w-44">
        <input type="date" value={filter.to} min={filter.from} onChange={(event) => setParams({ to: event.target.value, page: null })} className={FIELD} />
      </Field>
    </>
  )
}

function ClearFilters({ active }: { active: boolean }) {
  return active && (
    <Button look="quiet" onClick={() => setParams({ company: null, from: null, to: null, search: null, page: null })}>Clear filters</Button>
  )
}

/** A phone has no column heads to press. */
function SortField({ sort, down }: { sort: SortColumn; down: boolean }) {
  return (
    <Field label="Sort by">
      <select
        value={`${sort} ${down ? 'yes' : ''}`}
        onChange={(event) => {
          const [column = 'order', direction = ''] = event.target.value.split(' ')
          setParams({ sort: column, down: direction, page: null })
        }}
        className={FIELD}
      >
        <option value="order ">Order, first to last</option>
        <option value="order yes">Order, last to first</option>
        <option value="date ">Date, oldest first</option>
        <option value="date yes">Date, newest first</option>
        <option value="company ">Company, A to Z</option>
        <option value="company yes">Company, Z to A</option>
        <option value="amount yes">Amount, highest first</option>
        <option value="amount ">Amount, lowest first</option>
      </select>
    </Field>
  )
}

interface ListProps {
  payments: Payment[]
  problems: Problem[]
  corrections: Correction[]
  hrefOf: (payment: Payment) => string
}

function PaymentsTable({ payments, problems, corrections: list, hrefOf, sort, down }: ListProps & { sort: SortColumn; down: boolean }) {
  return (
    <table className="w-full">
      <caption className="sr-only">Payments</caption>
      <thead className="border-b border-line bg-canvas text-sm text-muted">
        <tr>
          <SortHead column="order" sort={sort} down={down} />
          <SortHead column="date" sort={sort} down={down} />
          <SortHead column="company" sort={sort} down={down} />
          <SortHead column="amount" sort={sort} down={down} />
          <th scope="col" className="py-2 pl-8 text-left font-semibold whitespace-nowrap">Shop to bank</th>
          <th scope="col" className="py-2 pr-4 pl-3 text-left font-semibold">Status</th>
        </tr>
      </thead>
      <tbody>
        {payments.map((payment) => (
          <tr
            key={payment.orderRef}
            onClick={(event) => {
              // The whole line can be pressed. The link in it does the same for the keyboard.
              if (!(event.target instanceof Element && event.target.closest('a')) && window.getSelection()?.isCollapsed !== false) {
                window.location.hash = hrefOf(payment)
              }
            }}
            className="cursor-pointer border-b border-line align-top transition-colors last:border-b-0 hover:bg-ink-wash/50"
          >
            <th scope="row" className="px-3 py-3.5 pl-4 text-left font-normal">
              <a href={hrefOf(payment)} className="font-semibold whitespace-nowrap text-ink tabular-nums hover:underline hover:underline-offset-4">{payment.orderRef}</a>
              {payment.reason && <span className="mt-1 block max-w-prose text-muted">{readable(payment.reason)}</span>}
            </th>
            <td className="px-3 py-3.5 whitespace-nowrap">{formatDay(payment.date)}</td>
            <td className="px-3 py-3.5">{companyName(payment.provider)}</td>
            <td className="px-3 py-3.5 text-right whitespace-nowrap tabular-nums">{formatMoney(payment.amount)}</td>
            <td className="py-4 pl-8"><TrailSign {...trailOf(payment, problems)} /></td>
            <td className="py-3.5 pr-4 pl-3"><Status payment={payment} problems={problems} corrections={list} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function SortHead({ column, sort, down }: { column: SortColumn; sort: SortColumn; down: boolean }) {
  const isSorted = column === sort
  const right = column === 'amount'
  return (
    <th scope="col" aria-sort={isSorted ? (down ? 'descending' : 'ascending') : undefined} className={`px-3 py-1 first:pl-4 ${right ? 'text-right' : 'text-left'}`}>
      <button
        type="button"
        onClick={() => setParams({ sort: column, down: isSorted && !down ? 'yes' : null, page: null })}
        className={`-mx-2 inline-flex min-h-9 items-center gap-1 rounded-control px-2 font-semibold transition-colors hover:bg-ink-wash hover:text-ink ${isSorted ? 'text-ink' : ''}`}
      >
        {!right && COLUMN_NAMES[column]}
        <Icon name={isSorted && down ? 'down' : 'up'} className={`size-4 ${isSorted ? '' : 'opacity-0'}`} />
        {right && COLUMN_NAMES[column]}
      </button>
    </th>
  )
}

function PaymentsList({ payments, problems, corrections: list, hrefOf }: ListProps) {
  return (
    <ul>
      {payments.map((payment) => (
        <li key={payment.orderRef} className="border-b border-line last:border-b-0">
          <a href={hrefOf(payment)} className="block space-y-1.5 px-4 py-3.5 transition-colors active:bg-ink-wash">
            <span className="flex items-baseline justify-between gap-3">
              <strong className="text-ink">{payment.orderRef}</strong>
              <span className="font-semibold tabular-nums">{formatMoney(payment.amount)}</span>
            </span>
            <span className="flex items-center justify-between gap-3">
              <span className="text-muted">{formatDay(payment.date)}, {companyName(payment.provider)}</span>
              <TrailSign {...trailOf(payment, problems)} />
            </span>
            {payment.reason && <span className="block text-muted">{readable(payment.reason)}</span>}
            <Status payment={payment} problems={problems} corrections={list} />
          </a>
        </li>
      ))}
    </ul>
  )
}

function Status({ payment, problems, corrections: list }: { payment: Payment; problems: Problem[]; corrections: Correction[] }) {
  const fix = fixOf(payment, problems, list)
  return (
    <span className="inline-flex flex-wrap gap-x-4 gap-y-1 align-middle">
      <Badge tone={STATUS_TONES[payment.status]}>{PAYMENT_STATUS_NAMES[payment.status]}</Badge>
      {fix === 'corrected' && <Badge tone="settled">Corrected</Badge>}
      {fix === 'proposed' && <Badge tone="waiting">Correction proposed</Badge>}
    </span>
  )
}

function Pages({ page, pages, count }: { page: number; pages: number; count: number }) {
  if (pages === 1) {
    return null
  }
  const go = (to: number) => setParams({ page: String(to) })
  const button = 'border border-line-strong/50 text-ink hover:bg-ink-wash'
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3 border-t border-line px-4 py-3">
      <p className="text-muted tabular-nums">
        {(page - 1) * PAGE_SIZE + 1} to {Math.min(page * PAGE_SIZE, count)} of {count}
      </p>
      <div className="flex gap-2">
        <IconButton icon="left" label="Previous page" disabled={page === 1} onClick={() => go(page - 1)} className={button} />
        <IconButton icon="right" label="Next page" disabled={page === pages} onClick={() => go(page + 1)} className={button} />
      </div>
    </nav>
  )
}

function PaymentDetails({ payment, problems, corrections: list }: { payment: Payment; problems: Problem[]; corrections: Correction[] }) {
  const { company, bank } = trailOf(payment, problems)
  const related = problemsOf(payment, problems)
  const name = companyName(payment.provider)
  const reasons = (types: 'order' | 'payout'): ReactNode => related
    .filter((problem) => (problem.reference === payment.orderRef) === (types === 'order'))
    .map((problem) => <p key={keyOf(problem)}>{readable(problem.explanation)}.</p>)

  const companyText = {
    ok: `The report has this order with the same amount and the agreed fee.`,
    broken: related.length > 0 ? reasons('order') : <p>{readable(payment.reason ?? '')}.</p>,
    waiting: <p>{readable(payment.reason ?? '')}.</p>,
    quiet: '',
  }[company]
  const bankText = {
    ok: 'The payout with this payment arrived in full.',
    broken: reasons('payout'),
    waiting: <p>{readable(payment.reason ?? '')}.</p>,
    quiet: 'No problem was found here, but the arrival is not proved yet.',
  }[bank]

  return (
    <div className="space-y-6">
      <div>
        <p className="mb-2 font-display text-3xl font-bold text-ink tabular-nums">{formatMoney(payment.amount)}</p>
        <Status payment={payment} problems={problems} corrections={list} />
      </div>
      <TrailSteps
        stops={[
          { name: 'Shop', stop: 'ok', children: `Sold on ${formatDay(payment.date)} for ${formatMoney(payment.amount)}.` },
          { name, stop: company, children: companyText },
          { name: 'Bank', stop: bank, children: bankText },
        ]}
      />
      {related.length > 0 && (
        <section className="border-t border-line pt-5">
          <h3 className="mb-2 font-bold text-ink">{related.length === 1 ? 'The problem behind this' : 'The problems behind this'}</h3>
          <ul className="space-y-3">
            {related.map((problem) => {
              const correction = openCorrectionFor(problem, list)
              return (
                <li key={keyOf(problem)} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                  <span>{PROBLEM_NAMES[problem.type]}, <span className="tabular-nums">{formatMoney(problem.amount)}</span></span>
                  {correction
                    ? <TextLink href={href('corrections', { stage: correction.status === 'APPROVED' ? 'decided' : 'waiting', correction: String(correction.id) })}>See correction {correction.id}</TextLink>
                    : <TextLink href={href('corrections', { problem: keyOf(problem) })}>Correct it</TextLink>}
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}
