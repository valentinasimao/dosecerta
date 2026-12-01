# Independent review package: DoseCerta V0.5.1 (rc1, audit reconciled)

> **Read first:** `docs/RECONCILIACAO_AUDITORIA.md` — findings HIGH-01…03 and MEDIUM-01…02 with evidence, corrections, named regression tests and their before/after results (`resultados/`).

**For:** an external code and security reviewer.

**State:** tag `v0.5.1-dev` (V0.5.0 frozen as `v0.5.0`), 01/12/2026. Everything was written by an AI (Claude) for the
founder. The **reported test results are the author's and need independent reproduction.**

## How to reproduce

```bash
# Node 22+ and Python 3.11+
npm ci
npx tsc --noEmit                                   # typecheck
npm test                                           # 170 app tests (vitest + fake-indexeddb)
npm run test:tz                                    # same suite in 3 time zones
python3 -m unittest discover -s pipeline -t .      # 36 pipeline tests
npx vitest run --coverage --coverage.include='src/lib/**'
npm run build && npx vite preview --port 4173 &    # then:
pip install playwright && python -m playwright install chromium
python scripts/e2e_walkthrough.py                  # 17 browser checks
python scripts/e2e_offline.py                      # 14 offline checks
python scripts/acessibilidade.py                   # axe-core WCAG 2 A/AA
```

**Results at packaging time (author's run):**

- 170/170 app tests; the suite passes in Madrid, New York, São Paulo and Tokyo time zones;
- 36/36 pipeline tests;
- browser checks 17/17 and offline 14/14;
- 0 CSP violations; 0 axe WCAG 2 A/AA violations on 12 screens;
- coverage of `src/lib/**`: 69% lines, 64% branches. Per file below; native glue is not covered.

**Not tested:** anything on a physical device. Native plugins run only through mocks.

## Architecture in one paragraph

- React 19 + Vite PWA, wrapped in Capacitor 8 for iOS and Android.
- All personal data is local: IndexedDB is primary, with a localStorage mirror only when encryption is off.
- A pure planner turns treatments into local notifications.
- Optional encrypted storage seals the whole personal-data document with AES-256-GCM, with the key in
  Keychain/Keystore.
- Backups are password-encrypted (PBKDF2 → AES-GCM).
- The official catalogue (ANVISA/CMED) is static public data.
- Pharmacy offers are built server-side from authorised feeds, filtered by a shared regulatory policy, and published
  as static files.
- No accounts, no server holding personal data, no analytics.

## Components to review

Coverage = line % / branch % of the main file (vitest v8).

| # | Component | Files | Key functions | Tests | Coverage | Known limitations |
|---|---|---|---|---|---|---|
| 1 | **Native notification planner** | `src/lib/native/schedule.ts` | `planNotifications`, `slotText`, `notificationId` | `native/schedule.test.ts` (11) | 100 / 95 | Rolling window: no reminders after `coveredUntil` if the app isn't opened. The continuity notice is the only warning. |
| 2 | **Notification cancellation and rescheduling** | `src/lib/native/notifications.ts` | `syncNativeReminders` (incremental, verified), `verifyAgainstPending`, `signature`, `currentPlan`, `toSchema`, `startNativeReminders`, `reminderNotice` | `native/notifications.test.ts` (13, simulated centre with partial failures; HIGH-01a–h) | 75 / 68 | Coverage is computed from the read-back pending list. Plugin behaviour on real iOS/Android unverified. Up to 1.5 s debounce after a change. Time-zone change applied on resume. |
| 3 | **Inventory transaction engine** | `src/lib/store.ts` | `logDose`, `undoDose`, `undoAmount`, `setStock`, `discardStock`, `addPrice`, `removePrice`, `saveMed`, `ledger` (internal) | `stock.test.ts` (15), `store.test.ts` (5), `auditoria.test.ts` (MEDIUM-02) | 80 / 70 (whole store) | `stock` is stored *and* ledgered (sync in V0.6 needs derived stock). Pre-V0.4 dose logs: undo leaves stock unchanged and asks the person to check (MEDIUM-02). |
| 4 | **Treatment scheduling engine** | `src/lib/calc.ts` | `takesOn`, `scheduleFor`, `forecast`, `unitsNeeded`, `isFinished`, `parseDay` | `calc.test.ts` (21) | 90 / 78 | Local wall-clock times. A DST "spring forward" gap time shifts to the next valid time. |
| 5 | **Dose history** | `src/lib/calc.ts` | `doseHistory`, `historySummary` | `calc.test.ts` | (see 4) | "Sem registro" = not marked, not "not taken". It counts only after the medication was added. |
| 6 | **IndexedDB implementation and reconciliation** | `src/lib/persist.ts`, `src/lib/store.ts` | `readSnapshot`, `writeSnapshot` (queued), `saveCopy`, `listCopies`; store `initPersistence`, `reconcile`, `reconcileVault`, `adoptSnapshot`, `commit`, `update` | `persist.test.ts` (13), `backup.test.ts`, `auditoria.test.ts` (HIGH-02) | 76 / 63 | With encryption, a failed sealed write always raises `save-failed` (HIGH-02). Revision counter in localStorage. Single-document model (the whole state is written on each change). |
| 7 | **Native encryption** | `src/lib/native/vault.ts`, `src/lib/persist.ts` (codec), `src/config/seguranca.ts` | `makeCodec`, `bootVault`, `migrateToVault`, `writeMarker`/`readMarker` (two verified copies), `startOverWithNewKey`, `deleteVaultKey`; `src/lib/b64.ts` | `native/vault.test.ts` (14), `auditoria.test.ts` (HIGH-03, MEDIUM-01) | 95 / 79 | **Off by default.** Marker verified in localStorage + IndexedDB before plaintext is removed (HIGH-03). Leftover data in storage-engine free pages after migrating existing data (VALIDACAO_CRIPTOGRAFIA §2). Recommended: enable at first install. |
| 8 | **Secure key storage** | `src/lib/native/keystore.ts`, `src/lib/native/vault.ts` (`getDataKey`) | `deviceKeyStore`, `getDataKey` | via a fake KeyStore in `vault.test.ts` | 0 (adapter) | Adapter untested on devices. Plugin `@aparajita/capacitor-secure-storage` 8.0.1 (one maintainer). iOS `whenUnlocked`, no iCloud Keychain sync. |
| 9 | **Backup encryption** | `src/lib/backup.ts`, `src/lib/files.ts` | `encryptBackup`, `decryptBackup`, `isEncryptedBackup`; `saveFile`, `cleanupExports` | `backup.test.ts` (10), `files.test.ts` (8), `auditoria.test.ts` (MEDIUM-01) | 92 / 89 | Password minimum 8, no strength meter. The readable export is opt-in. Share sheet mocked; iOS cancel is distinguishable, Android is not (RECONCILIACAO V1). Android temp file kept 2 min (V2). |
| 10 | **Data migration and recovery** | `src/lib/store.ts`, `src/lib/persist.ts`, `src/lib/native/vault.ts`, `src/routes/dados.tsx` | `importData`, `parseBackup`, `isValidBackup`, `localRecoveryCopies`, `deleteAllData`; vault migration steps 1–6 | `persist.test.ts`, `backup.test.ts`, `vault.test.ts`, `stock.test.ts` (validation) | — | Recovery copies never expire (by design). Restore replaces everything (no merge). |
| 11 | **Regulatory price filtering** | `src/config/regulatorio.json`, `src/lib/regulatory.ts`, `pipeline/ofertas/regulatorio.py`, `pipeline/ofertas/feeds.py` | `regCategory`, `policyFor`, `applyOfferPolicy`, `isSafeUrl`; Python `reg_category`, `awin_offers` | `regulatory.test.ts` (9, incl. parity with 175 real rows), `test_feeds.py` | 97 / 95 | Interpretation of RDC 96/2008 not legally validated (REGULACAO §3) |
| 12 | **Barcode validation** | `src/lib/gtin.ts`, `pipeline/ofertas/regulatorio.py` (`gtin_valid`), `src/lib/prices/matching.ts` | `gtinValid`, `matchOffer` | `regulatory.test.ts`, `prices.test.ts`, `test_feeds.py` | 100 | 100 official CMED barcodes fail the check digit (kept, with a scanner warning). Ambiguous barcodes are quarantined in feeds. |
| 13 | **Pharmacy provider architecture** | `src/lib/prices/engine.ts`, `optimizer.ts`, `matching.ts`, `providers/*.ts`, `src/components/PriceComparison.tsx` | `fetchAllOffers`, `isValidOffer`, `dedupe`, `planPurchase`, `sortOffers`, `feedProvider`, `reportedProvider` | `prices.test.ts` (21), `providers.test.ts` (4), `units.test.ts` (17) | engine 100 / 83; feed 94 / 92 | No live provider is active (no credentials). Lomadee converter not written. |
| 14 | **Capacitor configuration** | `capacitor.config.json`, `android/app/src/main/AndroidManifest.xml`, `android/app/src/main/res/xml/data_extraction_rules.xml`, `ios/App/App/Info.plist`, `ios/App/App/PrivacyInfo.xcprivacy` | — | — | — | `allowBackup=false`; https scheme; no mixed content; no `server.url`. Privacy manifest registered by editing the Xcode project by hand: **verify in Xcode**. |
| 15 | **GitHub Actions workflows** | `.github/workflows/deploy-pages.yml`, `catalogo.yml`, `android-debug.yml`, `ios-sem-assinatura.yml` (on hold) | — | — | — | Actions pinned by tag, not SHA. `catalogo.yml` has `contents: write`. The new build workflows have never run. |

**Other untested glue:** `src/lib/reminders.ts` (web in-app loop), `src/lib/native/lock.ts` (biometric gate),
`src/lib/native/vaultApp.ts`, `src/lib/platform.ts`, `src/lib/catalog/catalog.ts` (network and cache client,
exercised by the browser walkthroughs only).

## Suggested review focus

1. **Safety of reminders** (schedule.ts, notifications.ts): could a confirmed dose still produce a notification?
   Could a planned reminder be silently lost (limit, window end, failed sync)? Is the wording ever an instruction to
   take a dose?
2. **Stock integrity** (store.ts): exact undo, ledger replay = stored stock, no negative or phantom stock, behaviour
   with fractional doses.
3. **Data loss** (store.ts `reconcile`, `importData`, vault migration): is any path able to overwrite the only
   readable copy?
4. **Crypto** (backup.ts, vault.ts): parameter choices, IV uniqueness, key handling, error handling (wrong password vs
   tampering), key never logged or exported.
5. **Plaintext leakage** with encryption on: VALIDACAO_CRIPTOGRAFIA §2.
6. **Web security:** CSP in `index.html`, no `innerHTML`/`eval`, link validation (`isSafeUrl`), JSON import
   validation (`isValidBackup`).
7. **Pipeline:** that no affiliate URL or unapproved merchant reaches `public/ofertas/` (feeds.py), and that secrets
   never reach logs or output.

## Dependency versions (direct)

Runtime:

- `@capacitor/core`, `@capacitor/android`, `@capacitor/ios` **8.6.3**
- `@capacitor/local-notifications` **8.3.1**
- `@capacitor/app` **8.1.2**
- `@capacitor/filesystem` **8.1.6**
- `@capacitor/share` **8.0.3**
- `@aparajita/capacitor-biometric-auth` **10.0.0**
- `@aparajita/capacitor-secure-storage` **8.0.1**
- `react` / `react-dom` **19.3.1**
- `@tanstack/react-router` **1.170.46**
- `@zxing/browser` **0.2.1**, `@zxing/library` **0.23.0**
- `@fontsource-variable/fraunces` / `@fontsource/dm-sans` **5.3.0**
- `tailwindcss` **4.3.3**

Build and test:

- `vite` **7.3.7**, `vitest` **5.1.2**, `typescript` **5.9.3**
- `@capacitor/cli` **8.6.3**
- `fake-indexeddb` **6.2.8**, `axe-core` **4.14.1**, `@vitest/coverage-v8` **5.1.2**
- `@tanstack/router-plugin` **1.170.0**

The exact tree is in `package-lock.json`. Pipeline: Python standard library only.

`npm audit`: 1 high in `tar` via `@capacitor/cli` (developer-only; security report L1).

## Security documentation in this package

- `docs/AUDITORIA_SEGURANCA.md` (self-audit, severities)
- `docs/SEGURANCA.md` (controls)
- `docs/CRIPTOGRAFIA.md` (design)
- `docs/VALIDACAO_CRIPTOGRAFIA.md` (12 scenarios, plaintext audit)
- `docs/NOTIFICACOES.md` (scenario table)
- `docs/PRIVACIDADE.md` (data inventory)
- `docs/REGULACAO.md`
- `docs/ARQUITETURA.md`, `docs/ARQUITETURA_V06.md`
- `docs/ROADMAP.md` (release gates)
