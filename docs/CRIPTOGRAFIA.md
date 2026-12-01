# Native database and encryption: evaluation, implementation, migration plan (V0.5.3)

**Status:**

- Encrypted native storage is implemented and covered by 12 automated tests (`src/lib/native/vault.test.ts`).
- It is **switched off** (`src/config/seguranca.ts`: `CRIPTOGRAFIA_NATIVA = 'desligada'`).
- It must be tested on real phones (TESTE_APARELHO.md, section "Criptografia") before any real user gets it. It
  never runs in a browser.

## 1. Options evaluated

| Option | What it is | Pros | Cons | Verdict |
|---|---|---|---|---|
| IndexedDB in the native WebView (current) | Same storage as the PWA, inside the app's sandbox | Already built and tested; offline; no new dependency; migrations already handled | Not encrypted by DoseCerta (only by the OS file protection while the phone is locked) | Keep as the **container** |
| IndexedDB + **app-level AES-GCM sealing** (implemented) | The single personal-data document is encrypted before it's written. The key lives in Keychain/Keystore. | Small change on top of tested code; Web Crypto is built-in (no crypto library); same data model; portable backups unchanged | Whole document re-encrypted on each save (fine: tens to hundreds of kB); key handling must be right | **Chosen** |
| Native SQLite (`@capacitor-community/sqlite`) | A relational database on the phone | Queries, large data sets | A new data layer to write and migrate; the app's data is one small document, so there's nothing to query | Not needed now |
| SQLCipher (SQLite + encryption) | Encrypted SQLite | Well-known; page-level encryption | All the SQLite cost; extra native dependency and licensing/export considerations; still needs the same key management | Reconsider only if data grows (e.g. years of logs for many profiles) |
| iOS Keychain / Android Keystore | System-protected secret storage | Key protected by hardware (Secure Enclave / TEE/StrongBox where available) | Stores keys, **doesn't encrypt the database by itself** | Used for the **key** |
| Biometric / PIN app lock | Face ID / fingerprint / device code prompt | Stops casual access to the open phone | **A screen gate, not encryption.** It doesn't hold or release the key. | Separate control (already in V0.4) |

## 2. Security design

```
             ┌─────────────── device (app sandbox) ───────────────┐
 Keychain/   │  data key: 256 random bits (crypto.getRandomValues) │
 Keystore ◄──┤  set once, read back and compared before first use  │
             │                                                     │
 IndexedDB   │  'v1-cofre' = AES-256-GCM(key, iv*, JSON of all     │
             │               personal data)       *new IV per save │
             │  'copias'   = recovery copies, sealed the same way  │
 localStorage│  only: 'dosecerta:cofre' marker + revision counter  │
             │  (no health data — no plaintext mirror)             │
             └─────────────────────────────────────────────────────┘
 App lock (Face ID / PIN): separate. It doesn't touch the key, so a
 failed or cancelled prompt can't corrupt or delete anything.
 Backup file: separate password (PBKDF2 → AES-GCM), portable to any phone.
```

- **The key is never hardcoded.** It's generated per installation and stored with iCloud Keychain sync off.
- **iOS accessibility: `whenUnlocked`.** The key can be read while the phone is unlocked. It moves to a new iPhone
  only inside an *encrypted* device backup (iCloud, or Finder with encryption on).
  - The alternative, `whenUnlockedThisDeviceOnly`, never leaves the phone. It's stronger, but data would be
    unreadable after any phone migration, even with a full iCloud backup.
  - **Decision (approved by the advisor, V0.5.1):** `whenUnlocked`. Recovery through supported **encrypted** Apple
    device backups is allowed, subject to device testing (C6). Independent password-encrypted DoseCerta backups
    remain the primary recovery path.
- **Android:** the plugin wraps the value with an Android Keystore key. App data, including WebView storage and
  SharedPreferences, is excluded from Google backups (V0.4), so moving to a new phone requires a DoseCerta backup.
- **Authenticated encryption:** a modified sealed file is detected and not loaded (tested).

## 3. Migration (plaintext → encrypted), recoverable at every step

| Step | Action | If it fails or the app stops here |
|---|---|---|
| 1 | Read the current plaintext snapshot; it must parse | Nothing changed |
| 2 | Get or create the key; write it and read it back | Nothing changed (plaintext authoritative) |
| 3 | Seal, open again, compare | Nothing changed |
| 4 | Marker = `migrando`; write the sealed snapshot; read it back from storage, open, compare | Next start sees `migrando`: deletes the half-written sealed copy and keeps plaintext (tested) |
| 5 | Re-seal every recovery copy, each verified | Same as step 4 |
| 6 | Marker = `ativo` (point of no return); remove plaintext snapshot and mirror | Next start sees `ativo`: finishes removing any leftover plaintext (tested) |

### Key loss

Causes include a new phone without an encrypted device backup, a factory reset, or Android clearing Keystore keys.

1. The app starts and finds sealed data but no key, so it shows "Dados criptografados sem chave".
2. **It writes nothing** (tested: a change attempted in this state doesn't overwrite the sealed data).
3. The person can choose "Começar com nova chave": the unreadable sealed data is kept as a sealed recovery copy (in
   case the key comes back), a new key is created, and they restore their **DoseCerta password backup**.
4. Without a DoseCerta backup, the data can't be recovered. Nobody can recover it, including the project. The screen
   says this.

### Lost backup password

The backup can't be opened by anyone. The app says this when the backup is created and on "Seus dados".

### App updates

The sealed snapshot, marker and key persist across updates (tested by restarting with the same storage). Data
written after migration stays sealed.

## 4. Before switching it on for real users

1. Run TESTE_APARELHO.md "Criptografia" (C1–C8) on an iPhone and an Android phone, with fictional data.
2. Confirm the Keychain/Keystore behaviour after:
   - a phone restart;
   - an app update installed over the existing app;
   - an iCloud-encrypted-backup restore to the same and to another iPhone;
   - Android "clear data".
3. Then change `CRIPTOGRAFIA_NATIVA` and make migration automatic at first start, after a backup prompt. This is a
   separate reviewed change.

## 5. What this does not protect against

- Someone using the unlocked phone with the app open. The app lock helps here.
- Malware with root access while the app runs.
- A weak device passcode.
- Data the person exported in plain form: the readable export, or calendar files.
