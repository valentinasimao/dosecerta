# DoseCerta

**Nunca fique sem seus remédios.** DoseCerta calcula quando seus remédios vão acabar, avisa antes e
encontra a melhor opção de compra com entrega.

This repository holds the landing page and the price-comparison page (`/buscar`).

## Tech

- React 19 + Vite 7, routing with TanStack Router (file-based routes in `src/routes/`)
- Early-access signup via Netlify Forms (`public/early-access.html` registers the form)
- Price search via a Netlify Function (`netlify/functions/prices.ts`) that queries Google Shopping through ScaleSERP

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # production build in dist/
```

## Deployment

| Where | What works | How |
|---|---|---|
| **GitHub Pages** (current): `valentinasimao.github.io/dosecerta` | Landing page. Signup and price search are shown as not yet available. | Every push to `main` builds and deploys automatically (`.github/workflows/deploy-pages.yml`). |
| **Netlify** (next step) | Everything: landing page, signup emails (Netlify Forms), price search (Netlify Function). | Import the repo in Netlify; `netlify.toml` already has the settings. Add the environment variable `SCALESERP_API_KEY`. |

The build knows where it runs: on Netlify (`NETLIFY=true`) the signup form and the price search are switched on;
on GitHub Pages they are hidden or show a friendly message instead of failing.

## Structure

```
index.html                   page <head> (title, description, fonts) and app entry
src/main.tsx                 router setup
src/routes/index.tsx         landing page
src/routes/buscar.tsx        price comparison page
src/styles.css               styles
netlify/functions/prices.ts  price search API (Netlify only)
public/early-access.html     Netlify Forms registration
```
