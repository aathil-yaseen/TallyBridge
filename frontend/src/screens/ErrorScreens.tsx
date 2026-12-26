import { Component, type ReactNode } from 'react'
import { Logo } from '../components/Brand'
import { Button, ButtonLink } from '../components/controls'
import { EmptyState, ErrorNote, Panel } from '../components/feedback'

export function NotFoundScreen() {
  return (
    <Panel>
      <EmptyState title="This page does not exist" action={<ButtonLink href="#/overview">Go to the overview</ButtonLink>}>
        The address may be old or have a typing mistake.
      </EmptyState>
    </Panel>
  )
}

export function StartFailedScreen({ error, retry }: { error: string; retry: () => void }) {
  return (
    <main className="mx-auto max-w-xl space-y-4 px-4 py-16">
      <Logo />
      <h1 className="mt-10 text-2xl font-bold text-ink">TallyBridge could not start</h1>
      <ErrorNote>{error}</ErrorNote>
      <Button onClick={retry}>Try again</Button>
    </main>
  )
}

/** Shown instead of a white page if our own code fails. React still writes the error in the console. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  override render() {
    if (!this.state.failed) {
      return this.props.children
    }
    return (
      <main className="mx-auto max-w-xl space-y-4 px-4 py-16">
        <Logo />
        <h1 className="mt-10 text-2xl font-bold text-ink">This page stopped working</h1>
        <p className="text-muted">Nothing you saved is lost. Load the page again to continue.</p>
        <Button onClick={() => window.location.reload()}>Load again</Button>
      </main>
    )
  }
}
