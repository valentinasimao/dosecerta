import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { TanStackRouterVite } from '@tanstack/router-plugin/vite'
import tailwindcss from '@tailwindcss/vite'
import tsconfigPaths from 'vite-tsconfig-paths'

// GitHub Pages serves the site from /dosecerta/; Netlify serves it from /.
// Netlify sets NETLIFY=true during its build; the signup form and price search
// need Netlify (Forms + Functions), so they are only switched on there.
const onNetlify = process.env.NETLIFY === 'true'

export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  define: {
    __HAS_BACKEND__: JSON.stringify(onNetlify),
  },
  plugins: [
    TanStackRouterVite({ target: 'react', autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    tsconfigPaths(),
  ],
})
