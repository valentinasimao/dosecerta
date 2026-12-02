# Creating DoseCerta's Android TEST signing key on Windows

**What this gives you:** future test builds (APKs for José and other testers) install **over** the previous version,
so nobody has to uninstall the app and risk losing data.

**Time:** about 20 minutes. **Cost:** free. **You need:** your Windows computer, a password manager, and your GitHub
login.

**Ground rules:**

- The key file and its password stay on **your computer**, in **your password manager** and in **GitHub Secrets**.
  They never go into a chat, an e-mail, the repository, WhatsApp or a shared drive. Claude never sees them.
- This is a **test** key only. When DoseCerta goes to Google Play, a **separate** upload key will be created for
  that. Never reuse this one there.
- The only things you may share are the key's **fingerprint** (step 5) and the build summary. They are public by
  nature.

---

## 1. Install Java (only the small runtime; no Android Studio)

`keytool`, the key-making tool, comes with Java. Install the free Eclipse Temurin 21 runtime.

**Option A, PowerShell (simplest):**

1. Press **Windows key**, type `PowerShell`, and open **Windows PowerShell**. You don't need "Run as administrator";
   Windows asks if needed.
2. Paste this and press Enter:
   ```powershell
   winget install --id EclipseAdoptium.Temurin.21.JRE --exact
   ```
3. Accept the agreements if asked, and wait for "Successfully installed".

**Option B, installer:** go to https://adoptium.net, choose **Temurin 21 (LTS)**, **Windows**, **x64**, **JRE**,
**.msi**. In the installer, make sure **"Add to PATH"** and **"Set JAVA_HOME variable"** are set to "will be
installed".

**Check:** **close PowerShell and open a new window** (so it sees the new program), then run:

```powershell
keytool -help
```

You should see a list of commands. If it says *"keytool is not recognized"*, see **Problems** at the end.

## 2. Create the password (in your password manager)

1. In your password manager (Bitwarden is free; or the one you already use), create a new entry called **"DoseCerta
   – chave de teste Android"**.
2. Let it **generate** a password of **at least 24 characters**. Letters and numbers are enough; avoid spaces.
3. Save the entry. You'll copy the password from there in the next steps; don't write it anywhere else.

## 3. Make a private folder

Use a folder **outside OneDrive or Google Drive**, so the key isn't uploaded automatically. In PowerShell:

```powershell
New-Item -ItemType Directory -Force C:\DoseCertaChaves
cd C:\DoseCertaChaves
```

## 4. Generate the key

Paste this single command (it's one line) and press Enter:

```powershell
keytool -genkeypair -v -storetype PKCS12 -keystore dosecerta-teste.p12 -alias dosecerta-teste -keyalg RSA -keysize 3072 -validity 9125 -dname "CN=DoseCerta Teste, O=DoseCerta Brasil, C=BR"
```

- When it asks **"Enter keystore password"**, paste the password from your password manager (right-click pastes in
  PowerShell) and press Enter. **Nothing appears while you type or paste. That's normal.**
- It asks again to confirm: paste again, then Enter.
- It finishes with *"Generating 3,072 bit RSA key pair…"* and *"Storing dosecerta-teste.p12"*.

You now have `C:\DoseCertaChaves\dosecerta-teste.p12`. The file is **encrypted with your password**. The alias
(the key's name) is `dosecerta-teste`. The key is valid for 25 years.

## 5. Write down the fingerprint (public, safe to share)

```powershell
keytool -list -v -keystore dosecerta-teste.p12 -storetype PKCS12 -alias dosecerta-teste
```

Enter the password when asked. Find the line that starts with **`SHA256:`** and copy that long code into the notes of
your password-manager entry. Later you'll compare it with the build summary on GitHub. It identifies the key but
can't be used to sign anything.

## 6. Make the encrypted backup

The `.p12` file is already encrypted by its password. Keep **two copies**:

1. **In the password manager:** open the "DoseCerta – chave de teste Android" entry and **attach** the file
   `dosecerta-teste.p12`. Bitwarden needs Premium for attachments; if you don't have it, use the next item twice.
2. **On a USB stick kept at home:** copy `C:\DoseCertaChaves\dosecerta-teste.p12` to the stick. Keep the password
   **only** in the password manager, never on the stick.
   - *Optional extra layer:* with 7-Zip (free), right-click the file → 7-Zip → Add to archive → Encryption:
     **AES-256**, with a different password, also saved in the password manager.

Don't e-mail the file, don't put it in WhatsApp, Google Drive or OneDrive, and never put it in the DoseCerta
folder or repository. (The repository also refuses `.p12` files automatically.)

## 7. Copy the key to GitHub Secrets

GitHub needs the file as text (base64). In PowerShell, in `C:\DoseCertaChaves`:

```powershell
[Convert]::ToBase64String([IO.File]::ReadAllBytes("C:\DoseCertaChaves\dosecerta-teste.p12")) | Set-Clipboard
```

This puts the text in your clipboard. Nothing is shown on screen. Then:

1. Open https://github.com/valentinasimao/dosecerta, then **Settings → Secrets and variables → Actions**.
2. **New repository secret.** Name: `ANDROID_TEST_KEYSTORE_B64`. Secret: paste (Ctrl+V). **Add secret.**
3. **New repository secret.** Name: `ANDROID_TEST_KEYSTORE_PASSWORD`. Secret: copy the password from your password
   manager and paste. **Add secret.**
4. **New repository secret.** Name: `ANDROID_TEST_KEY_ALIAS`. Secret: `dosecerta-teste`. **Add secret.**

Then clear the clipboard:

```powershell
Set-Clipboard -Value " "
```

If you use Windows clipboard history (**Windows key + V**), open it and click **Clear all**.

After saving, GitHub never shows a secret again, to anyone, including you. To change one, add it again with the same
name.

## 8. Trigger a signed test build

1. On GitHub, go to **Actions → "Android build (debug, manual)" → Run workflow**. Choose branch **main** and click
   **Run workflow**.
2. Wait about 3 minutes for the green tick. If the step **"Test signing key (optional)"** is red, see **Problems**.
3. Open the run. In the summary, check:
   - *"Signed with the fixed TEST key. Certificate SHA-256: …"*;
   - that code is **the same** as the one you saved in step 5.
4. Download **DoseCerta-android-debug** under **Artifacts** (available for 7 days), unzip it, and send
   `app-debug.apk` to José.
5. Keep a permanent private copy as a **draft release** (`BUILDS_DE_TESTE.md`).

## 9. First install with the new key (one last uninstall)

José's current app was signed with a throwaway key, so this switch needs **one** uninstall:

1. In DoseCerta: **Seus dados → Criar backup**, and save the file outside the app.
2. Uninstall DoseCerta, install the new APK, then **Seus dados → Restaurar**.

From then on, every new test build **installs over** the previous one and keeps the data.

## 10. If something happens to the key

| Situation | What to do |
|---|---|
| Lost the file but have the password | Restore the file from the password manager or the USB stick |
| Lost both copies, or think the key or password leaked | Repeat steps 2–7 with a new password. Replace the three secrets (same names). Testers do one more backup, uninstall and restore. Nothing else is affected, because it's only a test key |
| Want to stop using it | Delete the three secrets on GitHub. Builds go back to throwaway keys |

## Problems

- **"keytool is not recognized":** close every PowerShell window and open a new one. If it still fails, find the
  path: open **File Explorer → C:\Program Files\Eclipse Adoptium**, open the `jre-21…` folder, then `bin`. Run the
  command with the full path in quotes, for example:
  `& "C:\Program Files\Eclipse Adoptium\jre-21.0.12.8-hotspot\bin\keytool.exe" -help`.
- **"winget is not recognized":** use Option B (the installer).
- **The step "Test signing key (optional)" fails on GitHub with "keystore password was incorrect" or "alias does not
  exist":** one of the three secrets doesn't match. Add `ANDROID_TEST_KEYSTORE_PASSWORD` and
  `ANDROID_TEST_KEY_ALIAS` again carefully. The alias is exactly `dosecerta-teste`. The log never shows the
  password.
- **José sees "App não instalado":** his installed version has a different key. Do step 9 once.

---

## Technical notes (what the workflow does)

- If all three secrets exist, the workflow:
  - decodes the key to a temporary file on GitHub's machine;
  - checks it opens with the password and alias, and fails the build if not, without printing the password;
  - signs **debug** builds with it;
  - prints the certificate fingerprint in the summary;
  - **deletes the key file** at the end of the job, even if the build failed.
- `android/app/build.gradle` applies this key only to the **debug** build type, only when the workflow provides it.
  Release builds are untouched, which keeps the future production key separate.
- Without the secrets, nothing changes: Gradle uses a throwaway key, and the summary says so.
