/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { TanStackRouterVite } from '@tanstack/router-plugin/vite'
import tailwindcss from '@tailwindcss/vite'
import tsconfigPaths from 'vite-tsconfig-paths'

// Relative asset paths + hash routing (see src/main.tsx) let the same build run
// from any folder: GitHub Pages (/dosecerta/), Cloudflare Pages or Netlify (/).
// Netlify sets NETLIFY=true during its build; the signup form and price search
// need Netlify (Forms + Functions), so they are only switched on there.
const onNetlify = process.env.NETLIFY === 'true'

export default defineConfig({
  base: './',
  define: {
    __HAS_BACKEND__: JSON.stringify(onNetlify),
  },
  test: {
    environment: 'node',
  },
  plugins: [
    TanStackRouterVite({ target: 'react', autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    tsconfigPaths(),
  ],
})
