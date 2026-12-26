import { useEffect, useState } from 'react'
import { getMe, type Me, messageOf, whenSignedOut } from './api'
import { clearToasts } from './components/feedback'
import { StartFailedScreen } from './screens/ErrorScreens'
import { LoginScreen } from './screens/LoginScreen'
import { Shell } from './Shell'
import { clearAll } from './store'

type Session = { state: 'checking' } | { state: 'failed'; error: string } | { state: 'known'; me: Me }

export function App() {
  const [session, setSession] = useState<Session>({ state: 'checking' })
  const [notice, setNotice] = useState<string | null>(null)

  const check = async () => {
    try {
      setSession({ state: 'known', me: await getMe() })
    } catch (error) {
      setSession({ state: 'failed', error: messageOf(error) })
    }
  }

  const endSession = (message: string) => {
    clearAll()
    clearToasts()
    setNotice(message)
    setSession((old) => (old.state === 'known' ? { state: 'known', me: { ...old.me, username: null } } : old))
  }

  useEffect(() => {
    whenSignedOut(() => endSession('You were signed out. Sign in again.'))
    void check()
  }, [])

  if (session.state === 'checking') {
    return <p role="status" className="sr-only">Loading</p>
  }
  if (session.state === 'failed') {
    return <StartFailedScreen error={session.error} retry={() => void check()} />
  }
  const { me } = session
  if (me.username === null) {
    return (
      <LoginScreen
        notice={notice}
        demoPeople={me.demoPeople}
        onSignedIn={(next) => {
          setNotice(null)
          setSession({ state: 'known', me: next })
        }}
      />
    )
  }
  return <Shell username={me.username} uploadsAllowed={me.uploadsAllowed} onSignedOut={() => endSession('You are signed out.')} />
}
