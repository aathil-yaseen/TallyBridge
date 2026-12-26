import { type ReactNode, useState } from 'react'
import {
  approveCorrection,
  type Correction,
  type Problem,
  type ProblemType,
  proposeCorrection,
  proposeReversal,
  rejectCorrection,
} from '../api'
import { JournalTable } from '../components/book'
import { Person } from '../components/Brand'
import { TrailSign } from '../components/Trail'
import { Button, Choices, FIELD } from '../components/controls'
import { ConfirmDialog, Dialog } from '../components/Dialog'
import { Badge, EmptyState, Loaded, PageTitle, Panel, showToast, type Tone } from '../components/feedback'
import { Icon } from '../components/Icon'
import { companyName, CORRECTION_STATUS_NAMES, formatMoment, PROBLEM_MEANINGS, PROBLEM_NAMES, readable } from '../labels'
import { formatMoney } from '../money'
import { canBeCancelled, changesAmounts, COMPANY_TO_BANK, keyOf, openCorrectionFor, SHOP_TO_COMPANY } from '../reconcile'
import { href, setParams, useRoute } from '../router'
import { corrections, ledger, matching, useDecidedReport } from '../store'

const STATUS_TONES: Record<Correction['status'], Tone> = {
  PROPOSED: 'waiting',
  APPROVED: 'settled',
  REJECTED: 'broken',
  REVERSED: 'plain',
}

/** An approved correction also changes the ledger. */
async function refreshAll() {
  ledger.expire()
  await Promise.all([corrections.refresh(), matching.refresh()])
}

/** What the user is about to do, shown in one dialog above everything else. */
type Step =
  | { kind: 'propose'; problem: Problem }
  | { kind: 'approve' | 'reject' | 'cancel'; correction: Correction }

export function CorrectionsScreen({ username }: { username: string }) {
  return (
    <>
      <PageTitle title="Corrections">
        One person proposes and another person decides. Only approved corrections reach the ledger.
      </PageTitle>
      <Loaded {...useDecidedReport()}>
        {(data) => <Desk username={username} problems={data.report.problems} corrections={data.corrections} />}
      </Loaded>
    </>
  )
}

const ROUTES: Record<string, { name: string; types: ProblemType[] }> = {
  shop: { name: 'Between shop and payment company', types: SHOP_TO_COMPANY },
  bank: { name: 'Between payment company and bank', types: COMPANY_TO_BANK },
}

function Desk({ username, problems, corrections: list }: { username: string; problems: Problem[]; corrections: Correction[] }) {
  const { params } = useRoute()
  const [step, setStep] = useState<Step | null>(null)

  const waiting = list.filter((correction) => correction.status === 'PROPOSED')
  const decided = list
    .filter((correction) => correction.status !== 'PROPOSED')
    .sort((a, b) => Date.parse(b.decidedAt ?? '') - Date.parse(a.decidedAt ?? '') || b.id - a.id)
  const toCorrect = problems.filter((problem) => changesAmounts(problem) && !openCorrectionFor(problem, list))
  const info = problems.filter((problem) => !changesAmounts(problem))

  const stages = [
    { stage: null, name: 'To correct', count: toCorrect.length },
    { stage: 'waiting', name: 'Waiting for approval', count: waiting.length },
    { stage: 'decided', name: 'Decided', count: decided.length },
    { stage: 'info', name: 'No amount changes', count: info.length },
    { stage: 'all', name: 'All problems', count: problems.length },
  ]
  const stage = stages.find((each) => each.stage === params.get('stage'))?.stage ?? null
  const problemsHere = stage === 'info' ? info : stage === 'all' ? problems : toCorrect
  const isAboutCorrections = stage === 'waiting' || stage === 'decided'

  const openedProblem = problems.find((problem) => keyOf(problem) === params.get('problem'))
  const openedCorrection = list.find((correction) => String(correction.id) === params.get('correction'))

  return (
    <>
      <div className="mb-4">
        <Choices
          label="Steps of a correction"
          choices={stages.map((each) => ({ ...each, href: href('corrections', { stage: each.stage }), current: each.stage === stage }))}
        />
      </div>

      {isAboutCorrections
        ? <CorrectionList username={username} corrections={stage === 'waiting' ? waiting : decided} stage={stage} onStep={setStep} />
        : <ProblemList problems={problemsHere} corrections={list} onStep={setStep} />}

      {openedProblem && (
        <Dialog key={keyOf(openedProblem)} title={PROBLEM_NAMES[openedProblem.type]} onClosed={() => setParams({ problem: null })}>
          {() => <ProblemDetails problem={openedProblem} correction={openCorrectionFor(openedProblem, list)} onStep={setStep} />}
        </Dialog>
      )}
      {openedCorrection && (
        <Dialog key={openedCorrection.id} title={`Correction ${openedCorrection.id}`} onClosed={() => setParams({ correction: null })}>
          {() => <CorrectionDetails username={username} correction={openedCorrection} corrections={list} onStep={setStep} />}
        </Dialog>
      )}
      {step && <StepDialog step={step} onClosed={() => setStep(null)} />}
    </>
  )
}

/** Closes the details too, because the message would be hidden behind them. */
async function finish(message: string) {
  await refreshAll()
  setParams({ problem: null, correction: null })
  showToast(message)
}

function StepDialog({ step, onClosed }: { step: Step; onClosed: () => void }) {
  if (step.kind === 'propose') {
    const { problem } = step
    return (
      <ConfirmDialog
        title="Propose a correction"
        description={<>{PROBLEM_NAMES[problem.type]}, {companyName(problem.source)} {problem.reference}: <strong className="text-text">{formatMoney(problem.amount)}</strong>. Another person must approve it.</>}
        reasonLabel="Why is this correction needed?"
        confirm="Propose correction"
        onConfirm={async (reason) => {
          const { id } = await proposeCorrection(problem, reason)
          await finish(`Correction ${id} is proposed. Another person must approve it.`)
        }}
        onClosed={onClosed}
      />
    )
  }
  const { id, amount } = step.correction
  if (step.kind === 'approve') {
    return (
      <ConfirmDialog
        title={`Approve correction ${id}?`}
        description={<><strong className="text-text">{formatMoney(amount)}</strong> will be written in the ledger. A journal can never be deleted, only cancelled with an opposite one.</>}
        confirm="Approve"
        onConfirm={async () => {
          await approveCorrection(id)
          await finish(`Correction ${id} is approved and written in the ledger.`)
        }}
        onClosed={onClosed}
      />
    )
  }
  if (step.kind === 'reject') {
    return (
      <ConfirmDialog
        title={`Reject correction ${id}?`}
        description="Nothing is written in the ledger. The problem can be corrected again."
        reasonLabel="Why do you reject it?"
        confirm="Reject"
        onConfirm={async (note) => {
          await rejectCorrection(id, note)
          await finish(`Correction ${id} is rejected.`)
        }}
        onClosed={onClosed}
      />
    )
  }
  return (
    <ConfirmDialog
      title={`Cancel correction ${id}?`}
      description="This proposes an opposite journal. Another person must approve it."
      reasonLabel="Why should this correction be cancelled?"
      confirm="Propose to cancel"
      onConfirm={async (reason) => {
        const reversal = await proposeReversal(id, reason)
        await finish(`Correction ${reversal.id} is proposed. It cancels correction ${id}.`)
      }}
      onClosed={onClosed}
    />
  )
}

function ProblemList({ problems, corrections: list, onStep }: {
  problems: Problem[]
  corrections: Correction[]
  onStep: (step: Step) => void
}) {
  const { params } = useRoute()
  const kind = params.get('kind') ?? ''
  const route = ROUTES[params.get('route') ?? '']
  const search = params.get('search') ?? ''
  const words = search.trim().toLowerCase()
  const kinds = [...new Set(problems.map((problem) => problem.type))]
  const found = problems.filter((problem) =>
    (kind === '' || problem.type === kind)
    && (!route || route.types.includes(problem.type))
    && `${problem.source} ${problem.reference} ${problem.explanation}`.toLowerCase().includes(words))
  const isFiltered = kind !== '' || route !== undefined || words !== ''

  return (
    <>
      {(problems.length > 0 || isFiltered) && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <label className="relative block w-full md:w-72">
            <span className="sr-only">Search problems</span>
            <Icon name="search" className="absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted" />
            <input type="search" placeholder="Reference or company" value={search} onChange={(event) => setParams({ search: event.target.value })} className={`${FIELD} pl-10`} />
          </label>
          <label className="block w-full md:w-64">
            <span className="sr-only">Kind of problem</span>
            <select value={kind} onChange={(event) => setParams({ kind: event.target.value })} className={FIELD}>
              <option value="">Every kind of problem</option>
              {kinds.map((type) => <option key={type} value={type}>{PROBLEM_NAMES[type]}</option>)}
            </select>
          </label>
          {route && <span className="px-1 font-semibold text-ink">{route.name}</span>}
          {isFiltered && <Button look="quiet" onClick={() => setParams({ search: null, kind: null, route: null })}>Clear filters</Button>}
        </div>
      )}
      <Panel className="overflow-hidden">
        {found.length === 0
          ? isFiltered
            ? <EmptyState title="No problems fit">Change the search or the filters to see more.</EmptyState>
            : <EmptyState title="Nothing to do here">The uploaded files have no such problems, or they already have a correction.</EmptyState>
          : (
            <ul>
              {found.map((problem) => {
                const correction = openCorrectionFor(problem, list)
                return (
                  <Row
                    key={keyOf(problem)}
                    href={href('corrections', { ...Object.fromEntries(params), problem: keyOf(problem) })}
                    title={PROBLEM_NAMES[problem.type]}
                    sign={<ProblemSign type={problem.type} />}
                    amount={problem.amount}
                    action={correction
                      ? <CorrectionBadge correction={correction} />
                      : changesAmounts(problem) && <Button look="plain" onClick={() => onStep({ kind: 'propose', problem })}>Propose correction</Button>}
                  >
                    {companyName(problem.source)} {problem.reference}. {readable(problem.explanation)}.
                  </Row>
                )
              })}
            </ul>
          )}
      </Panel>
    </>
  )
}

function ProblemSign({ type }: { type: ProblemType }) {
  if (COMPANY_TO_BANK.includes(type)) {
    return <TrailSign company="ok" bank="broken" />
  }
  return SHOP_TO_COMPANY.includes(type) ? <TrailSign company="broken" bank="quiet" /> : null
}

const CorrectionBadge = ({ correction: { status } }: { correction: Correction }) => (
  <Badge tone={STATUS_TONES[status]}>{CORRECTION_STATUS_NAMES[status]}</Badge>
)

/** One line of a list. The title opens the details, and its press area covers the whole line except the button. */
function Row({ href: to, title, sign, amount, action, children }: {
  href: string
  title: string
  sign?: ReactNode
  amount: string
  action: ReactNode
  children: ReactNode
}) {
  return (
    <li className="relative flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-b border-line px-4 py-3.5 transition-colors last:border-b-0 hover:bg-ink-wash/50 md:grid md:grid-cols-[1fr_auto_12.5rem] md:px-5">
      <div className="w-full min-w-0">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <h2 className="font-semibold text-ink"><a href={to} className="after:absolute after:inset-0">{title}</a></h2>
          {sign}
        </div>
        <div className="mt-0.5 break-words text-muted">{children}</div>
      </div>
      <p className="font-semibold whitespace-nowrap tabular-nums">{formatMoney(amount)}</p>
      <div className="relative justify-self-end">{action}</div>
    </li>
  )
}

/** Two people must sign: the one who proposes and another one who decides. */
function Signatures({ correction: { proposedBy, decidedBy } }: { correction: Correction }) {
  return (
    <span className="flex gap-1">
      <Person small name={proposedBy} />
      <Person small name={decidedBy} />
    </span>
  )
}

const titleOf = ({ id, problemType, reversesId }: Correction) =>
  (reversesId === null ? `Correction ${id}: ${PROBLEM_NAMES[problemType]}` : `Correction ${id}: cancel correction ${reversesId}`)

function CorrectionList({ username, corrections: list, stage, onStep }: {
  username: string
  corrections: Correction[]
  stage: 'waiting' | 'decided'
  onStep: (step: Step) => void
}) {
  return (
    <Panel className="overflow-hidden">
      {list.length === 0
        ? stage === 'waiting'
          ? <EmptyState title="Nothing is waiting">A proposed correction waits here until another person decides.</EmptyState>
          : <EmptyState title="Nothing is decided yet">Approved and rejected corrections are listed here.</EmptyState>
        : (
          <ul>
            {list.map((correction) => (
              <Row
                key={correction.id}
                href={href('corrections', { stage, correction: String(correction.id) })}
                title={titleOf(correction)}
                sign={<Signatures correction={correction} />}
                amount={correction.amount}
                action={stage === 'decided'
                  ? <CorrectionBadge correction={correction} />
                  : correction.proposedBy === username
                    ? <span className="text-muted">Another person decides</span>
                    : <Button onClick={() => onStep({ kind: 'approve', correction })}>Approve</Button>}
              >
                {companyName(correction.source)} {correction.reference}. {correction.proposedBy}: “{correction.reason}”
              </Row>
            ))}
          </ul>
        )}
    </Panel>
  )
}

function Amount({ amount, children }: { amount: string; children?: ReactNode }) {
  return (
    <div>
      <p className="mb-2 font-display text-3xl font-bold text-ink tabular-nums">{formatMoney(amount)}</p>
      {children}
    </div>
  )
}

function Facts({ facts }: { facts: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2">
      {facts.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="text-muted">{name}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

function ProblemDetails({ problem, correction, onStep }: {
  problem: Problem
  correction: Correction | undefined
  onStep: (step: Step) => void
}) {
  return (
    <div className="space-y-6">
      <Amount amount={problem.amount}>{correction && <CorrectionBadge correction={correction} />}</Amount>
      <p>{PROBLEM_MEANINGS[problem.type]}</p>
      <Facts facts={[
        ['Found in', companyName(problem.source)],
        ['Reference', problem.reference],
        ['Details', `${readable(problem.explanation)}.`],
      ]} />
      {!correction && changesAmounts(problem) && (
        <Button className="w-full" onClick={() => onStep({ kind: 'propose', problem })}>Propose correction</Button>
      )}
      {correction && <p className="text-muted">Correction {correction.id}, proposed by {correction.proposedBy}.</p>}
    </div>
  )
}

function CorrectionDetails({ username, correction, corrections: list, onStep }: {
  username: string
  correction: Correction
  corrections: Correction[]
  onStep: (step: Step) => void
}) {
  const { source, reference, reason, status, proposedBy, proposedAt, decidedBy, decidedAt, decisionNote, lines } = correction
  const isInLedger = status === 'APPROVED' || status === 'REVERSED'
  return (
    <div className="space-y-6">
      <Amount amount={correction.amount}><CorrectionBadge correction={correction} /></Amount>
      <Facts facts={[
        ['Problem', PROBLEM_NAMES[correction.problemType]],
        ['Reference', `${companyName(source)} ${reference}`],
        ...(correction.reversesId === null ? [] : [['Cancels', `Correction ${correction.reversesId}`] satisfies [string, ReactNode]]),
      ]} />

      <ol className="space-y-5">
        <li className="relative pl-11">
          <Person name={proposedBy} className="absolute top-0 left-0" />
          <p><strong>{proposedBy}</strong> proposed it</p>
          <p className="text-muted">{formatMoment(proposedAt)}</p>
          <p className="mt-1 break-words">“{reason}”</p>
        </li>
        <li className="relative pl-11">
          <Person name={decidedBy} className="absolute top-0 left-0" />
          {decidedBy && decidedAt
            ? (
              <>
                <p><strong>{decidedBy}</strong> {status === 'REJECTED' ? 'rejected' : 'approved'} it</p>
                <p className="text-muted">{formatMoment(decidedAt)}</p>
                {decisionNote && <p className="mt-1 break-words">“{decisionNote}”</p>}
              </>
            )
            : <p className="pt-1 text-muted">Another person must decide.</p>}
        </li>
      </ol>

      {status !== 'REJECTED' && (
        <section>
          <h3 className="mb-1 font-bold text-ink">{isInLedger ? 'Written in the ledger' : 'If approved, this is written in the ledger'}</h3>
          <JournalTable lines={lines} caption={`Journal for correction ${correction.id}`} />
        </section>
      )}

      {status === 'PROPOSED' && (proposedBy === username
        ? <p className="rounded-control bg-waiting-wash px-3 py-2.5 text-waiting">You proposed this, so another person must decide.</p>
        : (
          <div className="flex gap-3">
            <Button className="flex-1" onClick={() => onStep({ kind: 'approve', correction })}>Approve</Button>
            <Button look="plain" className="flex-1" onClick={() => onStep({ kind: 'reject', correction })}>Reject</Button>
          </div>
        ))}
      {canBeCancelled(correction, list) && (
        <Button look="plain" className="w-full" onClick={() => onStep({ kind: 'cancel', correction })}>Propose to cancel</Button>
      )}
    </div>
  )
}
