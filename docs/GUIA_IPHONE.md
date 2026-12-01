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

You only do this once. You need a GitHub account with access to `valentinasimao/dosecerta`.

1. **Install Git:**
   - Mac: open *Terminal* and type `git --version`. If it isn't installed, macOS offers to install it.
   - Windows: install [Git for Windows](https://git-scm.com/download/win) with the default options.
2. **Unzip** `dosecerta-v0.5.zip`. You get a `dosecerta` folder that already contains the full history (a hidden
   `.git` folder).
3. **Open a terminal in that folder:**
   - Mac: *Terminal* → type `cd ` (with a space), drag the folder into the window, press Enter.
   - Windows: right-click inside the folder → *Open Git Bash here*.
4. **Sign in to GitHub from the terminal.** The easiest way is the GitHub CLI
   ([cli.github.com](https://cli.github.com)): run `gh auth login`, then choose *GitHub.com → HTTPS → Login with a
   web browser*. Alternatively, [GitHub Desktop](https://desktop.github.com) works too.
5. **Push everything, branches and tags:**
   ```bash
   git remote -v                       # should show https://github.com/valentinasimao/dosecerta
   git push origin --all               # all branches: main, v0.2-dev … v0.5-dev
   git push origin --tags              # v0.1.0 … v0.5.0-dev
   ```
   If GitHub refuses with "non-fast-forward", **stop**: someone changed `main` on GitHub. Tell me before forcing
   anything.
6. **Make V0.5 the main version (optional).** On github.com, go to the repository → *Pull requests* → *New* → base
   `main`, compare `v0.5-dev` → *Create* → *Merge*. This also publishes the web version on GitHub Pages; the
   deployment workflow is already set up.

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
Apple's licence terms, so it isn't recommended. Realistic options:

| Option | Cost | Notes |
|---|---|---|
| **B1. GitHub builds it, you sign it on Windows** (below) | Free on a public repository | GitHub's macOS runner builds an *unsigned* app. A sideloading tool signs it with your Apple ID and installs it by cable. Same 7-day and 3-app limits. |
| B2. Borrow a Mac for an afternoon | Free | Follow Part 2A. Afterwards you still need a Mac every 7 days, so B1 or B4 may be easier. |
| B3. Rent a cloud Mac | Paid (**needs your approval**) | Remote desktop to a Mac; you can't plug in your iPhone, so it's only useful together with B1 |
| B4. Install the web version (PWA) for now | Free | Safari → `valentinasimao.github.io/dosecerta` → Share → *Adicionar à Tela de Início*. Everything except reliable notifications with the app closed: use the calendar (.ics) for those. |

### B1 step by step

1. Do Part 1 so the code is on GitHub. The workflow file `.github/workflows/ios-sem-assinatura.yml` is included.
2. On github.com, go to the repository → **Actions** → **iOS build (unsigned, manual)** → **Run workflow** (branch
   `v0.5-dev`). It takes about 15–25 minutes.
   - Free on **public** repositories. On a private repository, macOS minutes count 10× against the free allowance,
     so check first.
3. When it finishes, download the artifact **DoseCerta-ios-sem-assinatura** and unzip it to get the `.ipa`.
4. On Windows, install **iTunes from apple.com** (not the Microsoft Store version) and a sideloading tool such as
   **Sideloadly** ([sideloadly.io](https://sideloadly.io)).
5. Connect the iPhone and trust the computer. Open Sideloadly, drag in the `.ipa`, enter your Apple ID, and press
   **Start**.
6. On the iPhone, trust the developer as in 2A.6 step 2, and turn on Developer Mode as in 2A.5 step 3.

> ⚠️ **Security note:** Sideloadly is third-party software, and it asks for your Apple ID password to sign the app
> with Apple. **Use a separate, new free Apple ID for this, not your main one** (with your photos, iCloud and
> payments). Signed apps expire after 7 days; refresh them with the same tool.

This path is **untested**: the workflow has never run (this workspace can't push to GitHub). If the build step fails,
send me the log.

## Part 3: what to test once it's installed

Follow **`docs/TESTE_APARELHO.md`**, starting with the iPhone section and the notification tests. Write down "pass" or
"fail" with your iPhone model and iOS version. Use **fictional medicines** at first.

## Sources

- Apple, free vs paid membership (7-day profiles, 3 devices, 3 apps, 10 App IDs): https://developer.apple.com/support/compare-memberships/
- Apple, Developer Mode: https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device
- Capacitor 8 environment (Xcode 26+, Node 22+): https://capacitorjs.com/docs/getting-started/environment-setup and https://capacitorjs.com/docs/updating/8-0
- TestFlight (part of the paid program; 100 internal / 10,000 external testers; external needs Beta App Review): https://developer.apple.com/testflight/
- GitHub-hosted runners (free on public repositories; macOS 26 image with Xcode 26): https://docs.github.com/en/actions/reference/runners/github-hosted-runners
- Sideloadly FAQ (free Apple ID, 7 days): https://sideloadly.io/faq
