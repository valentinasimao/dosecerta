# Infrastructure, notifications and the native app

## 1. Backend options (free tiers, checked December 2026)

| | Free limits that matter | Fit for DoseCerta | Watch out |
|---|---|---|---|
| **GitHub Actions + Pages** (in use) | Standard runners are free for public repositories; Pages hosting is free | Catalogue refresh, offer feeds at deploy time, static site | Scheduled workflows are auto-disabled after 60 days without repository activity (re-enable in Actions). Everything published is public. |
| **Cloudflare Workers** | 100,000 requests/day; 10 ms CPU per request; KV 100k reads / 1k writes per day | A small API proxy for providers needing per-request calls (e.g. Lomadee search with a secret token), CEP-based lookups | 10 ms CPU is tight for heavy parsing; do feeds in Actions instead |
| **Supabase** | 2 active projects; 500 MB database per project; 500k Edge Function invocations/month; 50k MAU | Accounts, sync, family sharing (V0.4), with Postgres RLS | **Free projects pause after 1 week of inactivity**: fine for development, not for production |
| **Firebase** | Spark plan has free Firestore/Auth quotas; **Cloud Functions need the Blaze plan** (billing account) | Not chosen | Blaze requires a payment method, against the "no billing" rule |

**Recommendation:**

- Keep GitHub Pages + Actions for everything public.
- Add **Supabase** (free tier) only when accounts and sync start.
- Use **Cloudflare Workers** only if a provider needs live calls with a secret.

No billing information has been entered anywhere.

## 2. Reliable medication reminders

| Approach | How | Reliability when the app is closed | Cost / complexity |
|---|---|---|---|
| Today: in-app notifications + calendar (.ics) | Browser notifications while open; calendar alarms otherwise | Calendar: high. In-app: **only while the app is running**. The app never claims otherwise. | Free, done |
| A. Web Push (PWA) + server scheduler | Server stores each person's schedule and sends a push at dose time; iPhone supports Web Push only for Home-Screen-installed apps | Depends on server uptime and the network. Needs the schedule (health data) on a server, so it needs LGPD consent. | Server + scheduler (Supabase cron / Workers cron), push keys |
| B. **Native local notifications (Capacitor)** | The phone schedules the alarms itself, without a server or network | **Highest**: works offline with the app closed | Free to build; publishing needs Apple's $99/year and Google's one-time $25 |

**Recommendation: B (Capacitor local notifications)** for dose reminders: no health data leaves the phone, and it
works offline. Add A only for things that need a server (e.g. caregiver alerts).

**iOS constraint:** an app can keep at most **64 pending local notifications**. A repeating notification (e.g. daily
at 08:00) counts as one. DoseCerta will:

- schedule one *repeating* notification per dose time;
- use dated notifications only for temporary treatments near their end;
- re-schedule on every app open.

Android 12+ needs the `SCHEDULE_EXACT_ALARM` permission for exact times.

## 3. Capacitor plan (reuse the React/TypeScript app; no separate Swift app)

Already prepared:

- **`capacitor.config.json`**: appId `br.com.dosecerta.app`, webDir `dist`.
- **`src/lib/platform.ts`** detects browser / installed PWA / iOS / Android native. Screens ask it instead of checking
  browser APIs, so native implementations slot in at one place.
- Hash routing and relative paths already work inside a native WebView.

Steps when ready (free until store publication):

```bash
npm i @capacitor/core @capacitor/cli @capacitor/local-notifications @capacitor/preferences
npx cap add ios        # needs a Mac with Xcode (free) to build and run on your own iPhone
npx cap add android    # Android Studio (free)
npm run build && npx cap sync
```

| Capability | Plugin / approach | Notes |
|---|---|---|
| Scheduled local notifications | `@capacitor/local-notifications` | Repeating per dose time; 64-pending limit on iOS |
| Push (caregivers, later) | `@capacitor/push-notifications` | Needs a server + APNs/FCM keys |
| Barcode scanning | Native ML Kit / AVFoundation scanner plugin (community) | Faster and more reliable than in-browser ZXing |
| Secure storage | Keychain/Keystore-backed secure storage plugin, for keys; SQLite or Preferences for data | Encrypt the local database key in Keychain |
| Face ID / Touch ID | Biometric auth plugin | Optional app lock |
| Offline | Already offline-first | The catalogue index can be bundled in the app |
| Sync (later) | Supabase JS client | Same data model as `supabase/migrations` |

**Testing on a physical iPhone without paying:** with a free Apple ID, Xcode can install the app on your own device
for development. The install expires after 7 days and must be re-installed. App Store distribution and TestFlight
need the paid membership ($99/year). Google Play needs a one-time $25 registration; Android APKs can be sideloaded for
testing for free.

**Store requirements to plan for:**

- privacy policy;
- App Store privacy labels (health data);
- medical disclaimer ("não substitui orientação profissional");
- data deletion inside the app;
- for Google Play, a Health apps declaration.

## Sources

- GitHub Actions billing (public repos free): https://docs.github.com/en/billing/managing-billing-for-github-actions/about-billing-for-github-actions · 60-day auto-disable: https://docs.github.com/en/actions/how-tos/manage-workflow-runs/disable-and-enable-workflows
- Cloudflare Workers limits/pricing: https://developers.cloudflare.com/workers/platform/limits · https://developers.cloudflare.com/workers/platform/pricing/
- Supabase pricing and pausing: https://supabase.com/pricing · https://supabase.com/kb/faqs/platform/free-project-pausing · https://supabase.com/docs/guides/platform/billing-on-supabase
- Firebase plans (Cloud Functions need Blaze): https://firebase.google.com/docs/projects/billing/firebase-pricing-plans
- Capacitor Local Notifications: https://capacitorjs.com/docs/apis/local-notifications · iOS 64 pending notifications (Apple engineer): https://developer.apple.com/forums/thread/811171
- Apple Developer Program fee: https://developer.apple.com/programs/whats-included/?product=WM · Google Play $25: https://www.choicely.com/tutorials/how-much-does-it-cost-to-publish-an-app
