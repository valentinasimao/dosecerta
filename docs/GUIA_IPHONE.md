# Installing DoseCerta on your iPhone (no App Store, no paid account)

This guide assumes no prior experience. It has three parts:

- **Part 1:** put the code on GitHub, the same for everyone.
- **Part 2:** choose your path. **A** if you have a Mac (recommended), **B** if you only have Windows.
- **Part 3:** what to test.

Nothing here costs money or publishes the app.

> **Not yet verified on a real iPhone.** These steps follow Apple's and Capacitor's documentation (links at the end),
> but nobody has run them on a device for DoseCerta yet. If a step doesn't match what you see, note it and tell me
> which step and what the screen shows.

## What each option allows

| | Free Apple ID ("Personal Team") | Apple Developer Program ($99/year) |
|---|---|---|
| Install DoseCerta on **your own** iPhone from Xcode | ✅ | ✅ |
| How long the installed app keeps working | **7 days**, then reinstall from Xcode (data stays as long as you don't delete the app) | 1 year |
| Devices | Up to 3 of your own | Up to 100 per device type |
| Apps installed this way at the same time | Up to 3 | No practical limit |
| Local notifications, Face ID, camera | ✅ (all used by DoseCerta) | ✅ |
| TestFlight (send to testers by link) | ❌ | ✅ |
| App Store | ❌ | ✅ |
| Push notifications from a server | ❌ (DoseCerta doesn't use them) | ✅ |

| What needs what | |
|---|---|
| Building the iOS app | **macOS + Xcode 26 or newer** (free on the Mac App Store). Capacitor 8 requires Xcode 26. |
| Signing it for your iPhone | An Apple ID: free is enough for personal testing |
| Testers other than you (the usability study) | Free: each tester's iPhone would need to be connected to your Mac, and only 3 devices are allowed. In practice **TestFlight**, which needs the paid membership. |

**When TestFlight becomes necessary:** when people other than you need to install it on their own phones without
coming to your computer, i.e. the closed beta (V0.9). Until then, the free Apple ID is enough. **Don't pay yet.**

## Part 1: put the code on GitHub (keeps all history and tags)

You do this once, on any computer (Mac or Windows). You need your GitHub account, the owner of
`valentinasimao/dosecerta`.

> ⚠️ The repository is **public**: anything pushed can be seen by anyone. The V0.5 security audit found no secrets
> or personal data in it. Never add real health data, passwords or keys to it.

1. **Install Git:**
   - Mac: open *Terminal* and type `git --version`. If it isn't installed, macOS offers to install it; accept.
   - Windows: install [Git for Windows](https://git-scm.com/download/win), keeping the default options. Afterwards
     use the program **Git Bash**.
2. **Install the GitHub CLI** from [cli.github.com](https://cli.github.com). GitHub doesn't accept your account
   password in the terminal; this tool signs you in through the browser instead.
3. **Unzip** `dosecerta-v0.5.1.zip` into a simple place, for example *Documentos*. You get a `dosecerta` folder. It
   contains a hidden `.git` folder with the full history: don't delete it.
4. **Open the terminal in that folder.** Type `cd ` (with a space), drag the `dosecerta` folder into the window,
   press Enter.
5. **Sign in**, once: run `gh auth login` and choose *GitHub.com → HTTPS → Yes (authenticate Git) → Login with a web
   browser*. Copy the code it shows into the page that opens.
6. **Check where it will be sent:**
   ```bash
   git remote -v
   ```
   Both lines must show `https://github.com/valentinasimao/dosecerta`. If not, run
   `git remote set-url origin https://github.com/valentinasimao/dosecerta.git`.
7. **Send all branches and all tags:**
   ```bash
   git push origin --all
   git push origin --tags
   ```
   - Expected: lines such as `* [new branch] v0.5-dev -> v0.5-dev` and `* [new tag] v0.5.0 -> v0.5.0`.
   - If you see **"rejected (non-fast-forward)"**, stop and send me the message. It means `main` on GitHub changed
     since the copy I worked from. Don't use `--force`.
8. **Check on github.com:** the *branches* list shows `v0.2-dev` … `v0.5-dev`, and *tags* shows `v0.1.0` …
   `v0.5.1-dev`.
9. **Optional: make V0.5 the main version.**
   - Go to *Pull requests → New pull request*, with base `main` and compare `v0.5-dev`, then *Create pull request →
     Merge*.
   - Effect: GitHub Pages publishes the new web version at `https://valentinasimao.github.io/dosecerta/`. It's free,
     but it is public. If you'd rather not publish yet, skip this step: the iPhone build doesn't need it.

## Part 2A: with a Mac (recommended)

### 2A.1 Install the tools (once)

1. **Xcode 26 or newer** from the Mac App Store (large download, about 15 GB or more). Open it once and accept the
   extra components it offers.
2. **Command line tools:** in Terminal, run `xcode-select --install`. If it says they're already installed, that's
   fine.
3. **Node.js 22 or newer** (Capacitor 8 requires 22+): install the "LTS" version from [nodejs.org](https://nodejs.org).
   Check with `node --version`, which should show v22 or higher.

### 2A.2 Get the code onto the Mac

If you did Part 1 on this Mac, you already have it. Otherwise:

```bash
cd ~/Documents
git clone https://github.com/valentinasimao/dosecerta.git
cd dosecerta
git checkout v0.5-dev        # or main, after merging
```

### 2A.3 Build and open in Xcode

```bash
npm ci                 # installs exactly the versions in package-lock.json
npm test               # should end with all tests passed
npm run build          # builds the web app into dist/
npx cap sync ios       # copies it (and the plugins) into the iOS project
npx cap open ios       # opens Xcode
```

The shortcut `npm run ios` does the last three steps.

### 2A.4 Sign with your free Apple ID

1. In Xcode, open **Xcode → Settings → Accounts**, press **+**, choose **Apple ID** and sign in. It appears as
   "*Your Name* (Personal Team)".
2. In the left column, click **App** (blue icon), then the **App** target, then the **Signing & Capabilities** tab.
3. Tick **Automatically manage signing**.
4. Set **Team** to *Your Name (Personal Team)*.
5. **Bundle Identifier:** it is `br.com.dosecerta.app`. If Xcode says it is unavailable, change it to something
   unique, such as `br.com.dosecerta.app.valentina`. Don't change it again afterwards: a different identifier
   counts as a different app, with separate data.

### 2A.5 Prepare the iPhone (once)

1. Connect the iPhone to the Mac with a cable. Unlock it and tap **Trust** (*Confiar*), then enter your passcode.
2. In Xcode's top bar, choose your iPhone as the run destination.
3. **Developer Mode** (iOS 16 and later):
   - On the iPhone, go to **Ajustes → Privacidade e Segurança → Modo de Desenvolvedor** and turn it on.
   - The phone restarts. After the restart, confirm **Ativar**.
   - If the option isn't there, first press Run in Xcode once with the phone connected, then open Ajustes again.
     Apple notes the option only appears after the phone has been connected to Xcode.

### 2A.6 Install

1. In Xcode, press **▶ Run**. The first build takes a few minutes.
2. The first time, the iPhone blocks the app ("Desenvolvedor não confiável"). On the iPhone, go to
   **Ajustes → Geral → VPN e Gerenciamento de Dispositivos**, tap your Apple ID, then **Confiar**.
3. Open DoseCerta on the iPhone. After this you can disconnect the cable.

### Backups on the iPhone

In the app, *Seus dados → Criar backup* opens the iPhone's share sheet. Choose **Salvar em Arquivos** (iCloud Drive
or "No meu iPhone"), or e-mail it to yourself. If you close the sheet without choosing, the app says so and **doesn't
count it as a backup**. To restore, use *Escolher arquivo* and pick it from Arquivos.

### 2A.7 Every 7 days (free account)

The app stops opening after 7 days. Connect the iPhone and press **Run** in Xcode again (no need to delete anything).
**Your data stays as long as you don't uninstall the app.** Make an encrypted backup in *Seus dados* before
experimenting, just in case.

### 2A.8 Updating to a new version of the code

```bash
git pull
npm ci && npm run build && npx cap sync ios
```

Then press Run in Xcode. Installing over the existing app keeps the data. Test this too: it's checklist item I12.

## Part 2B: Windows only

**There's no supported way to build an iOS app on Windows.** Running macOS in a virtual machine on a PC breaks
Apple's licence terms, so it isn't recommended.

**Decision (advisor, V0.5.1): use official Apple methods only, and don't give Apple ID credentials to third-party
software without first discussing the security implications.** Sideloading tools (Sideloadly, AltStore) are
therefore **not recommended for now**. The unsigned-build workflow stays in the repository but **on hold**.

| Option | Cost | Notes |
|---|---|---|
| **A. Borrow a Mac** (a friend, work, a university lab) | Free | Follow Part 2A. A free Apple ID install lasts 7 days, so you'd need the Mac again to renew it, or switch to TestFlight later. |
| **B. Use the web version for now** | Free | Safari → `valentinasimao.github.io/dosecerta` (after step 9 of Part 1) → Share → *Adicionar à Tela de Início*. Tests everything except native reminders, Face ID and encrypted storage. Reminders with the app closed: use the calendar. |
| **C. Rent a cloud Mac** | Paid, **needs your approval** | Remote Mac in a browser window. Builds work, but you can't plug in your iPhone, so it's only useful together with TestFlight. |
| **D. Join the Apple Developer Program and use TestFlight** | $99/year, **needs your approval** | Official. A Mac (own, borrowed or rented) is still needed to upload each build, but testers (including you) install over the internet with the TestFlight app, for 90 days per build. |

**Recommendation for a Windows-only founder:** start with **B** today, plus **A** once for a first native install
and the device checklist. Decide on **D** when the closed beta (V0.9) gets close.

## Part 3: what to test once it's installed

Follow **`docs/TESTE_APARELHO.md`**, starting with the iPhone section and the notification tests. Write down "pass" or
"fail" with your iPhone model and iOS version. Use **fictional medicines** at first.

## Sources

- Apple, free vs paid membership (7-day profiles, 3 devices, 3 apps, 10 App IDs): https://developer.apple.com/support/compare-memberships/
- Apple, Developer Mode: https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device
- Capacitor 8 environment (Xcode 26+, Node 22+): https://capacitorjs.com/docs/getting-started/environment-setup and https://capacitorjs.com/docs/updating/8-0
- TestFlight (part of the paid program; 100 internal / 10,000 external testers; external needs Beta App Review): https://developer.apple.com/testflight/
- GitHub-hosted runners (free on public repositories; macOS 26 image with Xcode 26): https://docs.github.com/en/actions/reference/runners/github-hosted-runners
