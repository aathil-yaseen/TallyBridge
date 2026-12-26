import { describe, expect, it } from 'vitest'
import type { Correction, Payment, Problem } from './api'
import {
  activityOf,
  canBeCancelled,
  countByPeriod,
  filterPayments,
  fixOf,
  matchedByCompany,
  matchRate,
  moneyByType,
  problemsOf,
  sortPayments,
  trailOf,
} from './reconcile'

const payment = (changes: Partial<Payment> = {}): Payment => ({
  orderRef: 'ORD-1', date: '2026-11-01', provider: 'QUICKPAY', amount: 'LKR 100.00', status: 'MATCHED', reason: null, ...changes,
})

const missing = 'The order is not in the QuickPay report'
const payout = 'Payout QP-1 (LKR 900.00) was due on 2026-11-02 but is not in the bank'

const problems: Problem[] = [
  { type: 'MISSING_IN_REPORT', source: 'QUICKPAY', reference: 'ORD-1', amount: 'LKR 100.00', explanation: missing },
  { type: 'MISSING_IN_REPORT', source: 'QUICKPAY', reference: 'ORD-2', amount: 'LKR 200.00', explanation: missing },
  { type: 'FEE_DIFFERENCE', source: 'QuickPay', reference: 'ORD-3', amount: 'LKR 5.00', explanation: 'The fee is wrong' },
  { type: 'MISSING_BANK_CREDIT', source: 'QuickPay', reference: 'QP-1', amount: 'LKR 900.00', explanation: payout },
  { type: 'MISSING_BANK_CREDIT', source: 'QuickPay', reference: 'QP-9', amount: 'LKR 900.00', explanation: payout.replace('QP-1', 'QP-9') },
]

const correction = (changes: Partial<Correction> = {}): Correction => ({
  id: 1, problemType: 'FEE_DIFFERENCE', source: 'QuickPay', reference: 'ORD-3', amount: 'LKR 5.00', reason: 'Agreed fee',
  status: 'PROPOSED', proposedBy: 'asha', proposedAt: '2026-12-01T05:00:00Z', decidedBy: null, decidedAt: null,
  decisionNote: null, reversesId: null, lines: [], ...changes,
})

describe('the trail of a payment', () => {
  it('finds only its own problems, also when other orders have the same sentence', () => {
    expect(problemsOf(payment({ status: 'UNMATCHED', reason: missing }), problems).map((each) => each.reference)).toEqual(['ORD-1'])
  })

  it('finds a payout problem by its sentence, together with the problem of the order', () => {
    const both = payment({ orderRef: 'ORD-3', status: 'UNMATCHED', reason: `The fee is wrong; ${payout}` })
    expect(problemsOf(both, problems).map((each) => each.reference)).toEqual(['ORD-3', 'QP-1'])
    expect(trailOf(both, problems)).toEqual({ company: 'broken', bank: 'broken' })
  })

  it('never says that the bank is fine if that was not proved', () => {
    expect(trailOf(payment({ status: 'UNMATCHED', reason: missing }), problems)).toEqual({ company: 'broken', bank: 'quiet' })
    expect(trailOf(payment({ orderRef: 'ORD-8', status: 'UNMATCHED', reason: payout }), problems)).toEqual({ company: 'ok', bank: 'broken' })
    expect(trailOf(payment(), problems)).toEqual({ company: 'ok', bank: 'ok' })
  })

  it('knows which file a waiting payment needs', () => {
    expect(trailOf(payment({ status: 'WAITING', reason: 'No uploaded bank statement covers 2026-11-02' }), []))
      .toEqual({ company: 'ok', bank: 'waiting' })
    expect(trailOf(payment({ status: 'WAITING', reason: 'No uploaded QuickPay report covers 2026-11-01' }), []))
      .toEqual({ company: 'waiting', bank: 'quiet' })
  })

  it('is corrected only when every problem has an approved correction', () => {
    const both = payment({ orderRef: 'ORD-3', status: 'UNMATCHED', reason: `The fee is wrong; ${payout}` })
    const fee = correction({ status: 'APPROVED' })
    const money = correction({ id: 2, problemType: 'MISSING_BANK_CREDIT', reference: 'QP-1' })
    expect(fixOf(both, problems, [fee])).toBeNull()
    expect(fixOf(both, problems, [fee, money])).toBe('proposed')
    expect(fixOf(both, problems, [fee, { ...money, status: 'APPROVED' }])).toBe('corrected')
    expect(fixOf(both, problems, [fee, { ...money, status: 'REVERSED' }])).toBeNull()
    expect(fixOf(payment(), problems, [fee])).toBeNull()
  })
})

describe('lists', () => {
  const all = [
    payment({ orderRef: 'ORD-1', date: '2026-11-03', amount: 'LKR 1000.00' }),
    payment({ orderRef: 'ORD-2', date: '2026-11-01', amount: 'LKR 90.00', provider: 'DEMOPAY' }),
    payment({ orderRef: 'ORD-3', date: '2026-11-02', amount: 'LKR 90.00', status: 'UNMATCHED', reason: 'The fee is wrong' }),
  ]
  const none = { status: 'ALL', company: '', from: '', to: '', search: '' } as const
  const names = (payments: Payment[]) => payments.map((each) => each.orderRef.slice(-1)).join('')

  it('filters', () => {
    expect(names(filterPayments(all, none))).toBe('123')
    expect(names(filterPayments(all, { ...none, status: 'UNMATCHED' }))).toBe('3')
    expect(names(filterPayments(all, { ...none, company: 'DemoPay' }))).toBe('2')
    expect(names(filterPayments(all, { ...none, from: '2026-11-02', to: '2026-11-03' }))).toBe('13')
    expect(names(filterPayments(all, { ...none, search: ' FEE is ' }))).toBe('3')
  })

  it('sorts amounts as numbers and keeps equal ones in order', () => {
    expect(names(sortPayments(all, 'amount', false))).toBe('231')
    expect(names(sortPayments(all, 'amount', true))).toBe('123')
    expect(names(sortPayments(all, 'date', false))).toBe('231')
  })

  it('adds up the money of each kind, most money first, and never lets minus hide plus', () => {
    const tooMuch: Problem = { type: 'WRONG_AMOUNT', source: 'QuickPay', reference: 'ORD-5', amount: 'LKR 50.00', explanation: '' }
    expect(moneyByType([...problems, tooMuch, { ...tooMuch, reference: 'ORD-6', amount: 'LKR -50.00' }])).toEqual([
      { type: 'MISSING_BANK_CREDIT', count: 2, amount: 'LKR 1800.00' },
      { type: 'MISSING_IN_REPORT', count: 2, amount: 'LKR 300.00' },
      { type: 'WRONG_AMOUNT', count: 2, amount: 'LKR 100.00' },
      { type: 'FEE_DIFFERENCE', count: 1, amount: 'LKR 5.00' },
    ])
  })
})

describe('counting by day', () => {
  it('includes days without payments', () => {
    const { byMonth, periods } = countByPeriod([payment({ date: '2026-10-30' }), payment({ date: '2026-11-01', status: 'WAITING' })])
    expect(byMonth).toBe(false)
    expect(periods.map((period) => `${period.from} ${period.counts.MATCHED} ${period.counts.WAITING}`))
      .toEqual(['2026-10-30 1 0', '2026-10-31 0 0', '2026-11-01 0 1'])
  })

  it('counts a long time by month', () => {
    const { byMonth, periods } = countByPeriod([payment({ date: '2026-09-15' }), payment({ date: '2026-11-20' }), payment({ date: '2026-11-21' })])
    expect(byMonth).toBe(true)
    expect(periods.map(({ from, to, counts }) => `${from} ${to} ${counts.MATCHED}`))
      .toEqual(['2026-09-15 2026-09-30 1', '2026-10-01 2026-10-31 0', '2026-11-01 2026-11-21 2'])
  })

  it('adds the money of each day, but never of two currencies', () => {
    const day = [payment(), payment({ amount: 'LKR 50.25' }), payment({ status: 'UNMATCHED', amount: 'LKR 7.00' })]
    expect(countByPeriod(day).periods[0]?.sums).toEqual({ MATCHED: 'LKR 150.25', UNMATCHED: 'LKR 7.00', WAITING: 'LKR 0.00' })
    expect(countByPeriod([...day, payment({ amount: 'USD 1.00' })]).periods[0]?.sums).toBeNull()
  })

  it('counts the matched orders of each payment company', () => {
    expect(matchedByCompany([payment(), payment({ status: 'UNMATCHED' }), payment({ provider: 'DEMOPAY' })])).toEqual([
      { company: 'DEMOPAY', matched: 1, orders: 1 },
      { company: 'QUICKPAY', matched: 1, orders: 2 },
    ])
  })

  it('needs no payments', () => {
    expect(countByPeriod([]).periods).toEqual([])
  })
})

describe('corrections', () => {
  it('lists what people did, newest first', () => {
    const list = [
      correction({ status: 'REJECTED', decidedBy: 'bala', decidedAt: '2026-12-03T05:00:00Z' }),
      correction({ id: 2, proposedAt: '2026-12-02T05:00:00Z' }),
    ]
    expect(activityOf(list).map(({ who, what, correction: { id } }) => `${who} ${what} ${id}`))
      .toEqual(['bala rejected 1', 'asha proposed 2', 'asha proposed 1'])
  })

  it('can cancel an approved correction once, and never a cancellation', () => {
    const approved = correction({ status: 'APPROVED' })
    const reversal = correction({ id: 2, reversesId: 1 })
    expect(canBeCancelled(approved, [approved])).toBe(true)
    expect(canBeCancelled(approved, [approved, reversal])).toBe(false)
    expect(canBeCancelled(approved, [approved, { ...reversal, status: 'REJECTED' }])).toBe(true)
    expect(canBeCancelled({ ...reversal, status: 'APPROVED' }, [])).toBe(false)
  })
})

it('shows 100% only when everything matches', () => {
  expect([matchRate(276, 300), matchRate(9999, 10000), matchRate(5, 5), matchRate(0, 0)]).toEqual(['92%', '99.9%', '100%', '0%'])
})
