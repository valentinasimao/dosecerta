import React from 'react'
import ReactDOM from 'react-dom/client'
import { RouterProvider, createHashHistory, createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
// Fonts are bundled with the app (no request to Google Fonts: privacy and offline). Latin subsets only.
import '@fontsource-variable/fraunces/wght.css'
import '@fontsource-variable/fraunces/wght-italic.css'
import '@fontsource/dm-sans/latin-300.css'
import '@fontsource/dm-sans/latin-400.css'
import '@fontsource/dm-sans/latin-500.css'
import '@fontsource/dm-sans/latin-700.css'
import './styles.css'
import './app.css'
import { initPersistence } from './lib/store'
import { startNativeReminders } from './lib/native/notifications'
import { prepareVault } from './lib/native/vaultApp'
import { cleanupExports } from './lib/files'

// Hash URLs (…/#/buscar) work on any static host — GitHub Pages, Cloudflare Pages,
// Netlify — and inside the installed app, with no server rewrite rules.
const router = createRouter({ routeTree, history: createHashHistory(), scrollRestoration: true })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

const root = ReactDOM.createRoot(document.getElementById('root')!)

// Nothing can be changed until the two local copies (IndexedDB + localStorage) are reconciled,
// so a change can never be applied to an out-of-date copy. This normally takes a few milliseconds.
root.render(
  <div className="boot" role="status" aria-live="polite">
    <div className="boot-mark">DoseCerta</div>
    <div className="boot-text">Carregando seus dados…</div>
  </div>,
)

// Native app: open encrypted storage first if it was turned on (no-op otherwise / in the browser).
// Storage reconciliation always runs, even if that step fails.
prepareVault()
  .catch(() => undefined)
  .then(() => initPersistence())
  .finally(() => {
    // Native app only (no-op in the browser): keep the phone's scheduled reminders in sync.
    void cleanupExports()
    void startNativeReminders((medId) => router.navigate({ to: '/remedio/$id', params: { id: medId } }))
    root.render(
      <React.StrictMode>
        <RouterProvider router={router} />
      </React.StrictMode>,
    )
  })

// Offline support + installability. Only in production web builds: inside the native app the
// files are already on the phone, and service workers aren't supported in iOS app web views.
const native = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()
if (import.meta.env.PROD && !native && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* not available here (e.g. inside a preview frame) — the app still works */
    })
  })
}
