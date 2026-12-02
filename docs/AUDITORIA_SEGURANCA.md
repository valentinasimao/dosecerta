# Security audit: DoseCerta V0.5 (01/12/2026)

**Scope:**

- web app (PWA) and the Capacitor 8 Android/iOS projects;
- data pipeline and GitHub Actions;
- dependencies and repository contents.

**Method:**

- code review;
- `npm audit`;
- package metadata;
- automated tests (154 app + 36 pipeline);
- browser walkthroughs with a CSP violation check (17/17 and 14/14 offline).

This is a self-audit by the same AI that wrote the code. **An independent review is still recommended**, plus device
testing; native items are marked where they couldn't be verified.

**Severity:**

- **Critical:** exploitable now, exposing health data or credentials.
- **High:** serious exposure or data loss under realistic conditions.
- **Medium:** meaningful weakness or privacy leak.
- **Low:** hardening or a residual risk.

## Summary

| Severity | Found | Fixed in V0.5 | Open |
|---|---|---|---|
| Critical | 0 | — | 0 |
| High | 1 | 0 | **1** (fix implemented, off until device-tested; **gate for beta**) |
| Medium | 6 | 4 | 2 (accepted or recommendation) |
| Low | 8 | 1 | 7 (accepted or documented) |

## High

**H1. Health data is not encrypted at rest in the native app.**

- **Risk:** someone with the phone's files (forensic copy, malware with file access, an unencrypted computer backup)
  can read medicines and schedules.
- **Status:** OPEN, gated.
  - AES-256-GCM encrypted storage, with the key in Keychain/Keystore, is implemented and has 12 tests
    (`docs/CRIPTOGRAFIA.md`).
  - It is **off** until the device tests C1–C8 pass.
- **Must be enabled before any beta with real users' health data**, as the advisor also requires.
- Web version: see M5.

## Medium

| ID | Finding | Status |
|---|---|---|
| M1 | **No Content Security Policy.** Any future injection bug would run with full access. | **Fixed:** strict CSP (`script-src 'self'`, no third-party origins, `object-src 'none'`, `form-action 'none'`); 0 violations across all screens in the walkthroughs |
| M2 | **Fonts loaded from Google** on every launch: the user's IP and the app's origin are sent to Google, and the app had no fonts offline. | **Fixed:** fonts bundled (`@fontsource`, OFL licence). The app now makes **no third-party requests**. `<meta name="referrer" content="no-referrer">` added. |
| M3 | **Calendar export showed medicine names by default.** It could sync to Google/iCloud and appear on shared calendars. | **Fixed:** private by default, with neutral wording (also avoids encouraging duplicate doses) |
| M4 | **Dependency advisories:** `zod` inside `@tanstack/router-generator` (high, build-time memory exhaustion) | **Fixed:** upgraded router packages to 1.170.x; tests and build pass |
| M5 | **Web/PWA: personal data in IndexedDB/localStorage without app-level encryption** | Accepted for the web version. Browser key storage would sit next to the data. Mitigations: device lock, encrypted backups, private notifications. Documented in the privacy policy. |
| M6 | **GitHub Actions use tag versions (`@v4`), not commit SHAs.** `catalogo.yml` has `contents: write` (needed to commit the monthly catalogue). | Recommendation: pin actions to SHAs, and move catalogue updates to a pull request (`contents: read` + `pull-requests: write`). Low exploitability: official `actions/*` only, no untrusted input in `run:` steps (checked: no `${{ github.event.* }}` interpolation). |

## Low

| ID | Finding | Status |
|---|---|---|
| L1 | (V0.5.1) `@capacitor/assets` (icon generator) briefly added an old Capacitor CLI with a **critical** `tar` flaw and a vulnerable `sharp`. Build-time only. **Removed**; run on demand with `npx`. Runtime dependencies: `npm audit --omit=dev` = 0. |
| L1b | `tar` advisories via `@capacitor/cli`: GHSA-25mm-r35j-6hgm (01/12), then **14 new advisories on 02/12 covering `tar <=8.0.1`** (symlink escapes, PAX header injection, resource exhaustion), including the 7.5.21 pinned on 01/12 | **Fixed (02/12):** `overrides: { tar: 8.0.5 }`. Checked that every Capacitor template extracts **byte-for-byte identically** to system `tar`; build and `cap sync android/ios` OK; `npm audit` = 0. Exposure was always build-only (the CLI only unpacks its own bundled templates). Remove the override when the CLI declares `tar@8`. |
| L2 | "Exportar sem senha" produces a readable file with health data | Accepted: hidden behind a disclosure, with a warning; the encrypted backup is the default |
| L3 | Backup password minimum is 8 characters, with no strength meter | Recommendation: add a strength hint. PBKDF2-SHA-256 at 600,000 iterations slows guessing. |
| L4 | iOS keeps Keychain items after the app is deleted | Harmless (the data is gone with the app); "Apagar todos os dados" removes the key |
| L5 | Android debug builds are debuggable (WebView inspection) | By design, for testing only; release builds aren't. Never distribute debug APKs beyond testers. |
| L6 | The Windows install path (Sideloadly) asks for an Apple ID password in third-party software | **Resolved (V0.5.1):** removed from the recommended path. Official Apple methods only; the unsigned-build workflow is on hold. |
| L7 | Plugin maintenance: `@aparajita/capacitor-biometric-auth` last published 02/2026, `@aparajita/capacitor-secure-storage` 09/2026 (one maintainer each); official Capacitor plugins updated 12/2026 | Versions pinned. Re-evaluate before launch (alternatives: Capawesome plugins, or a small in-house plugin). |
| L8 | iOS WebView data (IndexedDB) is included in iCloud/Finder device backups | Apple encrypts iCloud backups; with H1 enabled the backup holds ciphertext only. **Fixed** for Android (backup off, V0.4). |

## Verified with no issue found

| Area | Result |
|---|---|
| Secrets | No keys or tokens in the repository (pattern scan). `AWIN_FEED_URL` only exists as a GitHub secret read server-side. Signing files are now ignored by git. |
| Public repository contents | Code, docs, the public CMED/ANVISA catalogue, and **synthetic** test fixtures only. Raw source CSVs and generated offers are ignored. No personal data. |
| Logs | No `console.*` calls in app code; nothing sensitive logged |
| Injection | No `innerHTML`, `dangerouslySetInnerHTML` or `eval` in app code; React escapes output |
| External links | All `target="_blank"` links have `rel="noopener noreferrer"`. Pharmacy search URLs encode the query. Feed URLs must be https on the merchant's own domain (app and pipeline). |
| Input validation | Strict number parsing and limits; backups validated field by field; GTIN check digits |
| Backup encryption | AES-256-GCM, PBKDF2-SHA-256 600k, random salt and IV, authenticated, checked after creation; tamper and wrong-password tests |
| Database migrations | IndexedDB v1 → v2 (adds the copies store) without data loss; localStorage ↔ IndexedDB reconciliation keeps both copies; vault migration staged and recoverable (tests) |
| Service worker | Caches only same-origin GET requests for app and catalogue files. **Personal data is never in Cache Storage.** Not registered inside the native app. |
| WebView configuration | `androidScheme: https`, `allowMixedContent: false` (explicit). No `server.url` (no remote code). External navigation leaves the app's WebView (Capacitor default). |
| Android backup | `allowBackup=false` + data extraction rules exclude all app data (V0.4) |
| Notification privacy | No medicine names by default, on the web and in native; Android channel visibility private |
| App deletion and recovery | Uninstall removes app data (Android and iOS). Recovery is only possible from the DoseCerta password backup; the screens say so. |
| GitHub Actions permissions | Every workflow declares `permissions:`. The new build workflows are `contents: read`. The deploy workflow has `pages: write` + `id-token: write` (required for Pages). |

## Before beta distribution

1. **H1:** pass device tests C1–C8, then enable encrypted storage and make the migration automatic after a backup
   prompt.
2. Get an independent security review: a second opinion on this report, ideally by a person.
3. Optionally fix M6 (pin actions; catalogue updates through a pull request).

## Addendum — independent source-code audit reconciliation (02/12/2026)

Five findings from the independent audit were confirmed and corrected; details, regression tests and before/after
results in `docs/RECONCILIACAO_AUDITORIA.md`:

- HIGH-01 notification sync: now incremental and verified against the phone's pending list; no stale coverage.
- HIGH-02 encrypted write failures: always reported (`save-failed`).
- HIGH-03 migration marker: two verified copies; plaintext removed only after the marker is durable; start-up
  recovers from a lost marker without deleting data.
- MEDIUM-01 base64 of large arrays: chunked helper (`src/lib/b64.ts`).
- MEDIUM-02 legacy dose undo: stock left unchanged, person asked to check.

