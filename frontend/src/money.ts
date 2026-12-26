/** The server sends amounts as text, such as "LKR 75.00". We count in whole cents, never in decimals. */
export type Money = string

interface Parts {
  currency: string
  /** All digits together, so 75.00 is 7500. */
  units: bigint
  decimals: number
}

function parse(money: Money): Parts {
  const match = /^([A-Z]{3}) (-?)(\d+)(?:\.(\d+))?$/.exec(money)
  if (!match) {
    throw new Error(`Not an amount: ${money}`)
  }
  const [, currency = '', minus = '', whole = '', fraction = ''] = match
  return { currency, units: BigInt(minus + whole + fraction), decimals: fraction.length }
}

function write({ currency, units, decimals }: Parts, thousandsMark: string): Money {
  const digits = (units < 0n ? -units : units).toString().padStart(decimals + 1, '0')
  const whole = digits.slice(0, digits.length - decimals).replace(/\B(?=(\d{3})+$)/g, thousandsMark)
  const fraction = decimals > 0 ? `.${digits.slice(-decimals)}` : ''
  return `${currency} ${units < 0n ? '-' : ''}${whole}${fraction}`
}

/** "LKR -15000.00" becomes "LKR -15,000.00". */
export function formatMoney(money: Money): string {
  return write(parse(money), ',')
}

/** Does the same for every amount inside a sentence from the server. */
export function formatMoneyIn(text: string): string {
  return text.replace(/\b[A-Z]{3} -?\d+\.\d+\b/g, formatMoney)
}

/** The amount without its currency, for a table that names the currency once at the top. */
export function formatAmount(money: Money): string {
  return formatMoney(money).slice(4)
}

export const currencyOf = (money: Money) => parse(money).currency

/** For sorting: smallest first, one currency after the other. */
export function compareMoney(a: Money, b: Money): number {
  const [left, right] = [parse(a), parse(b)]
  if (left.currency !== right.currency) {
    return left.currency < right.currency ? -1 : 1
  }
  return left.units === right.units ? 0 : left.units < right.units ? -1 : 1
}

/** a minus b. */
export function difference(a: Money, b: Money): Money {
  const [left, right] = [parse(a), parse(b)]
  if (left.currency !== right.currency || left.decimals !== right.decimals) {
    throw new Error(`Cannot compare ${a} with ${b}`)
  }
  return write({ ...left, units: left.units - right.units }, '')
}

export const withoutSign = (money: Money): Money => money.replace(' -', ' ')

/** How big a is next to b, from 0 to 1. Only for the length of a bar, never for an amount. */
export function share(a: Money, b: Money): number {
  const whole = parse(b).units
  return whole === 0n ? 0 : Number((parse(a).units * 10_000n) / whole) / 10_000
}

/** The amount as a plain number. Only for the length of a bar, never for an amount. */
export function sizeOf(money: Money): number {
  const { units, decimals } = parse(money)
  return Number(units) / 10 ** decimals
}

export function isZero(money: Money): boolean {
  return parse(money).units === 0n
}

/** Adds up amounts. Different currencies are never mixed, so each gets its own total. */
export function totals(amounts: Money[]): Map<string, Money> {
  const sums = new Map<string, Parts>()
  for (const amount of amounts) {
    const next = parse(amount)
    const sum = sums.get(next.currency)
    sums.set(next.currency, sum ? { ...sum, units: sum.units + next.units } : next)
  }
  return new Map([...sums].map(([currency, sum]) => [currency, write(sum, '')]))
}
