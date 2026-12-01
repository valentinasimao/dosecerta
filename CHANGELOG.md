# Changelog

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
