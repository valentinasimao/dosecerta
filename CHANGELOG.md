# Changelog

## 0.3.0-dev (branch `v0.3-dev`)

- **Price comparison architecture.**
  - Providers: Awin feed, Lomadee (awaiting credentials), and your own records.
  - Money in centavos, with per-provider timeout, cache and age limits.
  - Only exact EAN matches are shown, and prices are never simulated.
- **Treatment quantity optimiser.** Whole packs, excess units, delivery and total, based on your own schedule.
- **Comparison UI.**
  - Sort, CEP and verification times.
  - Expired prices kept apart; unavailable states.
  - "Registrar preço" (paid or seen).
- **Regulatory layer.**
  - Per medication category: isento, prescrição, biológico, controlado.
  - Affiliate links off; conservative defaults; wording test against promotional phrases.
- **Search.** Form filters; CMED ceiling separated from retail offers.
- **Removed** Netlify function, ScaleSERP and early-access page.
- **Storage.**
  - Personal data moved to IndexedDB (localStorage kept as a mirror) with automatic migration and recovery.
  - Persistent storage requested.
- **Treatments.** Start/end dates for temporary treatments; reminders, forecast and calendar respect them.
- **History and spending.** Stock movement history; monthly spending page (`#/gastos`).
- **Units.** ampola, frasco, caneta, dose, adesivo.
- **Calendar.** Optional private titles; stable UIDs.
- **Prepared for later.** Capacitor config, platform detection, Supabase schema draft with RLS.
- **Workflows.** Daily deploy refreshes authorised offer feeds server-side; secrets never reach the browser.
- **Docs.** REGULACAO, PESQUISA_FARMACIAS, AFILIADOS_GUIA, ARQUITETURA, INFRA_E_NATIVO.

## 0.2.0-dev (branch `v0.2-dev`)

In progress — see README for status.

- Official medication catalogue built from ANVISA/CMED open data (`pipeline/`), monthly refresh via GitHub Actions
- Scanner looks up the EAN/GTIN in the catalogue, shows the presentation and pre-fills the medication (never the dose or schedule)
- Medications can hold several barcodes
- Catalogue search in Buscar and a product page with regulated maximum prices (clearly not retail prices)
- Unreadable local data is preserved and a warning is shown instead of silently starting over; backups are validated before import and the previous data is kept

## 0.1.0 — tag `v0.1.0`

First working app: Início, Buscar, Escanear, Alertas, medication add/edit/detail, family profiles, stock forecast,
purchase/price records, calendar (.ics) export, notifications while open, installable offline PWA, data on device only.
