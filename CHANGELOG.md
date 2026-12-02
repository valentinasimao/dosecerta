# Changelog

## Unreleased: real prices first (reprioritisation of 02/12/2026)

Third round (research; advisor review of 02/12):

- `FONTES_ADICIONAIS.md`: robots.txt and terms of use per pharmacy; the "12,076" figure corrected as policy, not law;
  private serving options; community-price design; contacts.
- Android workflow: optional fixed **test** signing key (inactive until a secret is added); artifact retention back
  to 7 days, because artifacts in a public repository are downloadable by any signed-in GitHub user.
- `MODELOS_PARCERIA.md`: the advisor's e-mail for Cliquefarma and Consulta Remédios; website-permission template
  (§6).

Second round (no new features: price-data safety and the Android build):

- **Installed app reads current prices from the public site.** Before, it would only have seen prices frozen in the
  package. The CSP allows that one origin.
- **Three locks on publication:** credentials, the global `publicacao_habilitada` switch (dry run when off), and
  per-store `aprovado`. All closed.
- **A store that is no longer approved has its price history deleted** on the next run. Price files are never cached
  offline (service worker v3 deletes old caches).
- **Android build:** downloads kept 90 days; build summary with commit and SHA-256; `docs/BUILDS_DE_TESTE.md`
  (build record, permanent private copy, José's instructions).
- **Docs:** `COBERTURA_E_CONFORMIDADE.md` (coverage, API time, cost, freshness, network terms, repository check,
  locks). `MODELOS_PARCERIA.md` now has §0 for Lomadee and Awin and a sending checklist.

- **"Buscar ofertas"** on low-stock medicines on the home screen, in Alertas, on the medicine page and in Gastos. It
  opens the comparison for the exact presentation, or searches the catalogue by barcode or name.
- **Monthly spend estimate (next 30 days)** in Gastos and on each medicine's page. It uses the prescribed schedule ×
  the last price the person recorded as paid. Medicines without a recorded purchase are shown as such and are never
  priced by guesswork.
- **Potential saving** between the highest and lowest current package price (two or more pharmacies).
- **Price history** of real published offers, kept for 400 days, with a 90-day summary in the comparison. Price-drop
  detection is prepared but off.
- **Server-side integration:**
  - one regulatory gate for every source;
  - a Lomadee API client with a rate limiter (9/min), cache, retries, a request budget, and errors that never show
    secrets;
  - daily workflow steps that are skipped until credentials are added to GitHub.
- **Docs:** `PRECOS_REAIS.md` (status, feeds vs API, GitHub Secrets step by step, launch checklist) and
  `MODELOS_PARCERIA.md` (Consulta Remédios, Cliquefarma, Panvel, Ultrafarma, state Fazendas).
- **Build:** `tar` override raised to 8.0.5 after 14 new advisories (02/12) covered 7.5.21; templates verified
  identical; `npm audit` = 0.

## 0.5.1-rc1 (independent audit reconciled; feature freeze kept)

Fixes only — see `docs/RECONCILIACAO_AUDITORIA.md`.

- **HIGH-01 Reminders:** sync is incremental (only changed reminders are cancelled/added) and verified by reading the
  phone's pending list back. The count, coverage and first gap shown are what is actually scheduled; a partial
  failure says from when reminders may be missing; coverage from an earlier sync is never kept.
- **HIGH-02 Saving:** with encrypted storage, a failed save is always reported.
- **HIGH-03 Encryption marker:** written to two places and read back; the migration stops before deleting anything if
  it can't be recorded; start-up detects encrypted data even if the marker is lost (and keeps, never deletes,
  an ambiguous encrypted copy).
- **MEDIUM-01:** backups and encrypted saves work with large data (chunked base64).
- **MEDIUM-02:** undoing a dose recorded before V0.4 no longer adds stock; the app asks the person to check.
- **Sharing:** the success message asks to check the destination (Android can't tell a cancel inside the target app);
  on Android the temporary file is kept 2 minutes for the receiving app, then deleted (and on start-up).
- **Build:** `tar` pinned to 7.5.21 via `overrides`; `npm audit` = 0.
- Tests: 170 → 196 (+ new browser check for the legacy undo).

## 0.5.1-dev (V0.5.0 frozen as `v0.5.0`)

Product validation starts; feature freeze. Only fixes for device testing and safety.

- **Native file saving:** backups, the calendar and recovery copies now open the system share sheet (web views ignore
  `<a download>`). A backup is recorded only when the file really left the app. Temporary files are deleted after
  sharing and on start-up.
- **Reminder safety:**
  - Cancellation is verified, with one retry. If old notifications survive, nothing is added and the person is
    warned that a reminder for a confirmed dose may appear.
  - The home screen shows how far ahead reminders are scheduled, and warns within 3 days of the end.
- **Encryption:** can start at first installation (no plaintext ever written). `VALIDACAO_CRIPTOGRAFIA.md` covers
  the 12 scenarios and the plaintext audit.
- **Decisions recorded:**
  - key recovery through encrypted Apple backups;
  - catalogue bundled;
  - dedicated support e-mail;
  - official Apple installation only (sideloading removed from the guide).
- **Docs:** exact GitHub upload steps; release gates and founder checklist; V0.6 end-to-end-encrypted sync design
  (`ARQUITETURA_V06.md`, draft SQL; nothing activated); independent review package (`REVISAO_INDEPENDENTE.md`,
  coverage).
- **Tests:** 170 app tests (new: file saving, native sync with a simulated notification centre, first-install
  encryption, pharmacy providers).

## 0.5.0-dev (branch `v0.5-dev`; V0.4 tagged `v0.4.0`)

**Theme: native device validation readiness, security and beta readiness. No major new features.**

- **5.1 Installation.**
  - iPhone guide covering a Mac and a Windows-only setup: free vs paid Apple account, Developer Mode, 7-day signing,
    TestFlight.
  - Android guide.
  - Manual GitHub workflows for an unsigned iOS build and an Android debug APK.
- **5.2 Reminders.**
  - Rolling window of individual notifications, replacing repeating ones; confirming a dose removes its reminder.
  - Same-minute doses grouped; iOS 60-pending cap with a continuity notice.
  - Neutral wording everywhere (also web and calendar); delivery never claimed as guaranteed.
  - Home warning when notifications are off.
  - Tests in four time zones.
- **5.3 Encryption.**
  - Encrypted native storage (AES-256-GCM, key in Keychain/Keystore), staged and recoverable migration, key-loss
    recovery.
  - Off by default (`src/config/seguranca.ts`); 12 tests.
- **5.4 Offline.**
  - Automatic barcode index and optional full catalogue download; offline scanner fallback.
  - No service worker inside the native app.
  - Offline walkthrough 14/14.
- **5.5 Security.**
  - Strict CSP; no third-party requests (fonts bundled); private calendar by default.
  - Router upgrade (zod advisory); explicit WebView settings; signing files ignored by git.
  - Security report.
- **5.6 Usability.** 3–5-participant script with fictional cards and safety probes.
- **5.7 Store preparation.**
  - Icon, splash and iOS privacy manifest; draft screenshots; PT-BR listing; App Store checklist.
  - WCAG AA contrast fixes (axe-core: 0 violations).
- **5.8 Pharmacy.** Activation gate documented; monetisation still off.

## 0.4.0-dev (branch `v0.4-dev`; V0.3 tagged `v0.3.0`)

Driven by the independent source-code audit of V0.3. Every audit finding has a regression test.

**V0.4.1: correctness and data integrity**

- **Fixed (audit A):** undoing a dose restored the *current* dose, not what was deducted, which created phantom
  stock. Dose logs now store the prescribed and the actually deducted quantity.
- **Fixed (audit B):** unified stock ledger covering initial stock, purchase, purchase removal, adjustment, edit,
  dose, undo, loss and expired. Replaying it gives the current stock.
- **Fixed (audit C):**
  - The app waits for storage reconciliation before accepting changes.
  - Revision numbers; changes made in another tab are applied first.
  - Every differing or unreadable copy is preserved as a recovery copy, and nothing is overwritten if the copy
    can't be kept.
- **Fixed (audit D):** unit compatibility layer. Purchase quantities are only calculated when the units match and the
  package size is verified. Drops, mL, bottles, inhaler doses, patches and pens are never assumed interchangeable.
- Editing ingredient, strength or unit removes the catalogue link, with a warning.
- Forecast:
  - a future start date is no longer "out" today;
  - fractional doses have no floating-point drift.
- Strict number parsing and limits; backups validated field by field.
- End treatment (archive) keeps history, purchases and spending; deletion is only offered for archived treatments.
- IndexedDB connections are closed after use (deleting data was being blocked).

**V0.4.2: privacy, security, backups**

- Password-encrypted backups:
  - Web Crypto, AES-256-GCM, PBKDF2-SHA-256 with 600k iterations;
  - checked right after creation;
  - verify-only and restore flows;
  - reminder after 30 days.
- New "Seus dados" screen:
  - recovery copies (download, restore, delete);
  - storage status;
  - privacy options;
  - delete everything, with typed confirmation.
- Notifications hide medicine names by default.
- Privacy policy in plain Portuguese (`#/privacidade`); `docs/PRIVACIDADE.md` (data inventory, exposure review);
  `docs/SEGURANCA.md` (app lock vs key storage vs database encryption).

**V0.4.3: regulatory and price safeguards**

- One policy file is shared by the app and the server-side feed generator, with a parity test on 175 real rows.
- Hospital-only and inactive-registration categories added. Unknown categories show no prices and no links.
- Prices and offers:
  - promotions without a verified full price are suppressed;
  - promotions and conditional prices are suppressed where discounts are off;
  - affiliate URLs are never published while affiliate links are disabled;
  - links are kept only if they are https on the merchant's own domain.
- Barcodes:
  - GTIN check digits validated;
  - ambiguous barcodes quarantined;
  - merchant allowlist.
- Dates and availability:
  - the source's verification date is kept separate from the import date;
  - offers without a date are never shown as current;
  - out-of-stock offers are excluded from ordering and calculations.
- Honest CEP message; the scanner warns on invalid check digits.

**V0.4.4: native app (Android first)**

- Capacitor 8 Android and iOS projects.
- Local reminders:
  - repeating or one-shot as appropriate;
  - capped for the iOS 64-notification limit;
  - resynced on change and on resume;
  - restored after reboot by the plugin.
- Permission and Android exact-alarm handling.
- Optional biometric/PIN app lock.
- Android cloud backup of health data off.
- `docs/NATIVO.md`, `docs/TESTE_APARELHO.md`.
- **Not built into an APK here and not tested on a device.**

**V0.4.5: usability**

- Guided first-medication onboarding.
- Dose history (7/30/90 days) with taken, skipped and "sem registro", with no advice on missed doses.
- Notice for unregistered doses on the home screen; root error screen.
- `docs/TESTE_USABILIDADE.md`.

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
