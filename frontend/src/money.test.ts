import { describe, expect, it } from 'vitest'
import { compareMoney, difference, formatAmount, formatMoney, formatMoneyIn, isZero, totals } from './money'

describe('money', () => {
  it.each([
    ['LKR 75.00', 'LKR 75.00'],
    ['LKR 0.05', 'LKR 0.05'],
    ['LKR -0.05', 'LKR -0.05'],
    ['LKR -15000.00', 'LKR -15,000.00'],
    ['LKR 1234567.89', 'LKR 1,234,567.89'],
    ['JPY 1500', 'JPY 1,500'],
  ])('shows %s as %s', (money, shown) => {
    expect(formatMoney(money)).toBe(shown)
  })

  it('formats amounts inside a sentence and changes nothing else', () => {
    expect(formatMoneyIn('Payout QP-2026-11-09 (LKR 148301.79) was due on 2026-11-10; the bank received LKR 0.00'))
      .toBe('Payout QP-2026-11-09 (LKR 148,301.79) was due on 2026-11-10; the bank received LKR 0.00')
  })

  it('adds cents exactly, even above the largest exact JavaScript number', () => {
    expect(totals(['LKR 0.10', 'LKR 0.20']).get('LKR')).toBe('LKR 0.30')
    expect(totals(['LKR 90071992547409.93', 'LKR 0.01']).get('LKR')).toBe('LKR 90071992547409.94')
  })

  it('never mixes currencies', () => {
    expect([...totals(['LKR 1.00', 'USD 2.00', 'LKR -1.00'])]).toEqual([['LKR', 'LKR 0.00'], ['USD', 'USD 2.00']])
  })

  it('compares and subtracts by value, not by letters', () => {
    expect(compareMoney('LKR 1000.00', 'LKR 90.00')).toBe(1)
    expect(compareMoney('LKR -1.00', 'LKR 0.00')).toBe(-1)
    expect(compareMoney('LKR 5.00', 'LKR 5.00')).toBe(0)
    expect(difference('LKR 0.10', 'LKR 0.30')).toBe('LKR -0.20')
    expect(() => difference('LKR 1.00', 'USD 1.00')).toThrow('Cannot compare')
    expect(formatAmount('LKR 148301.79')).toBe('148,301.79')
  })

  it('knows zero and refuses text that is not an amount', () => {
    expect(isZero('LKR 0.00')).toBe(true)
    expect(isZero('LKR 0.01')).toBe(false)
    expect(() => formatMoney('75.00')).toThrow('Not an amount')
  })
})
