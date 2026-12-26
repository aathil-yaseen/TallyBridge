import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { ErrorBoundary } from './screens/ErrorScreens'
import './index.css'

const root = document.getElementById('root')
if (!root) {
  throw new Error('index.html has no element with the id root')
}
createRoot(root).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
