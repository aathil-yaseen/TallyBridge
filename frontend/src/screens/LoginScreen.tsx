import { useEffect, useState } from 'react'
import { type Me, signIn } from '../api'
import { Logo } from '../components/Brand'
import { Button, Field, FIELD, IconButton } from '../components/controls'
import { ErrorNote } from '../components/feedback'
import { useAction } from '../hooks'

export function LoginScreen({ notice, demoPeople, onSignedIn }: {
  notice: string | null
  demoPeople: Me['demoPeople']
  onSignedIn: (me: Me) => void
}) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [isShown, setIsShown] = useState(false)
  const { busy, error, run } = useAction()

  useEffect(() => {
    document.title = 'Sign in | TallyBridge'
  }, [])

  const enter = (name: string, secret: string) => void run(async () => onSignedIn(await signIn(name, secret)))

  return (
    <div className="flex min-h-dvh flex-col bg-canvas lg:grid lg:grid-cols-[minmax(0,54fr)_minmax(0,46fr)] lg:grid-rows-[auto_1fr] lg:bg-[linear-gradient(90deg,var(--color-ink)_54%,var(--color-surface)_54%)]">
      <section className="bg-ink px-5 pt-6 pb-14 text-white sm:px-10 sm:pt-8 sm:pb-16 lg:bg-transparent lg:px-14 lg:pt-12 lg:pb-9 2xl:pl-32 lg:[@media(height>=56rem)]:pt-24">
        <Logo onDark />
        <h1 className="mt-8 max-w-[17ch] text-3xl leading-[1.15] font-bold tracking-[-0.02em] sm:max-w-none lg:mt-12 lg:max-w-[18ch] lg:text-4xl">
          Find the money that never reached your bank
        </h1>
        <p className="mt-3 max-w-[52ch] text-white/80">
          TallyBridge compares your shop’s orders with the payment companies’ reports and the bank statement, and tells you why an amount is missing.
        </p>
      </section>

      <main className="-mt-6 flex justify-center rounded-t-2xl bg-surface px-5 pt-8 pb-10 sm:px-10 lg:row-span-2 lg:mt-0 lg:items-center lg:rounded-none lg:py-12">
        <form
          className="w-full max-w-sm space-y-5"
          onSubmit={(event) => {
            event.preventDefault()
            enter(username, password)
          }}
        >
          <h2 className="text-2xl font-bold text-ink">Sign in</h2>
          {notice && !error && <p role="status" className="rounded-control bg-ink-wash px-3 py-2.5 text-ink">{notice}</p>}
          <Field label="Username">
            <input
              required
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              className={FIELD}
            />
          </Field>
          <div className="relative">
            <Field label="Password">
              <input
                required
                type={isShown ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className={`${FIELD} pr-12`}
              />
            </Field>
            <IconButton
              icon="eye"
              label="Show what I type"
              aria-pressed={isShown}
              onClick={() => setIsShown(!isShown)}
              className="absolute right-0 bottom-0 text-muted hover:text-ink aria-pressed:text-ink-mark"
            />
          </div>
          {error && <ErrorNote>{error}</ErrorNote>}
          <Button type="submit" busy={busy} className="w-full">Sign in</Button>
          {demoPeople.length > 0 && (
            <section className="border-t border-line pt-5">
              <h3 className="font-bold text-ink">Try the online demo</h3>
              <p className="mt-1 mb-4 text-muted">
                All data is made up and starts again now and then. One person proposes a correction, the other one approves it.
              </p>
              <div className="grid grid-cols-2 gap-3">
                {demoPeople.map((person) => (
                  <Button key={person.username} look="plain" disabled={busy} onClick={() => enter(person.username, person.password)}>
                    Enter as {person.username}
                  </Button>
                ))}
              </div>
            </section>
          )}
        </form>
      </main>

      <aside className="px-5 py-8 sm:px-10 lg:px-14 lg:pt-0 lg:pb-12 2xl:pl-32"><ExampleStatement /></aside>
    </div>
  )
}

const EXAMPLE = [
  { name: 'Sales', agreed: '15,000.00', real: '15,000.00', isRight: true },
  { name: 'Payment fee', agreed: '−450.00', real: '−525.00', isRight: false },
  { name: 'Refund', agreed: '−2,000.00', real: '−2,000.00', isRight: true },
]

/** The example of the README, checked line by line like an accountant does it on paper. */
function ExampleStatement() {
  const amount = 'py-2.5 pl-3 text-right whitespace-nowrap tabular-nums'
  return (
    <div className="mx-auto max-w-xl rounded-panel border border-line bg-surface p-5 sm:p-7 lg:mx-0 lg:border-0 lg:shadow-paper">
      <table className="w-full">
        <caption className="mb-3 text-left font-display text-lg font-bold text-ink">
          Example: where did LKR 75 go?
        </caption>
        <thead className="text-sm text-muted">
          <tr>
            <th scope="col" className="pb-2 text-left font-medium"><span className="sr-only">Line</span></th>
            <th scope="col" className="pb-2 pl-3 text-right font-medium">Agreed</th>
            <th scope="col" className="pb-2 pl-3 text-right font-medium">Real</th>
            <th scope="col" className="w-9"><span className="sr-only">Result</span></th>
          </tr>
        </thead>
        <tbody>
          {EXAMPLE.map(({ name, agreed, real, isRight }, index) => (
            <tr key={name} className="border-t border-line">
              <th scope="row" className="py-2.5 text-left font-normal">{name}</th>
              <td className={amount}>{agreed}</td>
              <td className={`${amount} ${isRight ? '' : 'font-bold text-broken'}`}>{real}</td>
              <td className="pl-3"><Tick isRight={isRight} delay={350 + index * 300} /></td>
            </tr>
          ))}
          <tr className="border-t border-ink font-bold text-ink">
            <th scope="row" className="py-2.5 text-left">In the bank</th>
            <td className={amount}>12,550.00</td>
            <td className={amount}>12,475.00</td>
            <td />
          </tr>
        </tbody>
        <tfoot>
          <tr className="border-t border-line font-bold text-broken">
            <th scope="row" className="pt-3 text-left">Missing</th>
            <td colSpan={2} className="pt-3 pl-3 text-right tabular-nums"><span className="border-b-3 border-double border-current pb-0.5">75.00</span></td>
            <td />
          </tr>
        </tfoot>
      </table>
      <p className="mt-5 text-muted">The payment company took 3.5%, but the agreed fee is 3%. TallyBridge checks every order like this.</p>
    </div>
  )
}

function Tick({ isRight, delay }: { isRight: boolean; delay: number }) {
  return (
    <svg viewBox="0 0 20 20" role="img" aria-label={isRight ? 'Correct' : 'Wrong'} fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={`size-5 ${isRight ? 'stroke-ink-mark' : 'stroke-broken-mark'}`}>
      <path
        d={isRight ? 'M4 11l4 4.5L16.5 4' : 'M5 5l10 10M15 5L5 15'}
        pathLength={1}
        strokeDasharray="1"
        className="animate-draw"
        style={{ animationDelay: `${delay}ms` }}
      />
    </svg>
  )
}
