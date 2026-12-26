import type { ReactNode } from 'react'
import type { JournalLine } from '../api'
import { ACCOUNT_NAMES } from '../labels'
import { currencyOf, formatAmount, formatMoney, type Money } from '../money'

/* The look of an account book: pale rules, column lines and a double line under a final total. */

/** Names the currency once in the head of the columns, if all amounts have the same one. */
export function commonCurrency(amounts: Money[]): string | null {
  const [first, ...others] = new Set(amounts.map(currencyOf))
  return first && others.length === 0 ? first : null
}

export const inColumn = (amount: Money, currency: string | null) => (currency ? formatAmount(amount) : formatMoney(amount))

export function MoneyHead({ currency, children }: { currency: string | null; children: string }) {
  return (
    <th scope="col" className="w-20 border-l border-line px-1.5 py-2 text-right text-sm font-semibold text-muted sm:w-24 sm:px-3 md:w-36">
      {children}{currency && <span className="font-normal"> {currency}</span>}
    </th>
  )
}

export function MoneyCell({ children }: { children?: ReactNode }) {
  return <td className="border-l border-line px-1.5 py-2.5 text-right whitespace-nowrap tabular-nums max-sm:text-sm sm:px-3">{children}</td>
}

export function JournalTable({ lines, caption }: { lines: JournalLine[]; caption: string }) {
  const currency = commonCurrency(lines.map((line) => line.amount))
  return (
    <table className="w-full">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr>
          <th scope="col" className="py-2 pr-2 text-left text-sm font-semibold text-muted">Account</th>
          <MoneyHead currency={currency}>Debit</MoneyHead>
          <MoneyHead currency={currency}>Credit</MoneyHead>
        </tr>
      </thead>
      <tbody>
        {lines.map((line, index) => (
          <tr key={index} className="border-t border-line">
            {/* In a journal, the credited account is written further to the right. */}
            <th scope="row" className={`py-2.5 pr-2 text-left font-normal ${line.side === 'CREDIT' ? 'pl-3 sm:pl-4' : ''}`}>
              {ACCOUNT_NAMES[line.account]}
            </th>
            <MoneyCell>{line.side === 'DEBIT' && inColumn(line.amount, currency)}</MoneyCell>
            <MoneyCell>{line.side === 'CREDIT' && inColumn(line.amount, currency)}</MoneyCell>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
