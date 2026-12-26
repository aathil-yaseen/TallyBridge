import type { Money } from './money'

export type ProblemType =
  | 'MISSING_IN_REPORT'
  | 'UNKNOWN_ORDER'
  | 'DUPLICATE_IN_REPORT'
  | 'CONFLICTING_ROWS'
  | 'WRONG_AMOUNT'
  | 'PAID_TWICE'
  | 'FEE_DIFFERENCE'
  | 'LATE_PAYOUT'
  | 'MISSING_BANK_CREDIT'
  | 'WRONG_BANK_AMOUNT'
  | 'UNKNOWN_BANK_CREDIT'

export type PaymentStatus = 'MATCHED' | 'UNMATCHED' | 'WAITING'

export interface Payment {
  orderRef: string
  date: string
  provider: string
  amount: Money
  status: PaymentStatus
  reason: string | null
}

export interface Problem {
  type: ProblemType
  source: string
  reference: string
  amount: Money
  explanation: string
}

export interface MatchingReport {
  summary: { orders: number; matched: number; unmatched: number; waiting: number; problems: number }
  payments: Payment[]
  problems: Problem[]
  waiting: { source: string; reference: string; reason: string }[]
}

export type Account =
  | 'BANK'
  | 'PROVIDER_RECEIVABLE'
  | 'PAYMENT_FEES'
  | 'TO_RECOVER_FROM_PROVIDER'
  | 'UNIDENTIFIED_RECEIPTS'
  | 'CUSTOMER_REFUNDS_OWED'

export interface JournalLine {
  account: Account
  side: 'DEBIT' | 'CREDIT'
  amount: Money
}

export interface Correction {
  id: number
  problemType: ProblemType
  source: string
  reference: string
  amount: Money
  reason: string
  status: 'PROPOSED' | 'APPROVED' | 'REJECTED' | 'REVERSED'
  proposedBy: string
  proposedAt: string
  decidedBy: string | null
  decidedAt: string | null
  decisionNote: string | null
  reversesId: number | null
  lines: JournalLine[]
}

export interface LedgerView {
  balances: { account: Account; debits: Money; credits: Money }[]
  journals: { journalId: number; correctionId: number; postedAt: string; lines: JournalLine[] }[]
}

export interface ImportResult {
  source: string
  fileName: string
  status: 'COMPLETED' | 'FAILED'
  alreadyImported: boolean
  totalRows: number
  rowsWithErrors: number
  errors: { row: number; error: string }[]
}

export interface Me {
  /** Null if nobody is signed in. */
  username: string | null
  uploadsAllowed: boolean
  /** The people a visitor of the online demo can sign in as. Empty everywhere else. */
  demoPeople: { username: string; password: string }[]
}

export class ApiError extends Error {
  readonly status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : 'Something went wrong. Try again.'
}

let onSignedOut = () => {}

/** Called when the server no longer knows us, for example after 30 minutes without use. */
export function whenSignedOut(action: () => void) {
  onSignedOut = action
}

/** The server puts this token in a cookie. Only our own pages can read it and send it back. */
function csrfToken(): string | null {
  const match = /(?:^|;\s*)XSRF-TOKEN=([^;]*)/.exec(document.cookie)
  return match?.[1] ? decodeURIComponent(match[1]) : null
}

async function send(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers)
  const token = csrfToken()
  if (token) {
    headers.set('X-XSRF-TOKEN', token)
  }
  try {
    return await fetch(path, { ...init, headers })
  } catch {
    throw new ApiError(0, 'TallyBridge did not answer. Check that it is running, then try again.')
  }
}

async function errorFrom(response: Response): Promise<ApiError> {
  const body = (await response.json().catch(() => null)) as { detail?: unknown } | null
  const detail = typeof body?.detail === 'string' ? body.detail : `TallyBridge answered with error ${response.status}.`
  return new ApiError(response.status, detail)
}

/** @param alsoFine an error status whose answer the caller wants to read itself */
async function requestJson<T>(path: string, init?: RequestInit, alsoFine?: number): Promise<T> {
  const response = await send(path, init)
  if (response.status === 401) {
    onSignedOut()
    throw new ApiError(401, 'You were signed out. Sign in again.')
  }
  if (!response.ok && response.status !== alsoFine) {
    throw await errorFrom(response)
  }
  return (await response.json()) as T
}

function postJson<T>(path: string, body: object = {}): Promise<T> {
  return requestJson<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export const getMe = () => requestJson<Me>('/api/me')

export async function signIn(username: string, password: string): Promise<Me> {
  await getMe() // Gives us a fresh CSRF token.
  const response = await send('/api/login', { method: 'POST', body: new URLSearchParams({ username, password }) })
  if (response.status === 401) {
    throw new ApiError(401, 'The username or password is wrong.')
  }
  if (response.status === 429) {
    throw new ApiError(429, 'Too many wrong passwords. Wait 15 minutes, then try again.')
  }
  if (!response.ok) {
    throw await errorFrom(response)
  }
  return getMe()
}

export async function signOut(): Promise<void> {
  const response = await send('/api/logout', { method: 'POST' })
  if (!response.ok && response.status !== 401) {
    throw await errorFrom(response)
  }
}

/** A file with bad rows answers 422, and its answer lists those rows. */
export function uploadFile(source: string, file: File): Promise<ImportResult> {
  const body = new FormData()
  body.append('source', source)
  body.append('file', file)
  return requestJson<ImportResult>('/api/imports', { method: 'POST', body }, 422)
}

export const getMatching = () => requestJson<MatchingReport>('/api/matching')
export const getCorrections = () => requestJson<Correction[]>('/api/corrections')
export const getLedger = () => requestJson<LedgerView>('/api/ledger')

export const proposeCorrection = ({ type, source, reference }: Problem, reason: string) =>
  postJson<Correction>('/api/corrections', { type, source, reference, reason })
export const approveCorrection = (id: number) => postJson<Correction>(`/api/corrections/${id}/approve`)
export const rejectCorrection = (id: number, note: string) =>
  postJson<Correction>(`/api/corrections/${id}/reject`, { note })
export const proposeReversal = (id: number, reason: string) =>
  postJson<Correction>(`/api/corrections/${id}/reverse`, { reason })
