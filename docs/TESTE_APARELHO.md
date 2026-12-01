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

## Real-world validation (beyond the checklist)

- 2–4 weeks of daily use by 3–5 people with real recurring treatments (see `docs/TESTE_USABILIDADE.md`).
- Compare the stock shown with a physical pill count every week. Any difference is a bug report.
- Log every missed or late reminder with phone model, OS version and battery settings.
