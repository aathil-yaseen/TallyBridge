import type { Correction, Payment, PaymentStatus, Problem, ProblemType } from './api'
import { compareMoney, currencyOf, difference, isZero, type Money, totals, withoutSign } from './money'

/* Everything the screens work out from the server's answers. There is no React here, so it is easy to test. */

/** Problems found by comparing the shop with a payment company, and a payment company with the bank. */
export const SHOP_TO_COMPANY: ProblemType[] = ['MISSING_IN_REPORT', 'UNKNOWN_ORDER', 'WRONG_AMOUNT', 'PAID_TWICE']
export const COMPANY_TO_BANK: ProblemType[] = ['MISSING_BANK_CREDIT', 'WRONG_BANK_AMOUNT', 'UNKNOWN_BANK_CREDIT', 'LATE_PAYOUT']

/** These change no amounts. The server refuses them too (CorrectionRules.java); here we only hide the button. */
const NOTHING_TO_CORRECT: ProblemType[] = ['DUPLICATE_IN_REPORT', 'CONFLICTING_ROWS', 'LATE_PAYOUT']

export const changesAmounts = (problem: Problem) => !NOTHING_TO_CORRECT.includes(problem.type) && !isZero(problem.amount)

export const keyOf = ({ type, source, reference, amount }: Problem) => `${type} ${source} ${reference} ${amount}`

/** The correction that is waiting or approved for this problem. A rejected or cancelled one does not count. */
export function openCorrectionFor(problem: Problem, corrections: Correction[]): Correction | undefined {
  return corrections.find((correction) =>
    correction.reversesId === null
    && (correction.status === 'PROPOSED' || correction.status === 'APPROVED')
    && correction.problemType === problem.type
    && correction.source === problem.source
    && correction.reference === problem.reference)
}

export function canBeCancelled(correction: Correction, corrections: Correction[]): boolean {
  return correction.status === 'APPROVED'
    && correction.reversesId === null
    && !corrections.some((other) => other.reversesId === correction.id && other.status === 'PROPOSED')
}

const ABOUT_ONE_ORDER: ProblemType[] = ['MISSING_IN_REPORT', 'WRONG_AMOUNT', 'PAID_TWICE', 'FEE_DIFFERENCE']
const ABOUT_ONE_PAYOUT: ProblemType[] = ['MISSING_BANK_CREDIT', 'WRONG_BANK_AMOUNT']

/**
 * The problems behind an unmatched payment. A payout problem names no order, but the server gives the payment the
 * same sentence as its reason, and that sentence names the payout.
 */
export function problemsOf(payment: Payment, problems: Problem[]): Problem[] {
  const reasons = payment.reason?.split('; ') ?? []
  return problems.filter((problem) =>
    problem.source.toUpperCase() === payment.provider.toUpperCase()
    && (ABOUT_ONE_ORDER.includes(problem.type)
      ? problem.reference === payment.orderRef
      : ABOUT_ONE_PAYOUT.includes(problem.type) && reasons.includes(problem.explanation)))
}

/** What we know at one stop. "quiet" means that no problem was reported, but nothing was proved either. */
export type Stop = 'ok' | 'broken' | 'waiting' | 'quiet'

/** The shop always has the order, so only the other two stops can differ. */
export function trailOf(payment: Payment, problems: Problem[]): { company: Stop; bank: Stop } {
  if (payment.status === 'MATCHED') {
    return { company: 'ok', bank: 'ok' }
  }
  if (payment.status === 'WAITING') {
    return payment.reason?.includes('bank statement')
      ? { company: 'ok', bank: 'waiting' }
      : { company: 'waiting', bank: 'quiet' }
  }
  const types = problemsOf(payment, problems).map((problem) => problem.type)
  const bankBroken = types.some((type) => ABOUT_ONE_PAYOUT.includes(type))
  const companyBroken = types.some((type) => ABOUT_ONE_ORDER.includes(type))
  return {
    company: companyBroken || !bankBroken ? 'broken' : 'ok',
    bank: bankBroken ? 'broken' : 'quiet',
  }
}

/** Whether people already dealt with every problem of this payment. The files, and so the status, do not change. */
export function fixOf(payment: Payment, problems: Problem[], corrections: Correction[]): 'corrected' | 'proposed' | null {
  const open = problemsOf(payment, problems).map((problem) => openCorrectionFor(problem, corrections)?.status)
  if (open.length === 0 || open.includes(undefined)) {
    return null
  }
  return open.every((status) => status === 'APPROVED') ? 'corrected' : 'proposed'
}

export interface PaymentFilter {
  status: PaymentStatus | 'ALL'
  /** Empty text means every company. */
  company: string
  from: string
  to: string
  search: string
}

export function filterPayments(payments: Payment[], { status, company, from, to, search }: PaymentFilter): Payment[] {
  const words = search.trim().toLowerCase()
  return payments.filter((payment) =>
    (status === 'ALL' || payment.status === status)
    && (company === '' || payment.provider.toUpperCase() === company.toUpperCase())
    && (from === '' || payment.date >= from)
    && (to === '' || payment.date <= to)
    && (words === '' || `${payment.orderRef} ${payment.reason ?? ''}`.toLowerCase().includes(words)))
}

export const SORT_COLUMNS = ['order', 'date', 'company', 'amount'] as const
export type SortColumn = (typeof SORT_COLUMNS)[number]

const COMPARE: Record<SortColumn, (a: Payment, b: Payment) => number> = {
  order: (a, b) => a.orderRef.localeCompare(b.orderRef),
  date: (a, b) => a.date.localeCompare(b.date),
  company: (a, b) => a.provider.localeCompare(b.provider),
  amount: (a, b) => compareMoney(a.amount, b.amount),
}

export function sortPayments(payments: Payment[], column: SortColumn, down: boolean): Payment[] {
  return payments.toSorted((a, b) => (down ? -1 : 1) * COMPARE[column](a, b) || COMPARE.order(a, b))
}

export interface Period {
  from: string
  to: string
  counts: Record<PaymentStatus, number>
  /** Null if the payments have more than one currency, because those cannot be added. */
  sums: Record<PaymentStatus, Money> | null
}

const MOST_DAYS = 62
const nextDay = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)

/** One total for each currency. */
export const sumOf = (amounts: Money[]): Money[] => [...totals(amounts).values()]

function zeroOf(payments: Payment[]): Money | null {
  const amount = payments[0]?.amount
  const isOneCurrency = new Set(payments.map((payment) => currencyOf(payment.amount))).size === 1
  return amount !== undefined && isOneCurrency ? difference(amount, amount) : null
}

/** Counts the payments of each day, also of days without any. A longer time is counted by month. */
export function countByPeriod(payments: Payment[]): { byMonth: boolean; periods: Period[] } {
  const days = payments.map((payment) => payment.date).sort()
  const [first, last] = [days[0], days.at(-1)]
  if (!first || !last) {
    return { byMonth: false, periods: [] }
  }
  const byMonth = Date.parse(last) - Date.parse(first) >= MOST_DAYS * 86_400_000
  const nameOf = (day: string) => (byMonth ? day.slice(0, 7) : day)
  const zero = zeroOf(payments)
  const noMoney = () => (zero === null ? null : { MATCHED: zero, UNMATCHED: zero, WAITING: zero })

  const periods = new Map<string, Period>()
  for (let day = first; day <= last; day = nextDay(day)) {
    const period = periods.get(nameOf(day))
    if (period) {
      period.to = day
    } else {
      periods.set(nameOf(day), { from: day, to: day, counts: { MATCHED: 0, UNMATCHED: 0, WAITING: 0 }, sums: noMoney() })
    }
  }
  for (const payment of payments) {
    const period = periods.get(nameOf(payment.date))
    if (period) {
      period.counts[payment.status]++
      if (period.sums) {
        period.sums[payment.status] = sumOf([period.sums[payment.status], payment.amount])[0] ?? payment.amount
      }
    }
  }
  return { byMonth, periods: [...periods.values()] }
}

/** The money behind each kind of problem, biggest first. Too much and too little both count as affected money. */
export function moneyByType(problems: Problem[]): { type: ProblemType; count: number; amount: Money }[] {
  const groups = new Map<string, { type: ProblemType; amounts: Money[] }>()
  for (const { type, amount } of problems) {
    const key = `${type} ${amount.slice(0, 3)}` // Different currencies are never added together.
    const group = groups.get(key) ?? { type, amounts: [] }
    group.amounts.push(withoutSign(amount))
    groups.set(key, group)
  }
  return [...groups.values()]
    .flatMap(({ type, amounts }) => [...totals(amounts).values()].map((amount) => ({ type, count: amounts.length, amount })))
    .sort((a, b) => compareMoney(b.amount, a.amount))
}

export interface Activity {
  correction: Correction
  what: 'proposed' | 'approved' | 'rejected'
  who: string
  when: string
}

/** What people did, newest first. */
export function activityOf(corrections: Correction[]): Activity[] {
  return corrections
    .flatMap((correction): Activity[] => {
      const proposed: Activity = { correction, what: 'proposed', who: correction.proposedBy, when: correction.proposedAt }
      if (!correction.decidedBy || !correction.decidedAt) {
        return [proposed]
      }
      const what = correction.status === 'REJECTED' ? 'rejected' : 'approved'
      return [{ correction, what, who: correction.decidedBy, when: correction.decidedAt }, proposed]
    })
    .sort((a, b) => Date.parse(b.when) - Date.parse(a.when))
}

/** The orders of each payment company, and how many of them are matched. */
export function matchedByCompany(payments: Payment[]): { company: string; matched: number; orders: number }[] {
  const companies = new Map<string, { company: string; matched: number; orders: number }>()
  for (const { provider, status } of payments) {
    const line = companies.get(provider) ?? { company: provider, matched: 0, orders: 0 }
    line.orders++
    line.matched += status === 'MATCHED' ? 1 : 0
    companies.set(provider, line)
  }
  return [...companies.values()].sort((a, b) => a.company.localeCompare(b.company))
}

/** Rounded down, so that 100% is shown only when really everything matches. */
export function matchRate(matched: number, orders: number): string {
  return orders === 0 ? '0%' : `${Math.floor((matched * 1000) / orders) / 10}%`
}
