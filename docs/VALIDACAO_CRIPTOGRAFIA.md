# Native encryption: validation plan and plaintext audit (V0.5.1)

Encrypted storage stays **off** (`CRIPTOGRAFIA_NATIVA = 'desligada'`) until every row below is ✅ on a real iPhone
**and** a real Android phone. Use a test build with `'teste'` and **fictional data only**.

"Automated" = covered by `src/lib/native/vault.test.ts` (14 tests) and `src/lib/persist.test.ts`. These simulate
storage and the Keychain; they don't replace the device.

## 1. The 12 scenarios

| # | Scenario | Automated | Device steps | Pass criteria |
|---|---|---|---|---|
| 1 | **First installation** | ✅ "first installation (no data yet)" | Fresh install → Seus dados → Criptografar (teste) before adding anything → add 2 fictional medicines → force-quit → reopen | Data present; "Criptografia neste aparelho ✅" |
| 2 | **Migration of existing records** | ✅ "migrates existing data…" | Install, add 3 medicines + 10 doses + 1 purchase + 1 profile → Criptografar → compare every screen with screenshots taken before | Identical data; stock and history unchanged |
| 3 | **Interrupted migration** | ✅ "interrupted during migration ('migrando')" | Hard to force by hand. Optional: debug build with a pause before step 6, kill the app during it | Next open: plaintext data intact, migration can be retried |
| 4 | **App terminated during a write** | 🟡 Partial: each save is a single IndexedDB transaction (atomic). The sealed write happens before the plaintext is removed (tested). | Mark a dose and immediately swipe the app away, 10 times | After reopening, each dose is either recorded with stock matching, or not recorded. Never half (e.g. dose without stock change). |
| 5 | **Device restart** | — | Restart the phone, open the app *before* and *after* the first unlock | Opens after unlock. Before the first unlock the app isn't usable (iOS Data Protection), and must show no error that deletes anything. |
| 6 | **App update** | ✅ Simulated (restart with the same storage) | Install a new build over the old one (Xcode Run / new APK) | Data intact; still encrypted |
| 7 | **Incorrect PIN** (device code in the app lock) | n/a: the lock is separate from the key | Turn on the app lock → wrong code several times → cancel | Stays locked. After correct unlock, data intact. Nothing deleted. |
| 8 | **Failed biometric authentication** | n/a (separate control by design) | Face ID with the wrong face, or cover the sensor; cancel; fall back to the code | Same as 7 |
| 9 | **Lost encryption key** | ✅ "key missing … nothing is overwritten…" | Android: Settings → Apps → DoseCerta → Storage → Clear data (removes data *and* Keystore entry). iOS: not reproducible by the user except by changing phone (see 11). | App starts empty (Android) or shows "Dados criptografados sem chave" (iOS restore case); **never** overwrites sealed data; restore from a backup works |
| 10 | **Backup restoration** | ✅ "password backups stay portable" | Make a password backup → delete the app → reinstall → restore | Everything back; wrong password refused |
| 11 | **Device replacement** | — | iPhone A: encrypted iCloud or Finder backup → restore to iPhone B (or reset A and restore) → open | With an encrypted device backup: data opens (decision: key `whenUnlocked`). Otherwise the "sem chave" screen → restore the DoseCerta backup. |
| 12 | **Deletion of all data** | ✅ "'apagar todos os dados' also removes the device key" | Seus dados → Apagar tudo → reopen → re-enable encryption | Empty start, no error, and a new key works |

**The original data is never deleted before the sealed copy has been written, read back from storage, decrypted and
compared byte-for-byte** (migration step 4). The marker `ativo` is set only after that.

## 2. Plaintext audit: where could health data remain?

| Location | With encryption ON | Status |
|---|---|---|
| IndexedDB `dosecerta-pessoal/estado`, key `v1` (old plaintext snapshot) | Deleted after verification. Leftovers removed at next start if the app stopped mid-cleanup (tested) | ✅ |
| IndexedDB `v1-cofre` | AES-256-GCM sealed | ✅ |
| IndexedDB `copias` (recovery copies) | Re-sealed during migration; new copies sealed (tested) | ✅ |
| localStorage | Only `dosecerta:cofre` (marker), `dosecerta:v1:rev` (number), `dosecerta:catalogo-offline` (version flags). Plaintext mirror removed and no longer written (tested). `dosecerta:notified` is only written by the web reminder loop, which doesn't run in the native app. | ✅ |
| **Storage engine leftovers** (deleted rows can stay in free pages of the WebView's SQLite/LevelDB files until reused) | **Residual risk.** Plaintext from *before* migration can physically remain in unreclaimed file space for some time. Not readable through the app; requires a forensic copy of the app container. | ⚠️ Mitigation: enable encryption at **first installation** for new users (scenario 1), so no plaintext is ever written. For existing users this is documented. |
| Cache Storage / service worker | Not used in the native app (catalogue bundled; no SW) | ✅ |
| Temporary export files (share sheet) | Written to the app's private cache, deleted after sharing and on start-up (tested). The backup itself is password-encrypted; the readable export is opt-in, with a warning. | ✅ |
| Logs | No `console.*` in app code. **Native plugin logs** (Xcode console, Android logcat) not yet checked on a device. | 🟡 Device check: watch Xcode/logcat while scheduling reminders and confirm no medicine names appear |
| Notifications (system notification database) | Default text has no medicine names | ✅ (opt-in names are the person's choice) |
| Calendar (.ics) | Private titles by default; only exported on request | ✅ |
| Device backups (iCloud/Finder; Android) | iOS: app container included; with encryption on, it holds ciphertext, plus residue (above). Android: excluded (`allowBackup=false`). | ✅ / ⚠️ residue |
| Keychain after app deletion (iOS) | The key can remain; it opens nothing because the data is gone. "Apagar tudo" removes it. | ✅ |
| Screenshots in the app switcher | iOS keeps a snapshot of the last screen | 🟡 V0.6 option: blur on background |
| Clipboard | The app doesn't copy health data to the clipboard | ✅ |

## 3. Release decision

Encryption may be enabled for real users only when:

- every row in §1 is ✅ on both platforms;
- the log check in §2 is clean;
- the independent reviewer has read `src/lib/native/vault.ts`, `src/lib/persist.ts` and `src/lib/store.ts`
  (reconcile functions).

Then switch it on **at first installation** for new users, and as an assisted migration (backup first) for existing
testers.
