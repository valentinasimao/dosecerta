# Native app (Android first, iOS-compatible): build, behaviour and limits

**Status (V0.4.4):**

- The Android and iOS projects are generated and committed (`android/`, `ios/`), Capacitor 8.
- Native reminders, the app lock and permission handling are implemented and unit-tested.
- **Not built into an APK/IPA here, and not tested on a physical device.** This workspace cannot reach the Android
  SDK, Google Maven or Gradle servers. The build has to run on a computer with Android Studio (free).
- Nothing has been published, and no developer account is needed for any step below.

## What the native app adds

| Feature | How | Where |
|---|---|---|
| Reminders with the app closed | Local notifications held by the phone (no server, works offline) | `src/lib/native/schedule.ts` (plan, tested), `src/lib/native/notifications.ts` (plugin) |
| Rescheduling after treatment changes | Every data change (1.5 s debounce) cancels and re-creates all DoseCerta notifications | `startNativeReminders` |
| Device restart | The plugin restores pending notifications on `BOOT_COMPLETED` / `LOCKED_BOOT_COMPLETED` (declared in its manifest) | `@capacitor/local-notifications` |
| Time-zone / clock changes | Times are planned as local wall-clock times. Repeating notifications follow the device clock; one-shots are rebuilt every time the app returns to the foreground (`resume`). | `startNativeReminders` |
| Permissions | Android 13+ `POST_NOTIFICATIONS` and iOS permission prompts on request; a "denied" state with instructions; Android 12+ exact-alarm check with a button to the system setting | Alertas → "Lembretes no aparelho" |
| iOS 64-notification limit | Plan capped at 60 (repeating first, nearest one-shots next). The screen warns when doses were left for the next sync. | `LIMITS` |
| Private notifications | No medicine name by default. Android channel visibility is private (hidden on the lock screen unless the person changes it). | `planNotifications`, `createChannel` |
| Optional app lock | Biometrics or device PIN when opening, and after 60 s in the background. A screen gate, **not** encryption. | `src/lib/native/lock.ts`, Alertas |
| Offline medication management | Same local-first data as the PWA (IndexedDB inside the app's WebView) | — |
| Barcode scanning | Camera permission declared (Android `CAMERA`, iOS `NSCameraUsageDescription`); uses the same in-app scanner | — |
| Health data kept out of Google backups | `allowBackup=false` + `data_extraction_rules.xml` | **Decision to confirm** (below) |

### How reminders are planned

- **Continuous treatment, already started:** one *repeating* notification per time, or per time and weekday. It keeps
  working even if the app is never opened again. Limitation: a repeating reminder can't skip one day, so it still
  rings if that dose was marked early. The text says "Se já tomou, ignore".
- **Temporary treatment or future start:**
  - *one-shot* notifications for each dose in the next 14 days, refreshed whenever the app opens or data changes;
  - doses already marked aren't scheduled;
  - nothing is scheduled after the end date.
- The planner only mirrors the person's schedule. It never states or changes a dose, and gives no instructions about
  missed doses.

## Build for Android (free)

> V0.5: the step-by-step guides are **docs/GUIA_IPHONE.md** (start here; iPhone first) and **docs/GUIA_ANDROID.md**. The sections below are the short technical version.


Requirements:

- [Android Studio](https://developer.android.com/studio), which includes the SDK and JDK 21;
- Node 22+;
- an Android phone with *Developer options → USB debugging*, or an emulator.

```bash
npm ci
npm run build          # web app → dist/
npx cap sync android   # copies dist/ and plugins into android/
npx cap open android   # opens Android Studio
```

In Android Studio, select your phone and press **Run ▶**. This installs a debug build.

For an APK file to share for testing (sideloading): **Build → Build App Bundle(s)/APK(s) → Build APK(s)**. The result
is `android/app/build/outputs/apk/debug/app-debug.apk`. The phone must allow "install unknown apps". No Google Play
account is needed for this. Publishing on Google Play needs the developer account ($25 once); **not done**.

## Build for iPhone (needs a Mac; free for your own device)

Requirements: a Mac with Xcode 26+ and an Apple ID (free).

```bash
npm ci && npm run build
npx cap sync ios
npx cap open ios        # opens Xcode
```

In Xcode:

1. Go to **Signing & Capabilities** and set **Team** to your Apple ID ("Personal Team").
2. Make the bundle id unique if Xcode asks, e.g. `br.com.dosecerta.app.dev`.
3. Connect the iPhone, select it, and press **Run**.
4. On the iPhone, go to *Settings → General → VPN & Device Management* and trust the developer.

With a free Apple ID the app expires after **7 days** and must be run again from Xcode. TestFlight and the App Store
need the Apple Developer Program ($99/year); **not paid**.

## Decisions that need your approval

1. **Android cloud backup off.**
   - Benefit: health data doesn't go to Google Drive device backups, which are not end-to-end encrypted unless the
     user set a screen lock.
   - Cost: on a new phone, data comes back only from DoseCerta's own encrypted backup.
   - Alternative: allow backup and accept it.
2. **Repeating reminders still ring after an early "tomei".** The alternative (one-shots only) skips taken doses, but
   **stops reminding** if the app isn't opened for about a week on iPhone, because of the 64 limit. Reliability was
   chosen; this can change after real-user testing.
3. **App lock off by default.** It's opt-in so a caregiver or an older patient isn't blocked at dose time.
4. **Database encryption in the native app** (SEGURANCA.md) is designed but not switched on. It is risky to enable
   without device testing, because a lost Keystore key means lost data.

## Not done / blocked

- APK/IPA build and **any physical-device testing** (see `docs/TESTE_APARELHO.md`).
- Native barcode scanner plugin (the WebView scanner is used; a native ML Kit scanner is a V0.5 improvement).
- App icons and splash screens for the stores (template icons are in the projects).
- Store listings, privacy labels, Play "Health apps" declaration. Publishing is out of scope until approved.
