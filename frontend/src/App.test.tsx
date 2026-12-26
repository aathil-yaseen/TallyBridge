import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { StrictMode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Correction, MatchingReport, Me } from './api'
import { App } from './App'
import { showToast } from './components/feedback'
import { clearAll, corrections, matching } from './store'
import { setWide } from './test-setup'

type Answer = { status: number; body?: unknown }

/** Answers of a pretend server, by "METHOD path". A test can change them while it runs. */
let answers: Record<string, Answer>
const fetchMock = vi.fn(async (path: string, init: RequestInit = {}) => {
  const request = `${init.method ?? 'GET'} ${path}`
  const answer = answers[request]
  if (!answer) {
    throw new Error(`The test has no answer for ${request}`)
  }
  return new Response(answer.body === undefined ? null : JSON.stringify(answer.body), { status: answer.status })
})

const report: MatchingReport = {
  summary: { orders: 2, matched: 1, unmatched: 1, waiting: 0, problems: 2 },
  payments: [
    { orderRef: 'ORD-1', date: '2026-11-01', provider: 'DemoPay', amount: 'LKR 15000.00', status: 'MATCHED', reason: null },
    { orderRef: 'ORD-2', date: '2026-11-02', provider: 'QuickPay', amount: 'LKR 500.00', status: 'UNMATCHED', reason: 'The fee is wrong' },
  ],
  problems: [
    { type: 'FEE_DIFFERENCE', source: 'QuickPay', reference: 'ORD-2', amount: 'LKR 75.00', explanation: 'The fee is wrong' },
    { type: 'LATE_PAYOUT', source: 'DemoPay', reference: 'DP-1', amount: 'LKR 900.00', explanation: 'It came late' },
  ],
  waiting: [],
}

const proposal: Correction = {
  id: 7, problemType: 'FEE_DIFFERENCE', source: 'QuickPay', reference: 'ORD-2', amount: 'LKR 75.00',
  reason: 'Agreed fee is 3%', status: 'PROPOSED', proposedBy: 'asha', proposedAt: '2026-12-01T05:00:00Z',
  decidedBy: null, decidedAt: null, decisionNote: null, reversesId: null,
  lines: [
    { account: 'TO_RECOVER_FROM_PROVIDER', side: 'DEBIT', amount: 'LKR 75.00' },
    { account: 'PAYMENT_FEES', side: 'CREDIT', amount: 'LKR 75.00' },
  ],
}

const me = (changes: Partial<Me> = {}): Me => ({ username: 'asha', uploadsAllowed: true, demoPeople: [], ...changes })

beforeEach(() => {
  answers = {
    'GET /api/me': { status: 200, body: me() },
    'GET /api/matching': { status: 200, body: report },
    'GET /api/corrections': { status: 200, body: [] },
  }
  clearAll()
  setWide(true)
  localStorage.clear()
  vi.stubGlobal('fetch', fetchMock)
  document.cookie = 'XSRF-TOKEN=a-token'
})

afterEach(() => {
  cleanup()
  fetchMock.mockClear()
  vi.unstubAllGlobals()
  window.location.hash = ''
})

function open(path: string, username: string | null = 'asha') {
  answers['GET /api/me'] = { status: 200, body: { ...me(), ...answers['GET /api/me']?.body as Me, username } }
  window.location.hash = `#/${path}`
  render(<StrictMode><App /></StrictMode>)
  return userEvent.setup()
}

/** The settings of the last change that was sent to this address. */
function lastPost(path: string): RequestInit {
  const call = fetchMock.mock.calls.findLast(([requested, init]) => requested === path && init?.method === 'POST')
  if (!call?.[1]) {
    throw new Error(`Nothing was sent to ${path}`)
  }
  return call[1]
}

describe('signing in', () => {
  it('says so when the password is wrong, then signs in with the CSRF token', async () => {
    answers['POST /api/login'] = { status: 401 }
    const user = open('', null)
    await user.type(await screen.findByLabelText('Username'), 'asha')
    await user.type(screen.getByLabelText('Password'), 'not a real & password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect((await screen.findByRole('alert')).textContent).toBe('The username or password is wrong.')

    answers['POST /api/login'] = { status: 204 }
    answers['GET /api/me'] = { status: 200, body: me() }
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    await screen.findByText(/^1 of 2 payments does not add up/)
    const request = lastPost('/api/login')
    expect(new Headers(request.headers).get('X-XSRF-TOKEN')).toBe('a-token')
    expect(String(request.body)).toBe('username=asha&password=not+a+real+%26+password')
  })

  it('says so after too many wrong passwords, and offers no demo people', async () => {
    answers['POST /api/login'] = { status: 429 }
    const user = open('', null)
    await user.type(await screen.findByLabelText('Username'), 'asha')
    await user.type(screen.getByLabelText('Password'), 'wrong')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    expect((await screen.findByRole('alert')).textContent).toBe('Too many wrong passwords. Wait 15 minutes, then try again.')
    expect(screen.queryByText('Try the online demo')).toBeNull()
  })

  it('lets a visitor of the online demo in with one press', async () => {
    const demoPeople = [{ username: 'asha', password: 'demo-asha' }, { username: 'bala', password: 'demo-bala' }]
    answers['GET /api/me'] = { status: 200, body: me({ demoPeople }) }
    answers['POST /api/login'] = { status: 204 }
    const user = open('', null)
    const button = await screen.findByRole('button', { name: 'Enter as bala' })
    answers['GET /api/me'] = { status: 200, body: me({ username: 'bala', demoPeople }) }
    await user.click(button)
    await screen.findByText(/^1 of 2 payments does not add up/)
    expect(String(lastPost('/api/login').body)).toBe('username=bala&password=demo-bala')
  })

  it('can show the typed password', async () => {
    const user = open('', null)
    const field = await screen.findByLabelText<HTMLInputElement>('Password')
    expect(field.type).toBe('password')
    await user.click(screen.getByRole('button', { name: 'Show what I type' }))
    expect(field.type).toBe('text')
  })

  it('shows the login again when the session has ended', async () => {
    answers['GET /api/matching'] = { status: 401 }
    open('payments')
    await screen.findByLabelText('Password')
    expect(screen.getByText('You were signed out. Sign in again.')).toBeTruthy()
  })

  it('forgets all data when someone signs out', async () => {
    answers['POST /api/logout'] = { status: 204 }
    const user = open('payments')
    await screen.findByText('ORD-2')
    act(() => showToast('Only for asha'))
    await user.click(screen.getByRole('button', { name: 'Sign out' }))
    await screen.findByLabelText('Password')
    expect(matching.read().data).toBeNull()

    answers['POST /api/login'] = { status: 204 }
    answers['GET /api/me'] = { status: 200, body: me({ username: 'bala' }) }
    await user.type(screen.getByLabelText('Username'), 'bala')
    await user.type(screen.getByLabelText('Password'), 'a password')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await screen.findByText('ORD-2')
    expect(screen.queryByText('Only for asha')).toBeNull()
  })
})

describe('every screen', () => {
  it('shows an error and can try again', async () => {
    answers['GET /api/matching'] = { status: 500, body: { detail: 'The database is down' } }
    const user = open('payments')
    expect((await screen.findByRole('alert')).textContent).toBe('The database is down')

    answers['GET /api/matching'] = { status: 200, body: report }
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await screen.findByText('ORD-2')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it.each([['overview', 'There are no payments yet'], ['payments', 'There are no payments yet'], ['corrections', 'Nothing to do here'], ['ledger', 'The ledger is empty']])(
    'explains an empty %s', async (path, title) => {
      answers['GET /api/matching'] = { status: 200, body: { summary: { orders: 0, matched: 0, unmatched: 0, waiting: 0, problems: 0 }, payments: [], problems: [], waiting: [] } }
      answers['GET /api/ledger'] = { status: 200, body: { balances: [], journals: [] } }
      open(path)
      await screen.findByRole('heading', { name: title })
    })

  it('starts at the top, but stays in place when only a filter changes', async () => {
    answers['GET /api/ledger'] = { status: 200, body: { balances: [], journals: [] } }
    const scroll = vi.spyOn(window, 'scrollTo')
    const user = open('payments')
    const filter = await screen.findByRole('link', { name: 'Matched 1' })
    scroll.mockClear()
    await user.click(filter)
    await screen.findByText('ORD-1')
    expect(scroll).not.toHaveBeenCalled()
    await user.click(screen.getByRole('link', { name: 'Ledger' }))
    await screen.findByRole('heading', { name: 'The ledger is empty' })
    expect(scroll).toHaveBeenCalledWith(0, 0)
  })

  it('says once that the server does not answer, although two requests fail', async () => {
    answers['GET /api/matching'] = { status: 500, body: { detail: 'The database is down' } }
    answers['GET /api/corrections'] = { status: 500, body: { detail: 'The database is down' } }
    const user = open('')
    await screen.findByRole('alert')
    await waitFor(() => expect(corrections.read().error).not.toBeNull())
    expect(screen.getAllByRole('alert')).toHaveLength(1)

    answers['GET /api/matching'] = { status: 200, body: report }
    answers['GET /api/corrections'] = { status: 200, body: [] }
    await user.click(screen.getByRole('button', { name: 'Try again' }))
    await screen.findByText(/^1 of 2 payments does not add up/)
  })

  it('says so when the address is wrong', async () => {
    open('no-such-page')
    await screen.findByRole('heading', { name: 'This page does not exist' })
  })

  it('has the same menu on a phone', async () => {
    setWide(false)
    open('payments')
    const menu = within(await screen.findByRole('navigation', { name: 'Screens' }))
    expect(menu.getAllByRole('link').map((link) => link.textContent)).toEqual(['Overview', 'Payments', 'Corrections', 'Ledger', 'Upload'])
    expect(menu.getByRole('link', { name: 'Payments' }).getAttribute('aria-current')).toBe('page')
  })
})

describe('the overview', () => {
  it('counts real data and links each number to its list', async () => {
    answers['GET /api/corrections'] = { status: 200, body: [proposal] }
    open('', 'bala')
    await screen.findByText('1 correction is waiting for your decision.')
    expect(screen.getByRole('link', { name: '50%' }).getAttribute('href')).toBe('#/payments?status=matched')
    expect(screen.getByRole('link', { name: '1 problem between the payment companies and the bank' }).getAttribute('href')).toBe('#/corrections?stage=all&route=bank')
    expect(screen.getByRole('link', { name: '2 Nov 2026: 0 matched, 1 unmatched' }).getAttribute('href'))
      .toBe('#/payments?status=all&from=2026-11-02&to=2026-11-02')
    expect(screen.getByText(/proposed correction 7/)).toBeTruthy()
  })

  it('writes the orders as a sum of real amounts', async () => {
    open('overview')
    expect((await screen.findByRole('link', { name: '15,000.00' })).getAttribute('href')).toBe('#/payments?status=matched')
    expect(screen.getByRole('link', { name: '500.00' }).getAttribute('href')).toBe('#/payments?status=unmatched')
    expect(screen.getByRole('link', { name: '15,500.00' }).getAttribute('href')).toBe('#/payments?status=all')
    expect(screen.queryByText('Waiting (LKR)')).toBeNull() // Nothing waits, so the sum has only two parts.
  })

  it('does not ask people to decide their own proposal', async () => {
    answers['GET /api/corrections'] = { status: 200, body: [proposal] }
    open('', 'asha')
    await screen.findByText(/proposed correction 7/)
    expect(screen.queryByText(/waiting for your decision/)).toBeNull()
  })
})

describe('payments', () => {
  it('shows unmatched payments first, and the others on request', async () => {
    const user = open('payments')
    await screen.findByText('ORD-2')
    expect(screen.queryByText('ORD-1')).toBeNull()

    await user.click(screen.getByRole('link', { name: 'Matched 1' }))
    expect(await screen.findByText('ORD-1')).toBeTruthy()
    expect(screen.getByText('LKR 15,000.00')).toBeTruthy()
    expect(screen.queryByText('ORD-2')).toBeNull()
  })

  it('searches, keeps the search in the address and can clear it', async () => {
    const user = open('payments?status=all')
    await screen.findByText('ORD-1')
    await user.type(screen.getByRole('searchbox'), 'ord-1')
    expect(screen.queryByText('ORD-2')).toBeNull()
    expect(window.location.hash).toBe('#/payments?status=all&search=ord-1')
    await user.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(screen.getByText('ORD-2')).toBeTruthy()
  })

  it('sorts by a column in both directions', async () => {
    const user = open('payments?status=all')
    const orders = () => screen.getAllByRole('rowheader').map((cell) => cell.textContent?.slice(0, 5))
    await screen.findByText('ORD-1')
    await user.click(screen.getByRole('button', { name: 'Amount' }))
    expect(orders()).toEqual(['ORD-2', 'ORD-1'])
    await user.click(screen.getByRole('button', { name: 'Amount' }))
    expect(orders()).toEqual(['ORD-1', 'ORD-2'])
    expect(screen.getByRole('columnheader', { name: 'Amount' }).getAttribute('aria-sort')).toBe('descending')
  })

  it('shows 25 payments on a page', async () => {
    const payments = Array.from({ length: 30 }, (_, index) => ({ ...report.payments[0], orderRef: `ORD-${index + 100}` }))
    answers['GET /api/matching'] = { status: 200, body: { ...report, payments } }
    const user = open('payments?status=all')
    await screen.findByText('1 to 25 of 30')
    expect(screen.queryByText('ORD-125')).toBeNull()
    await user.click(screen.getByRole('button', { name: 'Next page' }))
    expect(screen.getByText('ORD-125')).toBeTruthy()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Next page' }).disabled).toBe(true)
  })

  it('opens one payment and leads to its problem', async () => {
    const user = open('payments')
    await user.click(await screen.findByRole('link', { name: 'ORD-2' }))
    const details = within(await screen.findByRole('dialog', { name: 'ORD-2' }))
    expect(details.getByText('No problem was found here, but the arrival is not proved yet.')).toBeTruthy()
    await user.click(details.getByRole('link', { name: 'Correct it' }))
    await screen.findByRole('dialog', { name: 'Wrong fee' })
  })

  it('closes the details and keeps the filter', async () => {
    const user = open('payments?status=all&order=ORD-1')
    await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(window.location.hash).toBe('#/payments?status=all')
  })

  it('marks a payment whose problem was corrected', async () => {
    answers['GET /api/corrections'] = { status: 200, body: [{ ...proposal, status: 'APPROVED' }] }
    open('payments')
    await screen.findByText('Corrected')
  })

  it('filters in a panel on a phone', async () => {
    setWide(false)
    const user = open('payments?status=all')
    await user.click(await screen.findByRole('button', { name: 'Filter' }))
    await user.selectOptions(screen.getByLabelText('Company'), 'DemoPay')
    await user.click(screen.getByRole('button', { name: 'Show 1 payments' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.getByText('ORD-1')).toBeTruthy()
    expect(screen.queryByText('ORD-2')).toBeNull()
  })
})

describe('corrections', () => {
  it('proposes a correction only for problems that change amounts', async () => {
    answers['POST /api/corrections'] = { status: 201, body: proposal }
    const user = open('corrections?stage=all')
    const buttons = await screen.findAllByRole('button', { name: 'Propose correction' })
    expect(buttons).toHaveLength(1)
    await user.click(buttons[0]!)
    const dialog = within(screen.getByRole('dialog', { name: 'Propose a correction' }))
    expect(document.activeElement).toBe(dialog.getByLabelText('Why is this correction needed?'))
    expect(dialog.getByRole<HTMLButtonElement>('button', { name: 'Propose correction' }).disabled).toBe(true)
    await user.type(dialog.getByLabelText('Why is this correction needed?'), 'Agreed fee is 3%')

    answers['GET /api/corrections'] = { status: 200, body: [proposal] }
    await user.click(dialog.getByRole('button', { name: 'Propose correction' }))

    await screen.findByText('Correction 7 is proposed. Another person must approve it.')
    expect(JSON.parse(String(lastPost('/api/corrections').body))).toEqual({
      type: 'FEE_DIFFERENCE', source: 'QuickPay', reference: 'ORD-2', reason: 'Agreed fee is 3%',
    })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByRole('button', { name: 'Propose correction' })).toBeNull()
  })

  it('does not let people decide their own proposal', async () => {
    answers['GET /api/corrections'] = { status: 200, body: [proposal] }
    open('corrections?stage=waiting&correction=7', 'asha')
    await screen.findByText('You proposed this, so another person must decide.')
    expect(screen.queryByRole('button', { name: 'Approve' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Reject' })).toBeNull()
  })

  it('asks before approving, and shows why the server refuses', async () => {
    answers['GET /api/corrections'] = { status: 200, body: [proposal] }
    answers['POST /api/corrections/7/approve'] = { status: 409, body: { detail: 'The problem has changed' } }
    const user = open('corrections?stage=waiting', 'bala')
    await user.click(await screen.findByRole('button', { name: 'Approve' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Approve correction 7?' }))
    await user.click(dialog.getByRole('button', { name: 'Approve' }))
    expect((await dialog.findByRole('alert')).textContent).toBe('The problem has changed')

    const approved = { ...proposal, status: 'APPROVED', decidedBy: 'bala', decidedAt: '2026-12-02T05:00:00Z' }
    answers['POST /api/corrections/7/approve'] = { status: 200, body: approved }
    answers['GET /api/corrections'] = { status: 200, body: [approved] }
    await user.click(dialog.getByRole('button', { name: 'Approve' }))
    await screen.findByText('Correction 7 is approved and written in the ledger.')
    expect(screen.getByRole('link', { name: 'Decided 1' })).toBeTruthy()
  })

  it('rejects only with a note', async () => {
    answers['GET /api/corrections'] = { status: 200, body: [proposal] }
    answers['POST /api/corrections/7/reject'] = { status: 200, body: { ...proposal, status: 'REJECTED' } }
    const user = open('corrections?stage=waiting&correction=7', 'bala')
    await user.click(await screen.findByRole('button', { name: 'Reject' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Reject correction 7?' }))
    expect(dialog.getByRole<HTMLButtonElement>('button', { name: 'Reject' }).disabled).toBe(true)
    await user.type(dialog.getByLabelText('Why do you reject it?'), 'Fee was 3.5%')
    await user.click(dialog.getByRole('button', { name: 'Reject' }))
    await waitFor(() => expect(lastPost('/api/corrections/7/reject').body).toBe('{"note":"Fee was 3.5%"}'))
  })

  it('proposes to cancel an approved correction', async () => {
    const approved = { ...proposal, status: 'APPROVED', decidedBy: 'bala', decidedAt: '2026-12-02T05:00:00Z' }
    answers['GET /api/corrections'] = { status: 200, body: [approved] }
    answers['POST /api/corrections/7/reverse'] = { status: 201, body: { ...proposal, id: 8, reversesId: 7 } }
    const user = open('corrections?stage=decided&correction=7')
    await user.click(await screen.findByRole('button', { name: 'Propose to cancel' }))
    const dialog = within(screen.getByRole('dialog', { name: 'Cancel correction 7?' }))
    await user.type(dialog.getByLabelText('Why should this correction be cancelled?'), 'The money came')
    await user.click(dialog.getByRole('button', { name: 'Propose to cancel' }))
    await screen.findByText('Correction 8 is proposed. It cancels correction 7.')
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull()) // Else the message is hidden behind it.
    expect(lastPost('/api/corrections/7/reverse').body).toBe('{"reason":"The money came"}')
  })
})

describe('uploading', () => {
  it.each([
    [{ status: 201 }, { status: 'COMPLETED', alreadyImported: false, rowsWithErrors: 0, errors: [] }, 'Saved 3 rows from orders.csv.'],
    [{ status: 200 }, { status: 'COMPLETED', alreadyImported: true, rowsWithErrors: 0, errors: [] }, 'We already have this file, as orders.csv. Nothing new was saved.'],
    [{ status: 422 }, { status: 'FAILED', alreadyImported: false, rowsWithErrors: 1, errors: [{ row: 2, error: 'No amount' }] }, 'Row 2: No amount'],
  ])('explains the answer %o', async (answer, result, message) => {
    answers['POST /api/imports'] = { ...answer, body: { source: 'Demo Shop', fileName: 'orders.csv', totalRows: 3, ...result } }
    const user = open('upload')
    await user.upload(await screen.findByLabelText('Choose file for Demo Shop'), new File(['a,b'], 'orders.csv', { type: 'text/csv' }))
    await screen.findByText(message)
    expect((lastPost('/api/imports').body as FormData).get('source')).toBe('Demo Shop')
  })

  it('is switched off in the online demo', async () => {
    answers['GET /api/me'] = { status: 200, body: me({ uploadsAllowed: false }) }
    open('upload')
    await screen.findByText('Uploading is switched off in this online demo.')
    expect(screen.getByLabelText<HTMLInputElement>('Choose file for Demo Shop').disabled).toBe(true)
  })

  it('shows why a file was refused', async () => {
    answers['POST /api/imports'] = { status: 400, body: { detail: 'The columns are wrong' } }
    const user = open('upload')
    await user.upload(await screen.findByLabelText('Choose file for Demo Bank'), new File(['a,b'], 'x.csv', { type: 'text/csv' }))
    expect((await screen.findByRole('alert')).textContent).toBe('The columns are wrong')
  })
})

it('shows equal totals and what is left on each account in the ledger', async () => {
  answers['GET /api/ledger'] = {
    status: 200,
    body: {
      balances: [
        { account: 'PAYMENT_FEES', debits: 'LKR 0.00', credits: 'LKR 75.00' },
        { account: 'TO_RECOVER_FROM_PROVIDER', debits: 'LKR 75.00', credits: 'LKR 0.00' },
      ],
      journals: [{ journalId: 1, correctionId: 7, postedAt: '2026-12-02T05:00:00Z', lines: proposal.lines }],
    },
  }
  open('ledger')
  const table = within(await screen.findByRole('table', { name: 'Account totals' }))
  expect(within(table.getByRole('row', { name: /^Total/ })).getAllByText('75.00')).toHaveLength(2)
  expect(table.getByText('75.00 credit left')).toBeTruthy()
  expect(screen.getByText('Debits and credits are equal')).toBeTruthy()
})
