# Native reminders: design, scenarios and limits (V0.5)

**Short version:**

- Every dose time is scheduled on the phone as an **individual notification** inside a **rolling window**:
  - iPhone: the next 14 days, at most 59 dose slots plus 1 continuity notice;
  - Android: the next 30 days, at most 299 plus 1.
- Confirming a dose removes its reminder.
- When the window is about to run out, the phone shows a notice asking the person to open DoseCerta.
- **Notifications are never guaranteed to arrive.** The app says so.

## Why not repeating notifications (the V0.4 approach)

| | Repeating (V0.4) | Individual + rolling window (V0.5) |
|---|---|---|
| Dose confirmed early | **Still rings**: risk of taking a dose twice | Reminder removed at the next sync (about 1.5 s after confirming) |
| App never reopened | Keeps ringing forever | Stops after the window. The **continuity notice** warns up to 24 h before |
| Weekdays, start/end dates | Needs per-weekday entries; can't start or end on a date | Exact: only real dose times are scheduled |
| iOS 64 limit | 1 per time (or per time × weekday) | 1 per **time slot** (medicines at the same minute share one); nearest first |

The advisor flagged the duplicate-dose risk. A reminder that can't be withdrawn after "tomei" was judged worse than
needing to open the app every couple of weeks, especially since the continuity notice makes the window end visible.

## How the window is replenished

The plan is rebuilt, cancelling DoseCerta's pending notifications and scheduling the new set:

- when the app starts;
- when it returns to the foreground (`resume`);
- 1.5 s after any change to treatments or doses;
- after the notification permission changes (it is read again on every sync).

**If the app isn't opened:**

- reminders continue until the last scheduled slot (`coveredUntil`, shown in Alertas as "programados até …");
- the continuity notice arrives before that;
- after it, nothing more rings until the app is opened.

On an iPhone with many medicines (e.g. 12 different dose times a day), 59 slots cover only about 5 days. Alertas shows
the exact end date.

## Scenario table

"Unit" means it is checked by automated tests (`src/lib/native/schedule.test.ts`). "Device" means it needs
`docs/TESTE_APARELHO.md` on a real phone; **none of those has been done yet.**

| Scenario | Expected behaviour | Mechanism | Verified |
|---|---|---|---|
| App closed (in background) | Rings at the time | Notifications are held by the OS, not the app | Device (pending) |
| Phone locked | Rings. With default privacy, text has no medicine name. Android channel visibility is "private". | OS + neutral text | Unit (text); Device (pending) |
| App terminated (swiped away) | Rings: pending notifications don't depend on the app process | OS | Device (pending) |
| Phone restarted | Rings. Android: the plugin restores pending notifications on `BOOT_COMPLETED`. iOS keeps pending requests across restarts. | Plugin / OS | Device (pending) |
| No internet | Rings: everything is local | No network used | Device (pending) |
| Permission denied | Nothing scheduled. **Home and Alertas say so**, with instructions | `checkPermissions` on every sync | Device (pending) |
| Permission enabled later in Settings | Scheduled on the next return to the app (`resume`) | Sync on resume | Device (pending) |
| Focus / Do Not Disturb | **May be silenced**, by the person's choice. DoseCerta doesn't use "critical alerts" or bypass Focus. The app says delivery isn't guaranteed. | OS | Device (pending) |
| Time-zone change | Times stay at the registered local hour after the app is next opened (rebuilt on resume). Before reopening, already-scheduled notifications keep their original absolute instant. | Wall-clock planning + resume sync | Unit (local times); Device (pending) |
| Daylight-saving change | Each notification is at the registered local hour and minute on its own day. A time inside a "spring forward" gap (e.g. 02:30) is moved by the OS/JS to the next valid time. Brazil has had no DST since 2019. | Local `Date(y, m, d, h, min)` per day | Unit (whole suite passes in Madrid, New York, São Paulo and Tokyo zones: `npm run test:tz`) |
| Temporary treatment ends | Nothing scheduled after the end date; no continuity notice if nothing continues | Planner | Unit |
| Medication archived or deleted | Its reminders are removed at the next sync | Rebuild from active treatments | Unit (planner); Device (pending) |
| Schedule changed | Old times removed, new ones scheduled | Rebuild + stable slot ids | Unit; Device (pending) |
| Dose recorded early | Its reminder is removed. Other medicines in the same slot keep theirs, with updated text. | Logged doses excluded | Unit |
| Several family profiles | One notification per time slot. With names on, each medicine shows its profile nickname. | `slotText` | Unit |
| More than 64 pending on iOS | Never more than 60 (59 doses + continuity). Nearest first. The rest is deferred, never silently: Alertas shows the count and the end date, and the continuity notice warns. | `LIMITS.ios`, `deferred`, `coveredUntil` | Unit |

## Wording

| Setting | Title | Body |
|---|---|---|
| Default (private) | DoseCerta | "Você tem um lembrete de tratamento (08:00). Confira seu registro no DoseCerta." |
| Several medicines at once | DoseCerta | "Você tem 2 lembretes de tratamento (08:00). Confira seu registro no DoseCerta." |
| Names on (opt-in) | Lembrete das 08:00 | "Losartana 50 mg, Metformina (Mãe). Confira no DoseCerta se já foi registrado." |
| Continuity | DoseCerta | "Os lembretes programados neste aparelho estão terminando. Abra o DoseCerta para programar os próximos." |

The wording never says "tome", never states an amount, and never mentions compensating a missed dose. A test enforces
this.

## Known limits

- iOS has no reliable way to run DoseCerta code in the background to refresh the window without the person opening
  the app. (Background App Refresh exists but is opportunistic and not guaranteed.) Hence the continuity notice.
- A notification for a dose confirmed **in another app instance or on another device** isn't withdrawn. There's no
  sync until V0.6.
- If the person confirms a dose with the phone in airplane mode, removal works (it's local). If the app is killed
  within 1.5 s of confirming, the reminder may still ring once. It's removed on the next open.
