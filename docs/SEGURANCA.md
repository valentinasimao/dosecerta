# Security architecture

Four different protections are often confused. Each protects against something different, and **none replaces the
others**:

| Layer | Protects against | Does NOT protect against |
|---|---|---|
| **Device lock** (PIN/biometrics of the phone) + OS full-disk encryption | Someone who finds a locked phone | Someone who uses the unlocked phone; malware with access to the app's files; a lost unencrypted backup |
| **App lock** (optional biometric/PIN prompt when opening DoseCerta) | A family member or colleague browsing the unlocked phone | Anyone reading the app's files directly (rooted device, forensic tools, an unencrypted device backup). It is a *UI gate*, not encryption. |
| **Secure key storage** (iOS Keychain, Android Keystore) | Extraction of a key from app files; the key can be bound to the device and to biometric authentication | Nothing on its own: it only stores a key. It protects data only if that key is actually used to encrypt the data. |
| **Database encryption at rest** (e.g. SQLCipher or AES-GCM per record, with the key in Keychain/Keystore) | Reading the app's files outside the app (backups of the device, forensic copies, malware without the key) | An attacker who can unlock the app; data already exported in plain form |
| **Encrypted backup files** (implemented, V0.4) | Someone who gets the backup file (e-mail, cloud, USB) | A weak password; a lost password means a lost backup |

## What exists today (web/PWA, V0.4)

- Data lives in the browser's IndexedDB/localStorage, which the OS stores **without app-level encryption**. On
  iPhone and modern Android the device's own storage encryption applies while the phone is locked.
- **Backups are encrypted**:
  - AES-256-GCM, with a key from PBKDF2-HMAC-SHA-256 (600,000 iterations, random 16-byte salt) and a random 12-byte
    IV, using the browser's Web Crypto API (no third-party crypto code).
  - Authentication rejects wrong passwords and modified files.
  - Each file is verified by decrypting it right after creation.
- Notifications hide medicine names by default. Calendar export can hide them.
- **Web encryption at rest was deliberately not added.** In a browser the key would have to sit next to the data (or
  be typed on every launch). That gives a false sense of security, or risks permanent data loss for patients who
  forget a PIN. It is done properly in the native app, where the key can live in Keychain/Keystore.

## Plan for the native app (V0.5)

1. **Storage**:
   - `@capacitor-community/sqlite` with SQLCipher **or** AES-GCM encryption of the JSON snapshot (the current data
     model is a single document, so the second option is simpler).
   - A random 256-bit data key is generated on first launch.
2. **Key storage**: the data key is stored with a secure-storage plugin backed by the iOS Keychain
   (`kSecAttrAccessibleWhenUnlockedThisDeviceOnly`) and the Android Keystore (AES key wrapping; StrongBox when
   available).
3. **Optional app lock**:
   - A biometric plugin (Face ID / Touch ID / BiometricPrompt) gates the UI.
   - The device PIN is the fallback.
   - It is off by default, because medication reminders must still open quickly for older patients or caregivers.
4. **Migration**: on first native launch, the PWA data (or a backup file) is imported, encrypted, and the plain copy
   is removed only after the encrypted copy is verified.
5. **Loss of the key**:
   - If the Keychain/Keystore entry disappears (factory reset, new phone), the local database cannot be opened.
   - The only recovery is a backup, which is why backup reminders matter.
   - The app must say this clearly before enabling device-bound keys.
6. **Screenshots**: blur the screen in the app switcher (iOS `applicationWillResignActive`, Android `FLAG_SECURE`
   optional, since it also blocks the person's own screenshots).
7. **Notifications**: keep private by default; Android channels so the person can choose lock-screen visibility.

## Threats out of scope for now

- Compromised device or OS.
- A shoulder-surfer while the app is open.
- Side-channel attacks on Web Crypto.
- Supply-chain attacks on npm dependencies: mitigated by a lockfile, few dependencies and no runtime CDN scripts.
  Google Fonts is the only third-party request and could be self-hosted.
