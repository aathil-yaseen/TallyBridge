import type { ReactNode } from 'react'
import type { Correction, MatchingReport, Payment, PaymentStatus, Problem } from '../api'
import { Bar, BarList, PeriodChart } from '../components/charts'
import { ButtonLink, TextLink } from '../components/controls'
import { Badge, EmptyState, Loaded, PageTitle, Panel } from '../components/feedback'
import { Icon } from '../components/Icon'
import { companyName, CORRECTION_STATUS_NAMES, formatDay, formatMoment, PAYMENT_STATUS_NAMES, PROBLEM_NAMES } from '../labels'
import { compareMoney, currencyOf, difference, formatAmount, formatMoney, share, sizeOf, withoutSign } from '../money'
import {
  type Activity,
  activityOf,
  changesAmounts,
  COMPANY_TO_BANK,
  countByPeriod,
  keyOf,
  matchedByCompany,
  matchRate,
  moneyByType,
  openCorrectionFor,
  SHOP_TO_COMPANY,
  sumOf,
} from '../reconcile'
import { href } from '../router'
import { useDecidedReport } from '../store'

export function OverviewScreen({ username }: { username: string }) {
  const { data, error, reload } = useDecidedReport()
  const days = data?.report.payments.map((payment) => payment.date).sort()
  const [first, last] = [days?.[0], days?.at(-1)]
  return (
    <>
      <PageTitle
        title="Overview"
        action={data && data.report.problems.length > 0 && (
          <ButtonLink href={href('corrections')} className="group">
            See the problems<Icon name="arrow" className="size-4 transition-transform duration-200 ease-soft group-hover:translate-x-0.5" />
          </ButtonLink>
        )}
      >
        {data && first && last
          ? `${headline(data.report.summary)}, from ${formatDay(first)} to ${formatDay(last)}.`
          : 'Every order, followed from the shop to the payment company to the bank.'}
      </PageTitle>
      <Loaded data={data} error={error} reload={reload}>
        {({ report, corrections }) => (report.payments.length === 0 && report.problems.length === 0 && report.waiting.length === 0
          ? (
            <Panel>
              <EmptyState title="There are no payments yet" action={<ButtonLink href={href('upload')}>Upload files</ButtonLink>}>
                Upload the shop’s orders, the payment reports and the bank statement. TallyBridge then compares them.
              </EmptyState>
            </Panel>
          )
          : <Overview username={username} report={report} corrections={corrections} />)}
      </Loaded>
    </>
  )
}

function headline({ orders, matched, unmatched }: MatchingReport['summary']): string {
  if (unmatched > 0) {
    return `${unmatched} of ${orders} payments ${unmatched === 1 ? 'does' : 'do'} not add up`
  }
  return matched === orders ? `All ${orders} payments add up` : `${matched} of ${orders} payments add up so far`
}

const amountsOf = (payments: Payment[], status?: PaymentStatus) =>
  sumOf(payments.filter((payment) => !status || payment.status === status).map((payment) => payment.amount))

function Overview({ username, report, corrections: list }: {
  username: string
  report: MatchingReport
  corrections: Correction[]
}) {
  const { summary, payments, problems } = report
  const { byMonth, periods } = countByPeriod(payments)
  const toCorrect = problems.filter((problem) => changesAmounts(problem) && !openCorrectionFor(problem, list))
  const waiting = list.filter((correction) => correction.status === 'PROPOSED')
  const mine = waiting.filter((correction) => correction.proposedBy !== username)
  const written = list.filter((correction) => correction.status === 'APPROVED' || correction.status === 'REVERSED')
  const activity = activityOf(list).slice(0, 6)

  return (
    <>
      {mine.length > 0 && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-panel border border-ink-pale bg-ink-wash py-2.5 pr-2.5 pl-4 text-ink md:pl-6">
          <p className="font-semibold">
            {mine.length === 1 ? '1 correction is waiting for your decision.' : `${mine.length} corrections are waiting for your decision.`}
          </p>
          <ButtonLink href={href('corrections', { stage: 'waiting' })}>Review</ButtonLink>
        </div>
      )}

      <OrdersSum summary={summary} payments={payments} />

      <div className="mt-3 grid gap-3 md:mt-4 md:gap-4 xl:grid-cols-[minmax(0,1.75fr)_minmax(0,1fr)]">
        {periods.length > 0 && (
          <Card title={byMonth ? 'Orders by month' : 'Orders by day'}>
            <PeriodChart
              periods={periods}
              byMonth={byMonth}
              hrefOf={({ from, to }) => href('payments', { status: 'all', from, to })}
            />
          </Card>
        )}
        <Card title="Money still to correct">
          {toCorrect.length === 0
            ? <p className="text-muted">Every problem that changes an amount has a correction.</p>
            : (
              <>
                <BigNumber note={toCorrect.length === 1 ? '1 problem without a correction' : `${toCorrect.length} problems without a correction`}>
                  {sumOf(toCorrect.map((problem) => withoutSign(problem.amount))).map((amount) => <span key={amount} className="block">{formatMoney(amount)}</span>)}
                </BigNumber>
                <MoneyBars problems={toCorrect} />
              </>
            )}
        </Card>
        <Card title="Biggest problems" aside={problems.length > 1 && <TextLink href={href('corrections', { stage: 'all' })}>See all {problems.length} problems</TextLink>}>
          <BiggestProblems problems={problems} corrections={list} />
        </Card>
        <Card title="Match rate">
          <MatchRate summary={summary} payments={payments} />
          <Routes problems={problems} />
        </Card>
        <div className="xl:col-span-2">
          <Card
            title="What people did"
            aside={(
              <p className="flex flex-wrap gap-x-5 gap-y-1">
                <TextLink href={href('corrections', { stage: 'waiting' })}>{waiting.length} waiting for approval</TextLink>
                <TextLink href={href('ledger')}>{written.length} written in the ledger</TextLink>
              </p>
            )}
          >
            {activity.length === 0
              ? <p className="text-muted">Nobody has proposed a correction yet. <TextLink href={href('corrections')}>See the problems</TextLink></p>
              : <ol className="space-y-1">{activity.map((item) => <ActivityLine key={`${item.correction.id} ${item.what}`} {...item} />)}</ol>}
          </Card>
        </div>
      </div>
    </>
  )
}

const ordersOf = (count: number) => (count === 1 ? '1 order' : `${count} orders`)

const PARTS: { status: PaymentStatus; colour: string }[] = [
  { status: 'MATCHED', colour: 'bg-ink-pale' },
  { status: 'UNMATCHED', colour: 'bg-broken-mark' },
  { status: 'WAITING', colour: 'bg-waiting-mark' },
]

/** The orders written as a sum: next to each other on a big screen, and under each other like on paper on a small one. */
function OrdersSum({ summary, payments }: { summary: MatchingReport['summary']; payments: Payment[] }) {
  const all = amountsOf(payments)
  const only = all.length === 1 ? all[0] : undefined
  const zero = only && difference(only, only)
  const parts = PARTS.map(({ status, colour }) => {
    const amounts = amountsOf(payments, status)
    return {
      name: PAYMENT_STATUS_NAMES[status],
      colour,
      count: summary[status === 'MATCHED' ? 'matched' : status === 'UNMATCHED' ? 'unmatched' : 'waiting'],
      amounts: amounts.length === 0 && zero ? [zero] : amounts,
      size: only ? sizeOf(amounts[0] ?? `${currencyOf(only)} 0`) : payments.filter((payment) => payment.status === status).length,
      href: href('payments', { status: status.toLowerCase() }),
    }
  }).filter(({ name, count }) => count > 0 || name !== PAYMENT_STATUS_NAMES.WAITING)
  const terms = [...parts, { name: 'All orders', colour: null, count: summary.orders, amounts: all, href: href('payments', { status: 'all' }) }]

  return (
    <Panel className="overflow-hidden">
      <dl className="px-4 pt-1 md:px-6 xl:flex xl:pt-5 xl:pb-6">
        {terms.map(({ name, colour, count, amounts, href: to }, index) => {
          const isTotal = colour === null
          return (
            <div
              key={name}
              className={`group relative flex items-start justify-between gap-4 py-3 xl:block xl:border-0 xl:py-0 xl:flex-1 ${isTotal ? 'border-t border-ink' : ''} ${index > 0 ? 'pl-6 xl:pl-10' : 'max-xl:pl-6'} ${index > 0 && !isTotal ? 'border-t border-line' : ''}`}
            >
              {index > 0 && <span aria-hidden="true" className="absolute left-0 font-display text-xl leading-tight text-muted xl:top-6.5 xl:text-2xl">{isTotal ? '=' : '+'}</span>}
              <dt className={isTotal ? 'font-semibold text-ink' : 'text-muted'}>
                <span className="flex items-baseline gap-2">
                  {colour && <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-[2px] ${colour}`} />}
                  {name}{only && ` (${currencyOf(only)})`}
                </span>
              </dt>
              <dd className="text-right xl:text-left">
                <a href={to} className="block font-display text-xl leading-tight font-bold text-ink tabular-nums after:absolute after:inset-0 group-hover:text-ink-mark xl:mt-1 xl:text-2xl">
                  {amounts.length === 0 && '0'}
                  {amounts.map((amount) => (
                    <span key={amount} className={`block ${isTotal ? 'w-fit border-b-3 border-double border-current max-xl:ml-auto' : ''}`}>{only ? formatAmount(amount) : formatMoney(amount)}</span>
                  ))}
                </a>
                <span className="mt-1 block text-sm text-muted">{ordersOf(count)}</span>
              </dd>
            </div>
          )
        })}
      </dl>
      <span aria-hidden="true" className="flex h-2 origin-left animate-stretch gap-0.5">
        {parts.filter(({ size }) => size > 0).map(({ name, colour, size }) => <span key={name} className={`min-w-1 ${colour}`} style={{ flexGrow: size }} />)}
      </span>
    </Panel>
  )
}

function MoneyBars({ problems }: { problems: Problem[] }) {
  const kinds = moneyByType(problems)
  return (
    <BarList bars={kinds.map(({ type, count, amount }) => {
      // A bar can be compared only with bars of the same currency.
      const biggest = kinds.find((kind) => kind.amount.slice(0, 3) === amount.slice(0, 3))?.amount ?? amount
      return {
        key: `${type} ${amount}`,
        name: PROBLEM_NAMES[type],
        note: count === 1 ? '1 problem' : `${count} problems`,
        value: formatMoney(amount),
        length: share(amount, biggest),
        href: href('corrections', { kind: type }),
      }
    })} />
  )
}

const countOf = (problems: Problem[], types: Problem['type'][]) => problems.filter(({ type }) => types.includes(type)).length

/** Where the money trail breaks. Wrong fees and repeated rows are inside one file, so they are in neither line. */
function Routes({ problems }: { problems: Problem[] }) {
  const routes = [
    { route: 'shop', count: countOf(problems, SHOP_TO_COMPANY), between: 'the shop and the payment companies' },
    { route: 'bank', count: countOf(problems, COMPANY_TO_BANK), between: 'the payment companies and the bank' },
  ].filter(({ count }) => count > 0)
  if (routes.length === 0) {
    return null
  }
  return (
    <ul className="mt-5 border-t border-line pt-3">
      {routes.map(({ route, count, between }) => (
        <li key={route} className="py-1.5">
          <TextLink href={href('corrections', { stage: 'all', route })}>{count} {count === 1 ? 'problem' : 'problems'} between {between}</TextLink>
        </li>
      ))}
    </ul>
  )
}

const MOST_PROBLEMS = 6

function BiggestProblems({ problems, corrections: list }: { problems: Problem[]; corrections: Correction[] }) {
  const biggest = problems
    .filter(changesAmounts)
    .sort((a, b) => compareMoney(withoutSign(b.amount), withoutSign(a.amount)))
    .slice(0, MOST_PROBLEMS)
  if (biggest.length === 0) {
    return <p className="text-muted">No problem changes an amount.</p>
  }
  return (
    <table className="w-full">
      <caption className="sr-only">Biggest problems</caption>
      <thead className="text-left text-sm text-muted">
        <tr className="border-b border-line">
          <th scope="col" className="py-2 pr-3 font-medium">Reference</th>
          <th scope="col" className="hidden py-2 pr-3 font-medium sm:table-cell">Problem</th>
          <th scope="col" className="hidden py-2 pr-3 font-medium lg:table-cell">Company</th>
          <th scope="col" className="hidden py-2 pr-3 font-medium sm:table-cell">Status</th>
          <th scope="col" className="py-2 text-right font-medium">Amount</th>
        </tr>
      </thead>
      <tbody>
        {biggest.map((problem) => {
          const status = openCorrectionFor(problem, list)?.status
          return (
            <tr key={keyOf(problem)} className="relative border-b border-line transition-colors last:border-b-0 hover:bg-ink-wash/60">
              <th scope="row" className="py-3 pr-3 text-left font-semibold whitespace-nowrap">
                <a href={href('corrections', { stage: 'all', problem: keyOf(problem) })} className="text-settled after:absolute after:inset-0">{problem.reference}</a>
                <span className="block font-normal text-muted sm:hidden">{PROBLEM_NAMES[problem.type]}</span>
              </th>
              <td className="hidden py-3 pr-3 leading-snug sm:table-cell">{PROBLEM_NAMES[problem.type]}</td>
              <td className="hidden py-3 pr-3 lg:table-cell">{companyName(problem.source)}</td>
              <td className="hidden py-3 pr-3 sm:table-cell">
                {status ? <Badge tone={status === 'APPROVED' ? 'settled' : 'waiting'}>{CORRECTION_STATUS_NAMES[status]}</Badge> : <Badge tone="broken">Open</Badge>}
              </td>
              <td className="py-3 text-right whitespace-nowrap tabular-nums">{formatMoney(problem.amount)}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

function MatchRate({ summary, payments }: { summary: MatchingReport['summary']; payments: Payment[] }) {
  return (
    <>
      <BigNumber note="of all orders match">
        <a href={href('payments', { status: 'matched' })} className="hover:underline hover:underline-offset-4">{matchRate(summary.matched, summary.orders)}</a>
      </BigNumber>
      <ul className="space-y-4">
        {matchedByCompany(payments).map((line) => (
          <li key={line.company}>
            <p className="mb-1.5 flex items-baseline justify-between gap-3">
              <span>{companyName(line.company)}</span>
              <span className="text-sm text-muted tabular-nums">{line.matched} of {line.orders} matched</span>
            </p>
            <Bar length={line.matched / line.orders} />
          </li>
        ))}
      </ul>
    </>
  )
}

/** The one number that a card is about. */
function BigNumber({ note, children }: { note: string; children: ReactNode }) {
  return (
    <div className="mb-4">
      <div className="font-display text-3xl leading-tight font-bold text-ink tabular-nums">{children}</div>
      <p className="text-muted">{note}</p>
    </div>
  )
}

function Card({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="h-full min-w-0 rounded-panel border border-line bg-surface p-4 md:p-6">
      <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 className="text-lg font-bold text-ink">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

const ACTIVITY_LOOK = {
  proposed: { icon: 'clock', colours: 'bg-waiting-wash text-waiting' },
  approved: { icon: 'check', colours: 'bg-settled-wash text-settled' },
  rejected: { icon: 'close', colours: 'bg-broken-wash text-broken' },
} as const

function ActivityLine({ correction, what, who, when }: Activity) {
  const { icon, colours } = ACTIVITY_LOOK[what]
  const subject = correction.reversesId === null
    ? `correction ${correction.id}`
    : `correction ${correction.id}, which cancels correction ${correction.reversesId}`
  return (
    <li>
      <a href={href('corrections', { stage: correction.status === 'PROPOSED' ? 'waiting' : 'decided', correction: String(correction.id) })} className="-mx-2 flex items-start gap-3 rounded-control p-2 transition-colors hover:bg-ink-wash">
        <span className={`mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full ${colours}`}><Icon name={icon} className="size-4" /></span>
        <span className="min-w-0 flex-1">
          <strong>{who}</strong> {what} {subject}
          <span className="block text-muted">{PROBLEM_NAMES[correction.problemType]}, {formatMoney(correction.amount)}</span>
        </span>
        <time dateTime={when} className="hidden shrink-0 text-muted sm:block">{formatMoment(when)}</time>
      </a>
    </li>
  )
}
