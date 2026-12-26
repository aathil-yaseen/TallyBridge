import { type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { signOut } from './api'
import { Logo, Person } from './components/Brand'
import { Bar } from './components/charts'
import { IconButton } from './components/controls'
import { ErrorNote, Toasts } from './components/feedback'
import { Icon, type IconName } from './components/Icon'
import { useAction, useIsWide } from './hooks'
import { href, useRoute } from './router'
import { CorrectionsScreen } from './screens/CorrectionsScreen'
import { NotFoundScreen } from './screens/ErrorScreens'
import { LedgerScreen } from './screens/LedgerScreen'
import { OverviewScreen } from './screens/OverviewScreen'
import { PaymentsScreen } from './screens/PaymentsScreen'
import { UploadScreen } from './screens/UploadScreen'
import { corrections, matching, useResource } from './store'

interface Screen {
  path: string
  name: string
  icon: IconName
  /** The heading above it in the menu. */
  group: 'Check' | 'Correct' | 'Files'
  show: (username: string, uploadsAllowed: boolean) => ReactNode
}

const SCREENS: Screen[] = [
  { path: 'overview', name: 'Overview', icon: 'overview', group: 'Check', show: (username) => <OverviewScreen username={username} /> },
  { path: 'payments', name: 'Payments', icon: 'payments', group: 'Check', show: () => <PaymentsScreen /> },
  { path: 'corrections', name: 'Corrections', icon: 'corrections', group: 'Correct', show: (username) => <CorrectionsScreen username={username} /> },
  { path: 'ledger', name: 'Ledger', icon: 'ledger', group: 'Correct', show: () => <LedgerScreen /> },
  { path: 'upload', name: 'Upload', icon: 'upload', group: 'Files', show: (_, uploadsAllowed) => <UploadScreen uploadsAllowed={uploadsAllowed} /> },
]

/** On a computer the menu is at the side, on a phone it is a bar near the thumb. */
export function Shell({ username, uploadsAllowed, onSignedOut }: { username: string; uploadsAllowed: boolean; onSignedOut: () => void }) {
  const { path } = useRoute()
  const screen = path === '' ? SCREENS[0] : SCREENS.find((each) => each.path === path)
  const isWide = useIsWide('48rem')
  const main = useRef<HTMLElement>(null)
  const { busy, error, run } = useAction()
  const { data } = useResource(corrections)
  const toDecide = data?.filter((each) => each.status === 'PROPOSED' && each.proposedBy !== username).length ?? 0

  useEffect(() => {
    document.title = `${screen?.name ?? 'Page not found'} | TallyBridge`
    window.scrollTo(0, 0) // Another screen starts at its top, not where the last one was left.
  }, [screen])

  const leave = () => void run(async () => {
    await signOut()
    onSignedOut()
  })
  const menu = { current: screen?.path, toDecide, username, busy, leave }

  return (
    <div className="min-h-dvh md:flex">
      <button
        type="button"
        onClick={() => main.current?.focus()}
        className="fixed top-2 left-2 z-50 -translate-y-20 rounded-control bg-surface px-4 py-2 font-semibold text-ink shadow-raised focus:translate-y-0"
      >
        Skip to the content
      </button>
      {isWide ? <Sidebar {...menu} /> : <PhoneBars {...menu} />}
      <main ref={main} tabIndex={-1} className="min-w-0 flex-1 overflow-clip px-4 pt-6 pb-28 outline-none md:p-8">
        <div key={screen?.path} className="mx-auto max-w-6xl animate-page">
          {error && <div className="mb-6"><ErrorNote>{error}</ErrorNote></div>}
          {screen ? screen.show(username, uploadsAllowed) : <NotFoundScreen />}
        </div>
      </main>
      <Toasts />
    </div>
  )
}

interface MenuProps {
  current: string | undefined
  toDecide: number
  username: string
  busy: boolean
  leave: () => void
}

const SHORT_MENU = 'tallybridge.short-menu'

const QUIET_BUTTON = 'text-white/75 hover:bg-white/10 hover:text-white focus-visible:outline-white'

function Sidebar({ current, toDecide, username, busy, leave }: MenuProps) {
  const [short, setShort] = useState(() => localStorage.getItem(SHORT_MENU) === 'yes')
  const [thumb, setThumb] = useState<number | null>(null)
  const nav = useRef<HTMLElement>(null)

  // The blue plate behind the open screen slides to its new place.
  useLayoutEffect(() => {
    setThumb(nav.current?.querySelector<HTMLElement>('[aria-current]')?.offsetTop ?? null)
  }, [current])

  const toggle = () => {
    localStorage.setItem(SHORT_MENU, short ? 'no' : 'yes')
    setShort(!short)
  }

  return (
    <header
      className={`sticky top-0 z-10 flex h-dvh shrink-0 flex-col overflow-hidden bg-ink text-white transition-[width] duration-300 ease-soft ${short ? 'w-19' : 'w-62'}`}
    >
      <div className="flex h-22 shrink-0 items-center px-5"><Logo onDark short={short} /></div>
      <nav ref={nav} aria-label="Screens" className="relative min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-3 pb-3 scrollbar-none">
        {thumb !== null && (
          <span
            aria-hidden="true"
            className="absolute inset-x-3 top-0 h-11 rounded-control bg-ink-mark transition-transform duration-300 ease-soft"
            style={{ transform: `translateY(${thumb}px)` }}
          />
        )}
        <ul>
          {SCREENS.map(({ path, name, icon, group }, index) => (
            <li key={path}>
              {group !== SCREENS[index - 1]?.group && (
                <span aria-hidden="true" className="flex h-9 items-end px-3 pb-1.5 text-sm text-ink-pale">
                  {short ? <span className="mb-1.5 h-px w-full bg-white/15" /> : group}
                </span>
              )}
              <a
                href={`#/${path}`}
                title={short ? name : undefined}
                aria-current={path === current ? 'page' : undefined}
                className="relative mb-1 flex h-11 items-center gap-3 rounded-control px-4 font-medium whitespace-nowrap text-white/80 transition-colors duration-150 not-aria-[current=page]:hover:bg-white/8 hover:text-white focus-visible:-outline-offset-2 focus-visible:outline-white aria-[current=page]:text-white"
              >
                <span className="relative">
                  <Icon name={icon} />
                  {short && path === 'corrections' && toDecide > 0 && (
                    <span className="absolute -top-1 -right-1 size-2.5 rounded-full bg-broken-mark ring-2 ring-ink" />
                  )}
                </span>
                <span className={short ? 'sr-only' : 'flex flex-1 items-center justify-between'}>
                  {name}
                  {path === 'corrections' && <ToDecide count={toDecide} />}
                </span>
              </a>
            </li>
          ))}
        </ul>
      </nav>
      {!short && <MatchedCard />}
      <div className={`relative flex gap-1 border-t border-white/12 p-3 ${short ? 'flex-col items-center' : 'items-center'}`}>
        <Person name={username} />
        {!short && (
          <span className="min-w-0 flex-1 px-2 leading-tight">
            <span className="block truncate font-semibold">{username}</span>
            <span className="text-sm text-white/70">Signed in</span>
          </span>
        )}
        <IconButton icon="signOut" label="Sign out" disabled={busy} onClick={leave} className={QUIET_BUTTON} />
        <IconButton icon="sidebar" label={short ? 'Show the menu names' : 'Hide the menu names'} onClick={toggle} className={QUIET_BUTTON} />
      </div>
    </header>
  )
}

/** How much is done, seen from every screen. If loading fails, the open screen says why. */
function MatchedCard() {
  const { data } = useResource(matching)
  if (!data || data.summary.orders === 0) {
    return null
  }
  const { matched, orders } = data.summary
  return (
    <a
      href={href('payments', { status: 'matched' })}
      className="mx-3 mb-3 block rounded-control px-4 py-3 whitespace-nowrap transition-colors hover:bg-white/8 focus-visible:-outline-offset-2 focus-visible:outline-white"
    >
      <span className="mb-2 flex items-baseline justify-between text-sm">
        <span className="text-white/80">Orders matched</span>
        <span className="font-semibold tabular-nums">{matched} of {orders}</span>
      </span>
      <Bar length={matched / orders} onDark />
    </a>
  )
}

function PhoneBars({ current, toDecide, username, busy, leave }: MenuProps) {
  return (
    <>
      <header className="sticky top-0 z-20 flex min-h-14 items-center justify-between bg-ink pt-[env(safe-area-inset-top)] pr-1.5 pl-4 text-white">
        <Logo onDark />
        <div className="flex items-center gap-1">
          <Person name={username} />
          <span className="px-1">{username}</span>
          <IconButton icon="signOut" label="Sign out" disabled={busy} onClick={leave} className={QUIET_BUTTON} />
        </div>
      </header>
      <nav aria-label="Screens" className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]">
        <ul className="flex">
          {SCREENS.map(({ path, name, icon }) => (
            <li key={path} className="min-w-0 flex-1">
              <a
                href={`#/${path}`}
                aria-current={path === current ? 'page' : undefined}
                className="group/item relative flex h-16 flex-col items-center justify-center gap-1 text-xs font-medium text-muted transition-colors max-[22rem]:text-[0.6875rem] aria-[current=page]:font-bold aria-[current=page]:text-ink"
              >
                <Icon name={icon} className="size-6 group-aria-[current=page]/item:text-ink-mark" />
                {name}
                {path === 'corrections' && toDecide > 0 && <span className="absolute top-1 left-1/2 ml-2"><ToDecide count={toDecide} /></span>}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </>
  )
}

function ToDecide({ count }: { count: number }) {
  if (count === 0) {
    return null
  }
  return (
    <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-broken-mark px-1.5 text-xs font-bold text-white tabular-nums">
      {count}<span className="sr-only"> to decide</span>
    </span>
  )
}
