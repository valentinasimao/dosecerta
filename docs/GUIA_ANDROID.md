# Installing DoseCerta on an Android phone (no Google Play, no paid account)

Android testing is free and works from **Windows, Mac or Linux**. There's no 7-day limit, and no developer account is
needed to install your own debug build.

> **Not yet verified on a real phone.** Nobody has followed these steps on a device for DoseCerta yet.

## Option 1: no tools on your computer (GitHub builds the APK)

1. Put the code on GitHub (iPhone guide, Part 1).
2. On github.com, go to **Actions** → **Android build (debug, manual)** → **Run workflow** (about 10 minutes, free).
3. Download the artifact **DoseCerta-android-debug** and unzip it to get `app-debug.apk`.
4. Send the APK to the phone (cable, Google Drive or e-mail to yourself) and open it.
5. Android asks to allow installing from that source (*Instalar apps desconhecidos*). Allow it for that app only, then
   turn it off again afterwards.

This workflow has never run (no access to push from here). If it fails, send me the log.

## Option 2: Android Studio (to see logs and debug)

1. Install **Android Studio Otter (2025.2.1) or newer**. Capacitor 8 requires it, and it includes the SDK and JDK 21.
2. Install **Node.js 22+** from nodejs.org.
3. In a terminal:
   ```bash
   git clone https://github.com/valentinasimao/dosecerta.git && cd dosecerta
   git checkout v0.5-dev
   npm ci && npm test
   npm run android          # build + cap sync android + opens Android Studio
   ```
4. On the phone:
   - Go to **Configurações → Sobre o telefone** and tap **Número da versão** 7 times. This enables developer options.
   - Then go to **Opções do desenvolvedor → Depuração USB** and turn it on.
5. Connect the phone, accept the "Permitir depuração USB" prompt, select the phone in Android Studio and press **▶ Run**.

## What's different from iPhone

- No expiry, and no limit on test devices.
- Android 13+ asks for notification permission. Android 12+ may need **"Alarmes e lembretes"** for exact times: the
  app shows a button for it.
- Battery optimisation (Doze, manufacturer "battery savers" on Samsung, Xiaomi, Motorola…) can delay reminders.
  Record the delay in checklist item A12.
- Google Play publication needs a developer account ($25 once). **Not needed for testing, not paid.**

Then follow the Android section of `docs/TESTE_APARELHO.md`.
