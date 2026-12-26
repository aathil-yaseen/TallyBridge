import type { LedgerView } from '../api'
import { commonCurrency, inColumn, JournalTable, MoneyCell, MoneyHead } from '../components/book'
import { ButtonLink, FIELD, TextLink } from '../components/controls'
import { Badge, EmptyState, Loaded, PageTitle, Panel } from '../components/feedback'
import { ACCOUNT_NAMES, formatMoment } from '../labels'
import { compareMoney, difference, isZero, type Money, totals } from '../money'
import { href, setParams, useRoute } from '../router'
import { ledger, useResource } from '../store'

export function LedgerScreen() {
  const book = useResource(ledger)
  return (
    <>
      <PageTitle title="Ledger">
        Approved corrections only. Nothing here is ever changed or deleted. A mistake is cancelled with an opposite journal.
      </PageTitle>
      <Loaded {...book}>
        {(view) => (view.journals.length === 0
          ? (
            <Panel>
              <EmptyState title="The ledger is empty" action={<ButtonLink href={href('corrections')}>See the problems</ButtonLink>}>
                Propose a correction, then ask another person to approve it. The approved correction is written here.
              </EmptyState>
            </Panel>
          )
          : <Book view={view} />)}
      </Loaded>
    </>
  )
}

function Book({ view: { balances, journals } }: { view: LedgerView }) {
  const { params } = useRoute()
  const wanted = params.get('account') ?? ''
  const accounts = [...new Set(balances.map((balance) => balance.account))]
  const shown = journals.filter((journal) => wanted === '' || journal.lines.some((line) => line.account === wanted)).toReversed()

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[1.15fr_1fr]">
      <div className="xl:sticky xl:top-8"><AccountTotals balances={balances} /></div>
      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-bold text-ink">Journals</h2>
          <label className="block w-full sm:w-72">
            <span className="sr-only">Account</span>
            <select value={wanted} onChange={(event) => setParams({ account: event.target.value })} className={FIELD}>
              <option value="">Every account</option>
              {accounts.map((account) => <option key={account} value={account}>{ACCOUNT_NAMES[account]}</option>)}
            </select>
          </label>
        </div>
        {shown.length === 0 && <Panel><EmptyState title="No journals fit">Choose another account.</EmptyState></Panel>}
        <ol className="space-y-4">
          {shown.map(({ journalId, correctionId, postedAt, lines }) => (
            <li key={journalId}>
              <Panel className="p-4 md:p-5">
                <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4">
                  <h3 className="font-bold text-ink">Journal {journalId}</h3>
                  <p className="text-muted">{formatMoment(postedAt)}</p>
                </div>
                <JournalTable lines={lines} caption={`Journal ${journalId}`} />
                <p className="mt-3">
                  <TextLink href={href('corrections', { stage: 'decided', correction: String(correctionId) })}>From correction {correctionId}</TextLink>
                </p>
              </Panel>
            </li>
          ))}
        </ol>
      </section>
    </div>
  )
}

function AccountTotals({ balances }: { balances: LedgerView['balances'] }) {
  const debits = totals(balances.map((balance) => balance.debits))
  const credits = totals(balances.map((balance) => balance.credits))
  const currency = commonCurrency(balances.map((balance) => balance.debits))
  const isBalanced = [...debits].every(([code, debit]) => compareMoney(debit, credits.get(code) ?? `${code} 0`) === 0)

  return (
    <Panel className="p-4 md:p-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-ink">Account totals</h2>
        {isBalanced
          ? <Badge tone="settled">Debits and credits are equal</Badge>
          : <Badge tone="broken">Debits and credits differ</Badge>}
      </div>
      <table className="w-full">
        <caption className="sr-only">Account totals</caption>
        <thead>
          <tr>
            <th scope="col" className="py-2 pr-3 text-left text-sm font-semibold text-muted">Account</th>
            <MoneyHead currency={currency}>Debit</MoneyHead>
            <MoneyHead currency={currency}>Credit</MoneyHead>
          </tr>
        </thead>
        <tbody>
          {balances.map(({ account, debits: debit, credits: credit }) => (
            <tr key={`${account} ${debit}`} className="border-t border-line align-top">
              <th scope="row" className="py-2.5 pr-3 text-left font-normal">
                {ACCOUNT_NAMES[account]}
                <Balance debit={debit} credit={credit} currency={currency} />
              </th>
              <MoneyCell>{inColumn(debit, currency)}</MoneyCell>
              <MoneyCell>{inColumn(credit, currency)}</MoneyCell>
            </tr>
          ))}
        </tbody>
        <tfoot>
          {[...debits].map(([code, debit]) => (
            <tr key={code} className="border-t-2 border-ink font-bold">
              <th scope="row" className="py-3 pr-3 text-left">Total</th>
              <MoneyCell><Total amount={inColumn(debit, currency)} /></MoneyCell>
              <MoneyCell><Total amount={inColumn(credits.get(code) ?? `${code} 0`, currency)} /></MoneyCell>
            </tr>
          ))}
        </tfoot>
      </table>
    </Panel>
  )
}

/** What is left on the account, on the side that is bigger. */
function Balance({ debit, credit, currency }: { debit: Money; credit: Money; currency: string | null }) {
  const isDebit = compareMoney(debit, credit) > 0
  const left = isDebit ? difference(debit, credit) : difference(credit, debit)
  return (
    <span className="block text-sm text-muted tabular-nums">
      {isZero(left) ? 'Nothing left' : `${inColumn(left, currency)} ${isDebit ? 'debit' : 'credit'} left`}
    </span>
  )
}

/** Accountants put a double line under a final total. */
function Total({ amount }: { amount: string }) {
  return <span className="border-b-3 border-double border-text pb-0.5">{amount}</span>
}
