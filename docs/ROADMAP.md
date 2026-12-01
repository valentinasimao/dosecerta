# Roadmap and status

The goal before any commercial step: **a small group of real people managing recurring treatments keeps using
DoseCerta every day, voluntarily.** The app has to be useful without any pharmacy partnership. It is built around
three sections of the same app:

- **Saúde:** treatments, schedules, adherence.
- **Estoque:** inventory, refill forecasts, purchase planning.
- **Economia:** spending, official CMED reference prices, and later authorised pharmacy prices.

## V0.4 status (branch `v0.4-dev`; V0.3 tagged `v0.3.0`)

"Tested" means automated tests (unit or browser walkthrough) that ran and passed in this environment. **Nothing has
been tested on a physical phone.**

### Implemented and tested

| Area | Tests |
|---|---|
| Exact dose undo (audit A), including zero/partial stock and fractional doses | `stock.test.ts` + browser walkthrough (10 → 9 → dose changed → undo → 10) |
| Unified stock ledger (audit B); replay equals current stock | `stock.test.ts` |
| Archive keeps history, purchases and spending | `stock.test.ts` + browser |
| Storage (audit C): <ul><li>init gate and revisions</li><li>other-tab changes applied first</li><li>conflicting or unreadable copies preserved</li><li>no overwrite without a copy</li><li>failed saves reported</li></ul> | `persist.test.ts` (13 cases, incl. interrupted/failed writes, two tabs, corrupt snapshot) |
| Units (audit D): purchase quantity only with matching, verified units; real CMED presentations (drops in mL, inhalers, patches, pens) | `units.test.ts` + browser |
| Catalogue link removed when identity changes | `stock.test.ts` |
| Numeric validation; backup schema validation | `stock.test.ts`, `store.test.ts` |
| Forecast: future start, temporary treatments, fractional doses | `calc.test.ts` |
| Encrypted backups: <ul><li>wrong password and tampering rejected</li><li>no health data in the file</li><li>verify, restore with a recovery copy</li><li>reminder</li><li>delete everything</li></ul> | `backup.test.ts` + browser |
| Regulatory: unknown, hospital and inactive categories; parity between the app and the server on 175 real rows | `regulatory.test.ts`, `test_feeds.py` |
| Offer policy: promotions without full price, conditional prices, affiliate stripping, URL validation | `regulatory.test.ts`, `test_feeds.py` |
| Feed generator: GTIN, ambiguous barcodes, merchant allowlist, category blocking, source date vs import date | `test_feeds.py` |
| Undated and out-of-stock offers never current or recommended | `prices.test.ts` |
| Native reminder plan: repeating vs one-shot, weekdays, end/start dates, local times, iOS limit, privacy, stable ids | `schedule.test.ts` |
| Dose history and missed doses | `calc.test.ts` + browser |
| Onboarding, Seus dados, privacy policy, error screen, regulatory states on product pages | browser walkthrough (17/17 checks) |

### Implemented, NOT tested

| Area | Why not | Next step |
|---|---|---|
| Android/iOS app: local notifications, reboot, time-zone change, permissions, exact alarms | No Android SDK or device here; no Mac | `docs/TESTE_APARELHO.md` on a real phone |
| Biometric/PIN app lock | Needs a device | Same checklist (A14, I5) |
| Camera scanning inside the native app | Needs a device | A16 |
| Feed generator against a **real** Awin feed | No approved account yet | Run once after approval and read the report |

### Blocked (needs you, a lawyer or an account)

| Item | Blocked on |
|---|---|
| Real pharmacy prices | Awin/Lomadee approval (you), then adding merchants to `pipeline/ofertas/comerciantes.json` |
| Affiliate links, biologic price lists, price sorting for prescription medicines | Legal review (`docs/REGULACAO.md` §3) |
| LGPD sign-off, privacy policy review | Data-protection lawyer (`docs/PRIVACIDADE.md` §3) |
| APK/IPA builds | Android Studio on your computer (free); a Mac for iPhone |
| Store publishing | Google Play $25 / Apple $99 per year: **not paid, not requested** |

### Decisions waiting for your approval

1. Android cloud backup of health data is **off** (`docs/NATIVO.md`).
2. Repeating reminders ring even after an early "tomei" (reliability over silence).
3. The app lock is opt-in.
4. Encryption of the native database is designed but **not enabled** until it's tested on a device
   (`docs/SEGURANCA.md`).
5. Recovery copies never expire automatically; the person deletes them.

### Known limitations

- **No app-level encryption in the web version.** Data is protected by the phone's screen lock; backups are
  encrypted.
- In-browser reminders only fire while the app is open. The calendar (.ics) or the native app is the reliable option.
- Doses marked before V0.4 have no recorded deduction; undoing them uses the current dose (as V0.3 did), and the
  ledger labels them "≈".
- 100 barcodes in the official CMED list fail the GTIN check digit. They are kept for scanning, and the scanner warns.
- Some presentations have no package size that can be read safely. Purchase quantities aren't calculated for them.
- `npm audit`: 3 "high" warnings in the build-time route generator (zod in `@tanstack/router-plugin`). Not shipped to
  users. Fix by upgrading the router packages in V0.5.
- Reference/generic status, package leaflets and Farmácia Popular eligibility aren't ingested.

## Next milestones

| Version | Focus | Exit criterion |
|---|---|---|
| **V0.4** ✅ (code) | Reliability, privacy, regulatory safeguards, native shell, usability | All automated tests green (done); device checklist run (pending) |
| **V0.5** | Native on real phones: run TESTE_APARELHO; fix what fails; native scanner; enable database encryption after testing; app icons | Android checklist 100% on 2 phones; iPhone checklist on 1 |
| **V0.5.x** | Usability round 1 (`docs/TESTE_USABILIDADE.md`, 3–5 people); fix blockers; round 2 | No safety concerns; no blocking problems |
| **V0.6** | Pharmacy information: approved merchants, first real feed, regional availability if a source supports it; only legally approved features | Lawyer's answers in REGULACAO §3; real feed report reviewed |
| **Private beta** | 10–20 real users for 4 weeks | 3 of 5 (60%) still use it daily after 2 weeks without prompting |
| **Later** | Accounts and sync (Supabase), caregiver sharing; only after the LGPD review | DPIA done; consent flow approved |
| **Store launch** | Google Play, App Store | Your approval of costs and store listings |
