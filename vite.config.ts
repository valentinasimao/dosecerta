/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { TanStackRouterVite } from '@tanstack/router-plugin/vite'
import tailwindcss from '@tailwindcss/vite'
import tsconfigPaths from 'vite-tsconfig-paths'

// Relative asset paths + hash routing (see src/main.tsx) let the same build run
// from any folder: GitHub Pages (/dosecerta/), Cloudflare Pages or Netlify (/).
// No server-side code runs in the browser build: price feeds are prepared by
// pipeline/ofertas (GitHub Actions, with secrets) and published as static files.

/** Lists every built JS/CSS file in precache.json so the service worker can cache all screens on install. */
function precacheList(): Plugin {
  return {
    name: 'dosecerta-precache',
    apply: 'build',
    generateBundle(_, bundle) {
      const files = Object.keys(bundle).filter((f) => /\.(js|css)$/.test(f))
      this.emitFile({ type: 'asset', fileName: 'precache.json', source: JSON.stringify(files) })
    },
  }
}

export default defineConfig({
  base: './',
  test: {
    environment: 'node',
  },
  plugins: [
    TanStackRouterVite({ target: 'react', autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    tsconfigPaths(),
    precacheList(),
  ],
})
