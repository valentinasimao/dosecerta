# Test builds (Android)

Debug builds made by the "Android build (debug, manual)" GitHub workflow. They are for testing on our own phones
only. They are not published, not on Google Play and not for real patients.

## Build record

| # | Date (UTC) | Commit | Workflow run | Download available until | Notes |
|---|---|---|---|---|---|
| 1 | 02/12/2026 08:16 | `613998c5c577562c4c8affd1255b83f5c1d46d46` (branch `v0.5-dev`) | https://github.com/valentinasimao/dosecerta/actions/runs/46839825464 | **09/12/2026** (this run still used a 7-day retention) | First native build on GitHub. Includes the audit fixes (V0.5.1-rc1) and "Buscar ofertas", monthly estimate and price history. Built before the switch to reading prices from the public site, so this APK reads price files from inside the package (there are none yet anyway) |
| 2 | 02/12/2026 08:53 | `39fa186b8df4bedcfbc6d5a3001f1f7e3b16c8bb` (`main`) | https://github.com/valentinasimao/dosecerta/actions/runs/46845575925 | **09/12/2026** (7 days) | **Use this one for José.** Includes everything up to today: the installed app reads current prices from the public site, the publication locks, and test-key support (this build used a throwaway key because the secrets aren't set yet). The APK SHA-256 is in the run's summary |

From build 2 onwards, the run's summary shows the commit and the APK's SHA-256 fingerprint.

**Downloads stay available for only 7 days, on purpose.** In a public repository, any signed-in GitHub user can
download a run's artifacts. Keeping the APK there for 90 days would effectively publish a test build. The permanent
copy belongs in a **private draft release** (next section).

## Keeping a permanent copy (recommended, private, free)

GitHub deletes build downloads after their retention period. To keep build 1 permanently without making it public:

1. **Download it before 09/12/2026.** Open the run link above while logged in to GitHub. Under **Artifacts**, click
   **DoseCerta-android-debug**. Unzip it to get `app-debug.apk`.
2. **Save it as a draft release.** Go to https://github.com/valentinasimao/dosecerta/releases and click **Draft a new
   release**.
   - **Tag:** `teste-android-1`. Target: commit `613998c` (choose "Recent commits" or paste it).
   - **Title:** "Teste Android 1 (não publicar)".
   - Attach `app-debug.apk`, then click **Save draft**. Do **not** press "Publish release".
   - Draft releases are visible only to people with write access to the repository, so the APK stays private and
     permanent.

**Rebuilding later:** the commit above never changes, so the same build can be remade at any time. Go to **Actions →
Android build → Run workflow** and choose that commit's tag or branch. The new file is functionally the same app, but
it is signed with a different throwaway key (next section).

## Signing: throwaway key today, fixed test key optional

**Today:** each run signs the APK with a new temporary debug key. Android refuses to install a newer build over an
older one signed with a different key ("App não instalado"). So to update, the tester must:

1. In DoseCerta: **Seus dados → Criar backup** (with a password), and save the file outside the app.
2. Uninstall DoseCerta.
3. Install the new APK.
4. **Seus dados → Restaurar** the backup.

**Fix, ready in the workflow (free, inactive until you add the secrets):**

- Follow **`CHAVE_TESTE_WINDOWS.md`**. You generate a **test** key on your own Windows computer with Java's
  `keytool`; no Android Studio needed.
- You add it to GitHub Secrets as `ANDROID_TEST_KEYSTORE_B64`, `ANDROID_TEST_KEYSTORE_PASSWORD` and
  `ANDROID_TEST_KEY_ALIAS`, then trigger a build.
- The key and its password never pass through the chat or the repository.
- It is only for test builds. The future Google Play upload key is separate.
- The first build with the fixed key needs one last uninstall, because build 1 used a throwaway key. After that,
  updates keep the data.

---

## Instruções para o José (Android)

> **O que é:** uma versão de teste do DoseCerta para Android. Não está na Play Store. Use somente dados de teste, nunca
> dados reais de saúde.
>
> 1. Abra o arquivo **app-debug.apk** que a Valentina enviou, no próprio celular Android.
> 2. O Android vai pedir para permitir instalação de "apps desconhecidos" para o aplicativo onde você abriu o arquivo
>    (WhatsApp, Gmail, Arquivos ou Chrome). Toque em **Configurações → Permitir desta fonte** e volte.
> 3. Toque em **Instalar**. Se aparecer um aviso do Google Play Protect, toque em **Instalar mesmo assim**. É
>    esperado: o app de teste não é assinado para a loja.
> 4. Abra o DoseCerta e siga o roteiro em `docs/TESTE_APARELHO.md` (seções Android, Notificações N1–N10 e Arquivos
>    S1–S7). Anote o que acontece, com prints, sem dados reais.
> 5. **Antes de instalar uma versão mais nova:** faça um backup em **Seus dados → Criar backup**, desinstale o app,
>    instale a nova versão e restaure o backup. (Versões de teste diferentes não se atualizam por cima.)
>
> Problemas ou dúvidas: mande para a Valentina o modelo do celular, a versão do Android e o print da tela.

**Before sending the APK to José**, compare the file's SHA-256 with the one in the run summary (from build 2
onwards):

- **Windows (PowerShell):** `Get-FileHash app-debug.apk`
- **macOS:** `shasum -a 256 app-debug.apk`
