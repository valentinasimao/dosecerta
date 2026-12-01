import React from 'react'
import ReactDOM from 'react-dom/client'
import { RouterProvider, createHashHistory, createRouter } from '@tanstack/react-router'
import { routeTree } from './routeTree.gen'
import './styles.css'
import './app.css'
import { initPersistence } from './lib/store'

// Hash URLs (…/#/buscar) work on any static host — GitHub Pages, Cloudflare Pages,
// Netlify — and inside the installed app, with no server rewrite rules.
const router = createRouter({ routeTree, history: createHashHistory(), scrollRestoration: true })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <RouterProvider router={router} />
  </React.StrictMode>,
)

initPersistence()

// Offline support + installability. Only in production builds.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      /* not available here (e.g. inside a preview frame) — the app still works */
    })
  })
}
