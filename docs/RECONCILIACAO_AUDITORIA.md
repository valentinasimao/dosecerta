# Reconciliation with the independent source-code audit (V0.5.1)

Date: 02/12/2026. Base reviewed: tag `v0.5.1-dev` (commit `680a38f`). Corrected version: tag `v0.5.1-rc1`.

**Method:**

1. Each finding was checked against the source code at `v0.5.1-dev`.
2. A regression test was written that reproduces the defect, then run **against the unfixed code**. Every test
   failed there; the logs are in `resultados/antes_correcao*.txt` in the review package.
3. The code was corrected.
4. Each finding's tests were run **on their own** (`npx vitest run -t "<ID>"`) and their results recorded
   separately (`resultados/depois_<ID>.txt`).
5. The full suite was run afterwards. Its pass result is not used as evidence for any single finding.

All five findings were **confirmed**. None was rejected.

## Summary

| Finding | Verdict | Regression tests | Before fix | After fix |
|---|---|---|---|---|
| HIGH-01 notification reconciliation | Confirmed, resolved (device check still pending) | `HIGH-01a`…`HIGH-01h` (notifications.test.ts) | 8/8 fail | 8/8 pass |
| HIGH-02 encrypted write failures shown as saved | Confirmed, resolved | `HIGH-02a`…`HIGH-02d` (auditoria.test.ts) | 02a fails; 02b passed trivially; 02c and 02d added after the fix | 4/4 pass |
| HIGH-03 marker failures break recovery | Confirmed, resolved | `HIGH-03a`…`HIGH-03e` (auditoria.test.ts) | 03a and 03b fail; 03c–03e added after the fix | 5/5 pass |
| MEDIUM-01 `btoa(String.fromCharCode(...u))` | Confirmed, resolved | `MEDIUM-01a`…`MEDIUM-01c` (auditoria.test.ts) | 01a and 01b fail (`RangeError: Maximum call stack size exceeded`) | 3/3 pass |
| MEDIUM-02 legacy dose undo restores the current dose | Confirmed, resolved | `MEDIUM-02a`, `MEDIUM-02b` (auditoria.test.ts), plus a rewritten stock test and a browser check | 2/2 fail | 2/2 pass; browser check 4/4 |

---

## HIGH-01: incremental notification reconciliation and partial scheduling failures

**1. Verdict:** Confirmed. Resolved in code; a physical-device check is still pending.

**2. Evidence (`v0.5.1-dev`, `src/lib/native/notifications.ts`, `syncNativeReminders`):**

- Every sync cancelled **all** pending notifications, then scheduled the whole plan again. It was not incremental.
- `LocalNotifications.schedule()` was called once. If it threw partway through (the Android plugin schedules one
  notification at a time in a loop), the `catch` set only `{error, staleRisk: true}`.
  - The previous `scheduled` and `coveredUntil` values were **kept**, so the screen went on showing coverage from an
    earlier sync.
- After a successful call, `scheduled` and `coveredUntil` came from the **plan**. They were never read back from the
  phone. A notification the system refused without raising an error was invisible to the app.

Tests run against the old code (`resultados/antes_correcao_HIGH-01.txt`):

- A sync with nothing changed cancelled all 31 reminders.
- A failed sync kept the old coverage date (`'2026-12-16T19:00:00.000Z'`).
- A partial failure reported 0 instead of 10.

**3. Correction:**

- **Signature.** Each notification carries `extra.sig`, a hash of its kind, title, body and time.
- **Incremental cancel.** Only pending notifications that are no longer planned, or whose signature differs, are
  cancelled. The pending list is then checked again (one retry). If any remain, nothing is added and `staleRisk` is
  shown, as before.
- **Incremental schedule.** Only notifications that are missing are scheduled. If `schedule()` throws, the error is
  kept and the read-back below decides what is real.
- **Verification.** The pending list is read back from the phone, and `verifyAgainstPending(plan, pending)` (a pure,
  tested function) computes:
  - `scheduled`: planned dose reminders actually pending with the right content and time;
  - `missing` and `firstGap`: planned dose reminders that are not pending, and the time of the first one;
  - `coveredUntil`: the last dose time covered **with no gap from now**. It is undefined if the first dose is
    missing;
  - `unexpected`: pending reminders that are not in the plan. Any of these sets `staleRisk`.
- **No stale coverage.** On an exception, `coveredUntil` is cleared and `scheduled` is set to 0. Coverage from an
  earlier sync is never kept.
- **Screens.**
  - Home: if reminders are missing, it says "Alguns lembretes não puderam ser programados… A partir de {data} pode
    não aparecer aviso".
  - Alertas: shows the missing count and the first gap. Its count line now says "(conferido)", and ⚠️ replaces ✅
    when something is missing.
- **Fallback.** If a platform returns no `extra`, matching falls back to id + title + body. Both official plugins
  return `extra`: on iOS it comes from `cap_extra` in `LocalNotificationsHandler.swift`, on Android from
  `jsNotification.put("extra", …)` in `LocalNotification.kt`.

**4. Regression tests** (`src/lib/native/notifications.test.ts`). The simulated notification centre returns id,
title, body and extra, like the real plugins. It can fail partway through `schedule()`, silently drop a
notification, or throw on `getPending`.

| Test | What it checks |
|---|---|
| HIGH-01a | A second sync with nothing changed cancels nothing and schedules nothing |
| HIGH-01b | Confirming one dose cancels only that reminder; all others stay |
| HIGH-01c | A pending reminder with the same id but old content is replaced |
| HIGH-01d | Partial failure (10 of 31 stored): `scheduled = 10`, `coveredUntil` = 10th dose, `firstGap` = 11th dose; error notice shown |
| HIGH-01e | The next successful sync schedules only the 21 missing notifications and clears the gap |
| HIGH-01f | A reminder silently refused by the system is detected by the read-back |
| HIGH-01g | After a failed sync, the earlier coverage is cleared |
| HIGH-01h | Displayed coverage equals what is actually pending; title + body fallback |

**5. Result:**

- Before the fix: 8 failed.
- After the fix: 8 passed (`resultados/depois_HIGH-01.txt`).
- The five existing notification tests still pass.

**6. Limitations:**

- Only checked against a simulated centre. Real iOS and Android behaviour (limits, `getPending` contents after a
  reboot, Doze) still needs the device tests in `TESTE_APARELHO.md` (sections N1–N10).
- Verification reads back what the system says is pending. It cannot prove delivery: the person can silence
  notifications, use Focus modes or force-stop the app.
- On Android, after a restart, the plugin restores alarms from its own storage. Whether `getPending` returns `extra`
  for them has not been tested on a device. If not, the title + body fallback applies.

---

## HIGH-02: encrypted storage write failures treated as successful saves

**1. Verdict:** Confirmed. Resolved.

**2. Evidence (`v0.5.1-dev`, `src/lib/store.ts`, `commit()`):**

```ts
const mirror = !codecActive()
let lsOk = true
try { if (mirror) { … } localStorage.setItem(REV_KEY, …) } catch { lsOk = mirror ? false : true }
if (idbReady) writeSnapshot(…).then((ok) => { if (!ok && !lsOk) setIssue({ kind: 'save-failed' }) … })
else if (!lsOk) …
```

- With encryption on there is no localStorage mirror, but `lsOk` was always `true`. When the sealed IndexedDB write,
  the **only** copy, failed (`ok === false`), `!ok && !lsOk` was false and nothing was shown.
- If IndexedDB never became usable (`idbReady === false`) while encryption was on, **nothing** was saved and nothing
  was shown.

**3. Correction:**

- A localStorage failure now sets `lsOk = false`.
- A new value, `mirrorSaved = mirror && lsOk`, counts the localStorage copy only when it really holds the data,
  which means encryption is off.
- A failed `writeSnapshot` raises `save-failed` unless `mirrorSaved` is true.
- With encryption on and `idbReady === false`, `save-failed` is raised immediately.
- The existing banner tells the person that the change wasn't saved.

**4. Regression tests** (`src/lib/auditoria.test.ts`):

| Test | What it checks |
|---|---|
| HIGH-02a | A failing encrypted write raises `save-failed` |
| HIGH-02b | The next successful encrypted write clears the warning |
| HIGH-02c | Encryption on, IndexedDB unusable at start-up: a change raises `save-failed` |
| HIGH-02d | Without encryption, a failed IndexedDB write with a good localStorage copy is **not** reported, and the copy holds the new value |

**5. Result:**

- Before the fix: HIGH-02a failed (`expected undefined to be 'save-failed'`). HIGH-02b passed, because there was no
  warning to clear.
- After the fix: 4 of 4 pass (`resultados/depois_HIGH-02.txt`).

**6. Limitations:**

- The warning appears after the write fails, which may be a moment after the change. The change stays in memory, so
  the next successful save persists it.
- If the app is closed before then, the change is lost. The person has been told it was not saved.

---

## HIGH-03: migration marker failures compromising data recovery

**1. Verdict:** Confirmed. Resolved.

**2. Evidence (`v0.5.1-dev`, `src/lib/native/vault.ts`):**

- `safeSet(MARKER, …)` swallowed every error and checked nothing. It was used at lines 150 (first installation), 174
  (`migrando`), 195 (`ativo`) and 215 (`startOverWithNewKey`).
- At line 195, `safeSet('ativo')` was followed immediately by `finishCleanup()`, which **deletes the plaintext**
  (`v1` and the localStorage mirror).
- If that write had failed, `bootVault` on the next start found no marker and returned `'desligado'`. The sealed
  data then became unreachable: the app started empty.

Tests run against the old code:

- HIGH-03a: `expected undefined to be 'Clexane 40 mg'`, meaning the data was lost after a restart.
- HIGH-03b: `expected 'desligado' to be 'ativo'`.

**3. Correction:**

- **Two marker copies.** The marker is written to localStorage **and** to IndexedDB (`estado/cofre-meta`, next to
  the sealed snapshot). `writeMarker` reads each copy back and returns `true` only if at least one copy verified.
- **Safe precedence.** When the copies disagree, `'ativo'` wins, because it is only ever written after the sealed
  data was verified. A copy that failed to write is removed, so it can't hold an older value.
- **Migration.**
  - The `migrando` marker must be verified before the sealed write.
  - The `ativo` marker must be verified **before any plaintext is deleted**. If it can't be, the migration aborts:
    the codec is reset, the sealed copy is removed, and the plaintext stays in use.
  - `fail()` now also resets the codec.
- **First installation.** Encryption is switched on only after the marker is verified.
- **Recovery at start-up when both copies are missing.** `bootVault` decides from the data itself:
  - sealed data only, no plaintext: treated as encrypted, and the marker is repaired;
  - sealed data newer than leftover plaintext (higher `rev`): treated as encrypted, and the stale plaintext is
    removed;
  - otherwise (an interrupted migration, or unclear): the plaintext stays in use. The sealed snapshot is **kept** as
    a sealed recovery copy (`cofre-sem-marcador`, listed in "Seus dados") rather than deleted on a guess.
- `deleteVaultKey` and `startOverWithNewKey` use the same two-copy marker.

**4. Regression tests** (`src/lib/auditoria.test.ts`):

| Test | What it checks |
|---|---|
| HIGH-03a | The localStorage marker write fails: the data still opens after a restart |
| HIGH-03b | Sealed data, no plaintext, no marker: detected as encrypted, and the data opens |
| HIGH-03c | **Neither** marker copy can be written: migration refused, codec off, plaintext kept and opens after a restart |
| HIGH-03d | No marker, sealed data newer than leftover plaintext: the newer sealed data is used and the stale plaintext removed |
| HIGH-03e | No marker, interrupted migration: plaintext used, and the sealed snapshot kept as a sealed recovery copy |

**5. Result:**

- Before the fix: 03a and 03b failed.
- After the fix: 5 of 5 pass (`resultados/depois_HIGH-03.txt`).
- The 14 existing vault tests still pass.

**6. Limitations:**

- Failures were simulated with a localStorage `setItem` that throws and an IndexedDB `put` that fails. The real
  behaviour of WKWebView and Android WebView under storage pressure has not been tested on a device.
- If the operating system wipes IndexedDB but keeps the Keychain, the sealed data is gone in any case. Only a
  DoseCerta backup protects against that.
- Encryption stays **off** by default (see V4 below).

---

## MEDIUM-01: large byte-array conversion using `btoa(String.fromCharCode(...u))`

**1. Verdict:** Confirmed. Resolved.

**2. Evidence:**

- `src/lib/backup.ts:36` and `src/lib/native/vault.ts:44` both used `btoa(String.fromCharCode(...u))`.
- Spreading every byte as a separate argument throws `RangeError` once the data passes roughly 100–500 KB, depending
  on the engine. A large history or price record would make backups and encrypted saves fail.
- `backup.test.ts:38` used the same pattern.

**3. Correction:**

- New file `src/lib/b64.ts`:
  - `bytesToB64` converts in 32 KiB chunks (`String.fromCharCode.apply` on `subarray`);
  - `b64ToBytes` uses a plain loop.
- `backup.ts`, `vault.ts` and the backup test all use it.
- `grep -rn "fromCharCode(\.\.\." src` now returns nothing.

**4. Regression tests:**

| Test | What it checks |
|---|---|
| MEDIUM-01a | A password backup of about 3 MB round-trips |
| MEDIUM-01b | The encrypted storage codec round-trips about 3 MB |
| MEDIUM-01c | 5 MB covering every byte value: output identical to Node's reference encoder, decodes back exactly, and an empty input works |

**5. Result:**

- Before the fix: 01a and 01b failed with `RangeError: Maximum call stack size exceeded`.
- After the fix: 3 of 3 pass (`resultados/depois_MEDIUM-01.txt`).

**6. Limitations:**

- Memory use is still proportional to the data size: several copies exist during encryption.
- At realistic sizes (under 5 MB) this is fine. It has not been measured on a low-end phone.

---

## MEDIUM-02: incorrect inventory restoration for legacy dose records

**1. Verdict:** Confirmed. Resolved.

**2. Evidence (`v0.5.1-dev`, `src/lib/store.ts`, `undoAmount`):**

```ts
if (typeof log.deducted === 'number') return log.deducted
return med.dosePerTake   // legacy
```

- Logs from before V0.4 don't record how much was removed. Undo put back the **current** dose.
- This was wrong when the dose had changed since: 2 units put back for a dose of 1.
- It was also wrong when stock was 0 at the time, so nothing had been removed: units were created from nothing.
- The existing test "logs from before V0.4 … still undo with the current dose" **encoded the defect**. It expected
  10.

**3. Correction:**

- For a legacy taken log, `undoAmount` returns 0: the amount removed is unknown, so stock is not changed.
- `undoDose` still removes the mark. It writes a ledger entry `dose-desfeita` with `delta: 0, legado: true` and
  returns `'estoque-nao-alterado'`.
- The home and history screens show a notice: "Marcação desfeita. Esta dose foi registrada numa versão antiga do
  app… o estoque não foi alterado. Confira a quantidade em casa e, se precisar, corrija…"
- The app never changes the prescribed dose.
- V0.4+ logs are unchanged: undo puts back exactly `deducted`.

**4. Regression tests:**

| Test | What it checks |
|---|---|
| MEDIUM-02a | A legacy dose recorded when stock was 0: undo leaves stock at 0 |
| MEDIUM-02b | A legacy dose, prescription changed from 1 to 2: undo doesn't put back 2 |
| `stock.test.ts` (rewritten) | "…undo removes the mark but leaves stock unchanged and asks to check it": checks the return value, the stock, the removed log and the ledger entry |
| `stock.test.ts` (new) | "V0.4+ logs still report a normal undo" |
| `scripts/e2e_desfazer_legado.py` | In the built app in a browser: notice shown, stock unchanged, ledger entry with delta 0, notice can be dismissed |

**5. Result:**

- Before the fix: 2 of 2 failed (`expected 1 to be +0`, `expected 11 not to be 11`).
- After the fix: 2 of 2 pass; the stock tests 15 of 15; the browser check 4 of 4.

**6. Limitations:**

- For legacy records the correct amount can't be known. The person has to check the stock by hand.
- This only affects records made before V0.4. They expire under the two-year history limit.

---

## Additional verifications

### V1. Can cancelling the iOS share sheet be told apart from saving?

**iOS: yes.** Plugin source `node_modules/@capacitor/share/ios/Sources/SharePlugin/SharePlugin.swift`, lines 52–64:

- `completionWithItemsHandler` resolves only when `completed == true`;
- otherwise it rejects with `"Share canceled"`, which `saveFile` maps to `'cancelado'`;
- an `activityError` rejects as an error.

Limitation: `completed` means the chosen destination reported completion. "Salvar em Arquivos" has saved; Mail has
sent or queued. It does not prove that the file reached a cloud service. The success message now asks the person
to check that the file is there.

**Android: not reliably.** In `SharePlugin.java`, lines 76–86, the result is rejected only when it is
`RESULT_CANCELED` **and** the app was not stopped. Once a target app opens, the result resolves, even if the person
then cancels inside that app. On Android, `'compartilhado'` means only "handed to another app", and the message says
to check the destination.

Tests: `VERIF-share-ios`, and the existing cancel and error tests in `files.test.ts`.

### V2. Are temporary backup files deleted after sharing?

**Yes, with an Android change made in this round.**

- **iOS:** the file is deleted as soon as the sheet completes or is cancelled. The destination already has its own
  copy.
- **Android:** the plugin can resolve while the receiving app is still reading the shared file, so immediate
  deletion could break an upload. The file is now deleted after a two-minute grace period (`ANDROID_GRACE_MS`).
- **Both:** at every start-up, `cleanupExports()` removes any leftover `export-*` files. This covers the app being
  closed while the sheet was open.
- The files live in the app's private cache folder. The password backup is encrypted; the "exportar sem senha" file
  is not, and it already carries a warning.

Tests: `VERIF-tmp-android` and `VERIF-tmp-startup`, plus the existing deletion tests.

Limitation: the two-minute window is a choice, not measured. A device test should confirm that Drive and Gmail on
Android can read the file within it (`TESTE_APARELHO.md` S6 and S7).

### V3. Does the displayed coverage reflect the notifications actually scheduled?

- **Before this round: no.** It came from the plan, and a failed sync kept the old value.
- **Now: yes.** `scheduled`, `coveredUntil`, `missing` and `firstGap` are computed by `verifyAgainstPending` from
  `LocalNotifications.getPending()`, read after scheduling. Coverage stops at the first missing dose. See HIGH-01.
- This is confirmed against a simulated centre only; it has not been checked on a physical device.

### V4. Is encryption on by default on a fresh production installation?

**No.**

- `src/config/seguranca.ts`: `CRIPTOGRAFIA_NATIVA: 'desligada' | 'teste' = 'desligada'`.
- The only reader is `src/lib/native/vaultApp.ts`: `vaultOfferedHere = () => isNative() && CRIPTOGRAFIA_NATIVA === 'teste'`.
- With `'desligada'`, the switch isn't shown and nothing calls `migrateToVault`.
- A fresh production installation stores data unencrypted in the app's private storage, under the operating
  system's own protection (iOS Data Protection, Android's app sandbox).
- Turning encryption on for real users waits for the device tests in `VALIDACAO_CRIPTOGRAFIA.md`.

### V5. Does the build-only `tar` vulnerability affect GitHub Actions or releases?

**It was reachable during `cap sync`, but not exploitable in practice. It is now removed.**

- **Advisory:** GHSA-25mm-r35j-6hgm, affecting `tar >=7.5.22 <8.0.0`. `UnpackSync` can hang after a failing entry:
  a denial of service, not code execution.
- **Where the CLI uses `tar`** (`@capacitor/cli` 8.6.3):
  - `dist/util/template.js`, `extractTemplate`, called by `android/update.js:292` and `ios/update.js:601` during
    `npx cap sync`;
  - `dist/util/spm.js`, for SPM migration only.
- **Which workflows reach it:**
  - `android-debug.yml` and `ios-sem-assinatura.yml` (on hold) run `npx cap sync`, so they reached it;
  - `deploy-pages.yml` (web build) and `catalogo.yml` do not.
- **Why it wasn't exploitable:** the CLI uses async `extract({file})`, not `UnpackSync`. The archives are templates
  shipped inside `@capacitor/cli` itself; no external archive is ever unpacked. The worst case was a hung CI job.
  Nothing `tar` handles is shipped in the app.
- **Change in this round:** `package.json` → `"overrides": { "tar": "7.5.21" }`, the last 7.x release before the
  affected range and inside the CLI's declared `^7.5.3`.
  - `npm audit` = **0** (was 1 high); `npm audit --omit=dev` = 0.
  - `npm run build`, `npx cap sync android` and `npx cap sync ios` were run successfully afterwards.
- Remove the override when `@capacitor/cli` moves to `tar@8`.
- **Update 02/12/2026:** 14 new advisories were published for `tar <=8.0.1`, which includes 7.5.21, so the "0" above
  no longer held. The override is now `tar: 8.0.5`. Every Capacitor template extracts byte-for-byte identically to
  system `tar`, the build and `cap sync android/ios` pass, and `npm audit` = 0 again.

---

## Full checks after the corrections (02/12/2026)

| Check | Result |
|---|---|
| `npx tsc --noEmit` | 0 errors |
| `npx vitest run` | 196/196 (16 files) |
| Same suite with TZ = America/Sao_Paulo, Asia/Tokyo, Pacific/Auckland, America/Los_Angeles | 196/196 each |
| Pipeline (pytest) | 36/36 |
| `npm run build`, `npx cap sync android`, `npx cap sync ios` | OK |
| e2e walkthrough (built app, Chromium) | 17/17 |
| e2e offline | 14/14 |
| e2e legacy undo (new) | 4/4 |
| Accessibility (axe, WCAG 2 A/AA) | 0 violations |
| `npm audit` / `--omit=dev` | 0 / 0 |

**Not done, and not claimed:** any test on a physical iPhone or Android phone. All native behaviour above was
checked through plugin source and simulations only.

**Scope respected:**

- Feature freeze kept: only fixes for the audited defects and the honesty of the related messages.
- No V0.6 work.
- No paid services, cloud activation, publication or monetisation. R$ 0 spent.
