# DoseCerta

**Nunca fique sem seus remédios.** A medication tracker and price-comparison app for Brazil: dose schedule, stock
forecast, refill alerts, family profiles, and an official medication catalogue built from ANVISA/CMED open data.

Version **0.4.0-dev** (branch `v0.4-dev`). V0.1–V0.3 are tagged `v0.1.0`, `v0.2.0` and `v0.3.0`. See
[CHANGELOG](CHANGELOG.md) and [docs/ROADMAP.md](docs/ROADMAP.md), which has the list of implemented, tested,
untested and blocked items.

**New in V0.4 (reliability and safety first):**

- Exact stock: a unified ledger, exact dose undo, and archiving that keeps history.
- Safe local storage with recovery copies, encrypted backups, and "Seus dados" (restore, recovery, delete
  everything). Privacy: [docs/PRIVACIDADE.md](docs/PRIVACIDADE.md) and [docs/SEGURANCA.md](docs/SEGURANCA.md).
- Unit checks before any purchase calculation; stricter regulatory rules, also applied on the server
  ([docs/REGULACAO.md](docs/REGULACAO.md)).
- Android/iOS project with local reminders and an optional app lock ([docs/NATIVO.md](docs/NATIVO.md)). Build it with
  `npm run android` in Android Studio; not yet tested on a device.
- Onboarding, dose history and missed-dose tracking. Testing guides: [docs/TESTE_USABILIDADE.md](docs/TESTE_USABILIDADE.md)
  and [docs/TESTE_APARELHO.md](docs/TESTE_APARELHO.md).

**Price feeds (optional):** add the `AWIN_FEED_URL` repository secret once Awin approves the account. The deploy
workflow converts the feed server-side, and the key never reaches the site.

## What works

| Screen | What it does |
|---|---|
| **Início** (`#/`) | Today's doses (taken / skip / undo), next dose, stock and run-out date for each medication |
| **Buscar** (`#/buscar`) | Searches the **whole official catalogue** (26,635 presentations) by name, partial name, ingredient (accents optional), manufacturer, dose, form or barcode — no need to register first. Also your own medications with your recorded prices, and links to pharmacy searches |
| **Produto** (`#/catalogo/:id`) | Official presentation: form, pack quantity, ingredient, manufacturer, prescription requirement, registration and status, barcodes, tax lists, other presentations, and the **regulated maximum price (PMC) by ICMS rate — clearly labelled as a ceiling, not a pharmacy price** |
| **Escanear** (`#/escanear`) | Camera barcode reader (native on Android Chrome, ZXing on iPhone) or typed code → finds the presentation in the catalogue → you confirm → the form is pre-filled. **Dose and schedule are never pre-filled.** Unknown codes → search by name or manual entry. Medications can hold several barcodes |
| **Alertas** (`#/alertas`) | Late doses, refills due, upcoming doses, notifications (in the native app: reminders held by the phone, optional app lock), calendar export |
| **Histórico** (`#/historico`) | Dose history (7/30/90 days): taken, skipped, not registered; mark or undo past doses |
| **Seus dados** (`#/dados`) | Encrypted backup, verify and restore, recovery copies, privacy options, delete everything |
| **Privacidade** (`#/privacidade`) | Plain-Portuguese privacy policy |
| Remédio (`#/remedio/:id`) | Stock, run-out and buy-by dates, purchases and prices per unit, link to the catalogue, barcodes |
| Perfis (`#/perfis`) | Family profiles, backup export/import (validated; the replaced data is kept) |

Personal data stays **on the device**. The public catalogue is served as static files and cached for offline use.

## Run locally

```bash
npm install
npm run dev                                  # http://localhost:3000
npm test                                     # app tests (vitest)
npm run typecheck
python3 -m unittest discover -s pipeline -t .   # catalogue pipeline tests (Python 3.10+, no installs)
npm run build                                # production build in dist/ (includes the catalogue)
```

## Catalogue

- Sources, field mapping and data quirks: [docs/FONTES_DE_DADOS.md](docs/FONTES_DE_DADOS.md)
- Pipeline, file format, schema, storage choice: [docs/CATALOGO.md](docs/CATALOGO.md)

Rebuild by hand:

```bash
python3 -m pipeline.catalogo.fetch --dir data/raw
python3 -m pipeline.catalogo.build --cmed data/raw/TA_PRECO_MEDICAMENTO.csv \
  --anvisa data/raw/DADOS_ABERTOS_MEDICAMENTOS.csv --fontes data/raw/fontes.json
```

It rebuilds automatically every month through `.github/workflows/catalogo.yml`.

## Deploy to GitHub Pages (free)

Nothing is deployed automatically from here, and nothing here costs money. The steps:

1. **Get the code into the repository.** From a copy of `valentinasimao/dosecerta` on a computer:
   ```bash
   git checkout main && git pull
   git checkout -b v0.4-dev
   unzip ~/Downloads/dosecerta-v0.4.zip -d /tmp/dc     # the ZIP from this delivery
   rsync -a --delete --exclude .git /tmp/dc/dosecerta/ ./
   git add -A && git commit -m "DoseCerta V0.4"
   git push -u origin v0.4-dev
   git push origin v0.1.0                               # optional: keep the V0.1 tag on GitHub
   ```
   (Or apply the code patch with `git am 0001-*.patch` and then copy `public/catalogo/` from the ZIP.)
2. **Open a pull request** `v0.4-dev → main` on GitHub and merge it when you're happy.
3. **One-time Pages setting:** repository → Settings → Pages → *Build and deployment* → Source: **GitHub Actions**.
4. Each push to `main` runs the tests (Python + JS), builds and publishes to
   `https://valentinasimao.github.io/dosecerta/`.
5. **One-time Actions setting for the monthly catalogue:** Settings → Actions → General → *Workflow permissions* →
   **Read and write permissions**. Then Actions → *Atualizar catálogo* → **Run workflow** once to check it can reach
   dados.anvisa.gov.br.

Cloudflare Pages also works: build command `npm run build`, output folder `dist`.

## Install on a phone

- **iPhone:** open the site in **Safari** → Share → **Adicionar à Tela de Início**. Open it from the icon.
- **Android:** Chrome → menu → **Instalar app**.

## Safety

DoseCerta records treatment exactly as prescribed. It never suggests doses or schedules (not even from a scanned box),
never recommends switching brand or formulation, and labels the regulated maximum price as a legal ceiling, not as an
offer.

## Structure

```
pipeline/catalogo/        fetch.py, fontes.py (readers), apresentacao.py (presentation parser), build.py, tests/
public/catalogo/          generated catalogue (meta.json, relatorio.json, <versao>/busca.json, p/, ean/)
src/lib/catalog/          catalogue client: meta, IndexedDB cache, barcode lookup, search
src/lib/store.ts          personal data on the device (+ recovery of unreadable data, backup validation)
src/lib/calc.ts           stock forecast and schedule
src/routes/               screens (TanStack Router, file-based, hash URLs)
public/sw.js              service worker (offline app + catalogue shards)
docs/                     data sources, catalogue format, roadmap and limitations
```
