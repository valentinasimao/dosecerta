# Roadmap and status (V0.5)

**The goal before any commercial step:** a small group of real people managing recurring treatments keeps using
DoseCerta every day, voluntarily. The app has to be useful without pharmacy partnerships. It has three sections in
one app:

- **Saúde:** treatments, schedules, adherence.
- **Estoque:** inventory, refill forecasts, purchase planning.
- **Economia:** spending, CMED reference prices, and later authorised pharmacy prices.

| Version | Focus | Status |
|---|---|---|
| V0.1–0.2 | Medication tracker, Brazilian catalogue, barcode | ✅ |
| V0.3 | Pharmacy price engine (architecture; live feeds pending approval) | ✅ code |
| V0.4 | Data integrity, privacy, native foundation, usability | ✅ frozen (`v0.4.0`) |
| **V0.5** | **Device-validation readiness, security, beta readiness** | ✅ code and docs; **device tests pending** |
| V0.6 | Optional accounts and sync (Supabase), family sharing, recovery | After the LGPD review |
| V0.7 | Live pharmacy integrations | After the activation gate (AFILIADOS_GUIA §5) |
| V0.9 | Closed beta (TestFlight / Play internal testing) | Needs paid store accounts (your approval) |
| V1.0 | Public launch | — |

## V0.5: what was done

| Milestone | Delivered | Automated verification |
|---|---|---|
| 5.1 Installation | `docs/GUIA_IPHONE.md` (Mac path and Windows path), `docs/GUIA_ANDROID.md`; manual workflows for an unsigned iOS build and an Android debug APK | Workflows **not yet run** (no push access from here) |
| 5.2 Notifications | Rolling window of individual notifications; confirming a dose removes its reminder; continuity notice; neutral wording; never claims guaranteed delivery; `docs/NOTIFICACOES.md` | 11 planner tests; the whole suite passes in Madrid, New York, São Paulo and Tokyo time zones |
| 5.3 Encryption | Encrypted native storage (AES-256-GCM, key in Keychain/Keystore), staged migration, key-loss recovery; **off by default**; `docs/CRIPTOGRAFIA.md` | 12 vault tests |
| 5.4 Offline | Automatic barcode index, optional full catalogue, offline scanner fallback; `docs/OFFLINE.md` | Offline walkthrough 14/14 |
| 5.5 Security | CSP, no third-party requests (bundled fonts), private calendar, dependency fixes; `docs/AUDITORIA_SEGURANCA.md` (0 critical, 1 high gated, 6 medium of which 4 fixed, 8 low) | 0 CSP violations across all screens |
| 5.6 Usability | `docs/TESTE_USABILIDADE.md`: 5 profiles, 12 tasks, fictional cards, safety probes | — |
| 5.7 Store preparation | Icon, splash, privacy manifest, draft screenshots, PT-BR listing, privacy/age/medical analysis; `loja/LOJA_CHECKLIST.md` | axe-core: 0 WCAG 2 A/AA violations on 12 screens |
| 5.8 Pharmacy | Providers maintained; six-condition activation gate; monetisation off | Pipeline tests 36/36 |

## Physical-device tests NOT yet performed

**None of these has been done.** All need a real phone. Checklist with expected results: `docs/TESTE_APARELHO.md`.

| Group | Tests | Needs |
|---|---|---|
| Install | Xcode free signing, Developer Mode, 7-day refresh (I1–I3); Android install (A1–A2) | iPhone + Mac (or the Windows path); Android phone |
| Reminders | App closed, locked, terminated; restart; airplane mode; permission denied then enabled; Focus/DND; time-zone change; DST; temporary end; archive/delete; schedule change; early dose; several profiles; more than 64 on iOS; continuity notice (A3–A13, I2–I6, N1–N8) | Phone, several days |
| App lock | Face ID / fingerprint / PIN, cancel behaviour (A14, I5, C4) | Phone with biometrics |
| Camera | Real box scanning (A16) | Phone + medicine box |
| Encryption | Migration, restart, update over install, cancelled biometric prompt, portable backup, iCloud restore, Android clear data, delete-all (C1–C8) | Test build with `CRIPTOGRAFIA_NATIVA='teste'`, fictional data |
| Data | Backup → reinstall → restore (A17); clear data (A18); update keeps data (I12) | Phone |
| Accessibility | VoiceOver / TalkBack, Dynamic Type / large text | Phone |
| Workflows | `ios-sem-assinatura.yml`, `android-debug.yml` | Repository pushed to GitHub |
| Xcode | Privacy manifest in the target, privacy report on archive | Mac |

## Decisions

| Decision | Status |
|---|---|
| Android cloud backup off | ✅ Approved by the advisor |
| Reminders: individual notifications + rolling window (replaces repeating) | ✅ Implemented as the advisor asked |
| App lock opt-in | ✅ Approved |
| Encrypted storage off until device-tested | ✅ Accepted for development; **must be on before real-user beta** |
| Capacitor 8 pinned (plugin compatibility) | ✅ Verified: official plugins updated 12/2026; community plugins 02/2026 and 09/2026 (security report L7) |
| **Open:** iOS key accessibility `whenUnlocked` (survives encrypted device backups) vs `whenUnlockedThisDeviceOnly` (stronger, data lost on phone change) | Your call (`docs/CRIPTOGRAFIA.md` §2) |
| **Open:** native catalogue bundled (about 45 MB app) vs downloaded in the app | Recommendation: bundled for the beta (`docs/OFFLINE.md`) |
| **Open:** support e-mail or page for the store listing | Yours to choose |

## Outstanding blockers

| Blocker | Owner |
|---|---|
| **Which computer is available (Mac or Windows only)**: decides the iPhone install path | You |
| Physical-device testing (list above) | You, with the guides |
| Regulatory legal review (REGULACAO §3, 12 questions incl. ANVISA SaMD) | Lawyer |
| LGPD review and privacy policy sign-off | Data-protection lawyer |
| Awin / Lomadee and per-pharmacy approvals; activation gate | You |
| Apple Developer ($99/year) and Google Play ($25): only for TestFlight / store | Your approval, later |
| Independent security review (this audit is a self-audit) | Advisor or another reviewer |

## Known limitations

- Encrypted storage exists but is off (security report H1). The web version has no app-level encryption.
- Reminders stop after the rolling window if the app isn't opened (iPhone: 14 days at most, fewer with many dose
  times). The continuity notice warns before.
- Notifications are never guaranteed (Focus, battery saver, OS behaviour).
- Native catalogue updates arrive with app updates.
- `tar` advisory in the Capacitor command-line tool (developer-only, Low).
- The store screenshots are drafts from the web build.
