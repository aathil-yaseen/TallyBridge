import type { Account, Correction, PaymentStatus, ProblemType } from './api'
import { formatMoneyIn } from './money'

export const PROBLEM_NAMES: Record<ProblemType, string> = {
  MISSING_IN_REPORT: 'Order missing from report',
  UNKNOWN_ORDER: 'Payment without an order',
  DUPLICATE_IN_REPORT: 'Repeated row',
  CONFLICTING_ROWS: 'Conflicting rows',
  WRONG_AMOUNT: 'Wrong amount',
  PAID_TWICE: 'Customer charged twice',
  FEE_DIFFERENCE: 'Wrong fee',
  LATE_PAYOUT: 'Late payout',
  MISSING_BANK_CREDIT: 'Payout missing from bank',
  WRONG_BANK_AMOUNT: 'Wrong amount in bank',
  UNKNOWN_BANK_CREDIT: 'Unknown money in bank',
}

/** The same meanings as in ProblemType.java. */
export const PROBLEM_MEANINGS: Record<ProblemType, string> = {
  MISSING_IN_REPORT: 'The shop has this order, but the report of the payment company does not.',
  UNKNOWN_ORDER: 'The payment company reports a payment for an order that the shop does not have.',
  DUPLICATE_IN_REPORT: 'The same row is in one file more than once. It is counted once, so no amount changes.',
  CONFLICTING_ROWS: 'Two rows give different details for one reference. The newest file is used.',
  WRONG_AMOUNT: 'The shop and the payment company have different amounts for this order.',
  PAID_TWICE: 'The customer was charged more than once for one order.',
  FEE_DIFFERENCE: 'The payment company charged a fee that is not the agreed one.',
  LATE_PAYOUT: 'The money reached the bank, but later than agreed. No amount changes.',
  MISSING_BANK_CREDIT: 'The payment company says it paid, but the bank never received the money.',
  WRONG_BANK_AMOUNT: 'The bank received a different amount from the one that the payment company reported.',
  UNKNOWN_BANK_CREDIT: 'The bank received money that belongs to no known payout.',
}

export const PAYMENT_STATUS_NAMES: Record<PaymentStatus, string> = {
  MATCHED: 'Matched',
  UNMATCHED: 'Unmatched',
  WAITING: 'Waiting',
}

export const CORRECTION_STATUS_NAMES: Record<Correction['status'], string> = {
  PROPOSED: 'Waiting for approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  REVERSED: 'Cancelled',
}

export const ACCOUNT_NAMES: Record<Account, string> = {
  BANK: 'Bank',
  PROVIDER_RECEIVABLE: 'Owed by payment companies',
  PAYMENT_FEES: 'Payment fees',
  TO_RECOVER_FROM_PROVIDER: 'To recover from payment companies',
  UNIDENTIFIED_RECEIPTS: 'Unidentified money received',
  CUSTOMER_REFUNDS_OWED: 'Refunds owed to customers',
}

/** The shop writes QUICKPAY and the company calls itself QuickPay. We show one spelling. */
const COMPANY_NAMES: Record<string, string> = { DEMOPAY: 'DemoPay', QUICKPAY: 'QuickPay' }

export const companyName = (name: string) => COMPANY_NAMES[name.toUpperCase()] ?? name

const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const SHORT_DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const MONTH = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const MOMENT = new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short' })

/** For a date without a time, such as 2026-11-30. */
export const formatDay = (day: string) => DAY.format(new Date(`${day}T00:00:00Z`))

export const formatShortDay = (day: string) => SHORT_DAY.format(new Date(`${day}T00:00:00Z`))
export const formatMonth = (day: string) => MONTH.format(new Date(`${day}T00:00:00Z`))

/** Writes every amount and every date inside a sentence from the server like the rest of the screen. An amount never breaks into two lines. */
export const readable = (text: string) =>
  formatMoneyIn(text).replace(/\b([A-Z]{3}) (?=-?\d)/g, '$1\u00a0').replace(/(?<![\w-])\d{4}-\d{2}-\d{2}(?![\w-])/g, formatDay)

/** For an exact moment, shown in the time zone of the reader. */
export const formatMoment = (moment: string) => MOMENT.format(new Date(moment))
