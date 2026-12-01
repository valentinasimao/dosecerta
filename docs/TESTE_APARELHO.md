# Physical-device test checklist

Nothing below has been done yet. It needs a real phone. Record the result, phone model and OS version for each line.
"Pass" means seen on the device, not inferred.

Use a test profile with made-up medicines. Set times 2–3 minutes ahead to avoid waiting.

## Android (debug build from Android Studio)

| # | Test | Expected | Result |
|---|---|---|---|
| A1 | First open | Loading screen briefly, then Início. No crash. | |
| A2 | Alertas → "Permitir notificações" (Android 13+) | System prompt; after allowing: "N lembrete(s) programado(s)" | |
| A3 | Add a continuous medicine for 2 min from now, **close the app (swipe away)** | Notification rings on time, with no medicine name | |
| A4 | Same, phone **locked** | Rings; lock-screen text hidden (private channel) | |
| A5 | Change the time of that medicine to 3 min from now | Old time doesn't ring; new time rings | |
| A6 | **Restart the phone**, don't open the app | Next reminder still rings | |
| A7 | Temporary treatment ending tomorrow | Rings today/tomorrow, **not** the day after | |
| A8 | Future start date next week | Nothing rings before the start | |
| A9 | Settings → Apps → DoseCerta → Notifications **off**, open the app | Alertas shows "desativadas" with instructions | |
| A10 | Android 12+: Settings → "Alarms & reminders" off | Warning with "Abrir configuração"; reminders may be late | |
| A11 | Change the time zone (Settings → Date & time), open the app | Reminders at the same local times in the new zone | |
| A12 | Battery saver / Doze overnight | Morning reminder rings (note any delay in minutes) | |
| A13 | Tap a notification | Opens that medicine's page | |
| A14 | Turn on the app lock, leave for 2 min, return | Asks for biometrics/PIN; cancel keeps it locked | |
| A15 | Airplane mode: mark doses, add stock, search the catalogue (after one online search) | All works offline | |
| A16 | Escanear a real box | Camera permission prompt; code read; official presentation shown | |
| A17 | Seus dados → encrypted backup → uninstall → reinstall → restore | All data back; wrong password refused | |
| A18 | Settings → Apps → DoseCerta → Storage → Clear data | App starts empty, no crash (data only from backup) | |

## iPhone (Xcode, free Apple ID)

| # | Test | Expected | Result |
|---|---|---|---|
| I1 | Permission prompt at Alertas | iOS prompt; then the count is shown | |
| I2 | A3–A8 equivalents with the app closed | Ring on time; private text | |
| I3 | **More than 60 doses** in 14 days (e.g. 5 medicines × 4 times + a temporary one) | Warning about remaining doses; the nearest ones ring | |
| I4 | Focus / Do Not Disturb on | Behaves per the person's Focus settings (no "critical alerts" used) | |
| I5 | Face ID lock (needs the NSFaceIDUsageDescription prompt) | Prompt text in Portuguese; passcode fallback works | |
| I6 | Leave the app unopened 7 days with a temporary treatment | Note whether reminders stopped (expected only for one-shots beyond the horizon) | |
| I7 | iOS PWA (Safari → Add to Home Screen), for comparison | In-app reminders only while open; calendar .ics alarms work | |

## Notifications (V0.5 rolling window): see docs/NOTIFICACOES.md for the expected behaviour

| # | Test | Expected | Result |
|---|---|---|---|
| N1 | Reminder 2 min ahead, then **mark the dose before it rings** | Doesn't ring | |
| N2 | Two medicines at the same time; mark only one | One notification for the other remains, with updated text | |
| N3 | Default privacy: lock screen shows | "Você tem um lembrete de tratamento (hh:mm)…", no medicine name | |
| N4 | Alertas shows "programados até …"; on iPhone with more than 12 dose times a day it shows the deferred count | Matches | |
| N5 | Don't open the app until the window ends (or set many dose times to make it short) | Continuity notice arrives before the last reminder | |
| N6 | Daylight-saving change (if your region has it): reminder the day after | Same local time | |
| N7 | Airplane mode all day | Reminders still ring | |
| N8 | Permission off → home shows the warning; turn on in Settings → return to app | Warning disappears; reminders scheduled | |
| N9 | (V0.5.1 audit HIGH-01) Open and close the app several times without changing anything; then confirm one dose | Reminders for other doses still ring at their times (incremental sync didn't remove them) | |
| N10 | (HIGH-01) Restart the phone, open the app, check Alertas | Count shows "(conferido)" with ✅; no "não estão programados" warning | |

## Saving files in the native app (V0.5.1)

| # | Test | Expected | Result |
|---|---|---|---|
| S1 | Seus dados → Criar backup → share sheet → **Salvar em Arquivos** | File appears in Arquivos; app shows "Backup criado e verificado"; "Último backup" updated | |
| S2 | Same, but **close** the share sheet without choosing | App says nothing was saved; "Último backup" **not** updated; the reminder to back up stays | |
| S3 | Restore: Escolher arquivo → pick the file from Arquivos → password | Summary shown; restore works | |
| S4 | Alertas → Adicionar lembretes ao calendário → share sheet → Calendário (or save, then open in Arquivos) | Events added with private titles | |
| S5 | Home with reminders scheduled | Shows "Lembretes programados até …"; within 3 days of the end, a warning | |
| S6 | (Audit V2) **Android**: Criar backup → share → **Google Drive** (and separately **Gmail**) → complete the upload/send | The file arrives complete in Drive/Gmail (temporary file is kept 2 min for the receiving app) | |
| S7 | (Audit V1) **Android**: share → open Drive → **cancel inside Drive** | Note what the app says (expected limitation: it may say "entregue"; the message asks you to check the destination) | |

## Encryption (only in a test build with `CRIPTOGRAFIA_NATIVA = 'teste'`, fictional data)

| # | Test | Expected | Result |
|---|---|---|---|
| C1 | Seus dados → "Criptografar dados (teste)" | Success message; data unchanged | |
| C2 | Restart the phone, open the app | Data opens normally | |
| C3 | Install a new build over it (Xcode Run / new APK) | Data still there | |
| C4 | Turn on the app lock and **cancel** Face ID several times | Stays locked; after unlocking, data intact | |
| C5 | Make a password backup; restore it on another phone (or after deleting the app) | Opens with the password, without the old phone's key | |
| C6 | iPhone: encrypted iCloud/Finder backup → restore to the same phone | Data opens (key travels in the encrypted backup) | |
| C7 | Android: Settings → Apps → DoseCerta → Clear data | App starts empty; restoring the backup works | |
| C8 | "Apagar todos os dados" | App starts empty; no error on the next open | |

## Real-world validation (beyond the checklist)

- 2–4 weeks of daily use by 3–5 people with real recurring treatments (see `docs/TESTE_USABILIDADE.md`).
- Compare the stock shown with a physical pill count every week. Any difference is a bug report.
- Log every missed or late reminder with phone model, OS version and battery settings.
