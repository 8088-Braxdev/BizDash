import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './v2.css'
import App from './App.jsx'
import ErrorBoundary from './components/ErrorBoundary.jsx'
import { LanguageProvider } from './i18n.jsx'
import { registerServiceWorker } from './push.js'

// Register the Web Push service worker once, after the page is idle.
if (typeof window !== 'undefined') {
  window.addEventListener('load', () => {
    registerServiceWorker()
  })
}

// Vercel Web Analytics (the admin panel reads the landing visit counts).
// Added at runtime because Vite processes app/index.html at build time.
if (import.meta.env.PROD && typeof document !== 'undefined') {
  const script = document.createElement('script')
  script.defer = true
  script.src = '/_vercel/insights/script.js'
  document.head.appendChild(script)
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <LanguageProvider>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </LanguageProvider>
  </StrictMode>,
)
