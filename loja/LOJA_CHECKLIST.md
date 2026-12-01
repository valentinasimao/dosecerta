# App Store (and Google Play) preparation: prepared, NOT submitted

Nothing here has been sent to Apple or Google. Submitting needs the Apple Developer Program ($99/year) or a Google
Play account ($25), **both waiting for your approval**, plus the device tests and the legal review.

## Status

| Item | Status | Where |
|---|---|---|
| App icon (1024×1024, no transparency) | ✅ Generated from the DoseCerta logo; installed in the iOS and Android projects (all sizes, Android adaptive icon). To regenerate after a logo change: `npx @capacitor/assets@latest generate --ios --android --iconBackgroundColor '#0D1B2A' --splashBackgroundColor '#0D1B2A'` (not kept as a dependency, see security report) | `assets/icon-only.png`, `ios/App/App/Assets.xcassets/AppIcon.appiconset`, `android/app/src/main/res/mipmap-*` |
| Splash screen | ✅ Navy background, logo and name, light and dark | `assets/splash.png`, iOS `Splash.imageset`, Android `drawable*` |
| Screenshots | 🟡 **Drafts** from the web build at 6.9" iPhone size (1320×2868), fictional data. Final screenshots should come from the native app on an iPhone (the native Alertas screen differs). | `loja/screenshots/`, `scripts/capturas_loja.py` |
| Description (PT-BR) | ✅ Draft below | — |
| Privacy policy | ✅ In the app (`#/privacidade`) and `docs/PRIVACIDADE.md`. **Needs a public URL:** GitHub Pages, `https://valentinasimao.github.io/dosecerta/#/privacidade`. Legal review pending. | — |
| Support information | 🟡 **Decision:** a dedicated DoseCerta support e-mail (not a personal one), to be created by you. Then add it to the listing, the privacy policy and the app's Sobre page. | — |
| App privacy (nutrition labels) | ✅ Answers below ("Data Not Collected") | — |
| Permission descriptions | ✅ Camera and Face ID (iOS `Info.plist`); notifications are requested in context | `ios/App/App/Info.plist` |
| Privacy manifest | ✅ `PrivacyInfo.xcprivacy` (no tracking, no data collected, no required-reason APIs) added to the Xcode target. **Confirm with Xcode's privacy report on the first archive.** | `ios/App/App/PrivacyInfo.xcprivacy` |
| Third-party SDK privacy | ✅ No analytics, ads or tracking SDKs. Capacitor ships its own manifest. The plugins were scanned for required-reason APIs and none were found. | below |
| Accessibility | ✅ axe-core WCAG 2 A/AA on 12 screens: **0 violations** after fixing colour contrast. 🟡 VoiceOver, Dynamic Type and large-text checks need a device. | `scripts/acessibilidade.py` |
| Age rating questionnaire | ✅ Suggested answers below | — |
| Medical-app review | ✅ Analysis below; **legal confirmation pending** | — |
| Store distribution | ❌ Not done; needs the paid membership (your approval) | — |

## Listing text (Portuguese, draft)

**Name:** DoseCerta

**Subtitle (30 characters):** Remédios, estoque e lembretes

**Keywords (100 characters):** `remédio,lembrete,medicamento,estoque,receita,farmácia,dose,horário,tratamento,cuidador,família,bula`

**Promotional text:**
> Saiba quanto remédio você tem, quando vai acabar e quanto precisa comprar — tudo guardado só no seu celular.

**Description:**
> O DoseCerta ajuda você e sua família a acompanhar tratamentos com remédios.
>
> • **Lembretes no horário** que você cadastrou, inclusive com o app fechado. Ao confirmar uma dose, o lembrete dela é retirado.
> • **Estoque e previsão**: veja até quando cada remédio dura e quando comprar mais.
> • **Histórico de doses**: o que foi tomado, pulado ou ficou sem registro.
> • **Catálogo oficial**: identifique a apresentação pelo código de barras da caixa, com dados públicos da ANVISA/CMED (incluindo o preço máximo ao consumidor).
> • **Gastos**: registre compras e acompanhe quanto gasta por mês.
> • **Família**: perfis para cada pessoa que você cuida.
> • **Privacidade**: sem contas, sem anúncios, sem rastreamento. Seus dados ficam no aparelho; backups são protegidos por senha.
>
> O DoseCerta não substitui orientação médica ou farmacêutica. O app nunca sugere, calcula ou altera doses, e não recomenda trocar de medicamento: você cadastra exatamente o que está na receita. Lembretes podem atrasar ou não aparecer (por exemplo, com modo Foco ou economia de bateria). Confira sempre seu registro no app.

**Category:** Medicine (or Health & Fitness; see below). **Price:** free.

> Wording rules for every listing and screenshot caption:
> - don't say "dispositivo médico", "clinicamente validado", "aprovado pela ANVISA", "garantido", "o melhor preço" or "economize X%";
> - don't promise that reminders always arrive;
> - don't show real people's health data.

## App privacy answers (App Store Connect)

| Question | Answer | Why |
|---|---|---|
| Do you or your third-party partners collect data from this app? | **No: "Data Not Collected"** | No data is sent off the device in a way the developer or partners can access. The native app has the catalogue bundled; no accounts, analytics, ads or crash reporting. |
| Tracking | No | No tracking SDKs or domains |

**Change these answers before adding any server, sync, analytics or crash reporting.**

Google Play "Data safety": "No data collected" and "No data shared", for the same reasons. Mention that data is stored
on the device and can be deleted in the app.

## Age rating (suggested answers)

The 2025 questionnaire asks about medical or wellness topics.

- **Medical or Treatment Information.** DoseCerta shows regulatory information about medicines (official catalogue)
  and the person's own schedule. It gives no diagnoses or treatment guidance.
  - Suggested answer: "Infrequent/Mild" rather than "None", to be safe.
  - Apple assigns the final rating, which may be 13+ or higher in some regions.
- No user-generated content shared with others, no unrestricted web access, no chat, no ads, no purchases.

## Medical-app requirements

**App Store guideline 1.4.1** puts extra scrutiny on medical apps that could give inaccurate data or be used to
diagnose or treat. It asks apps to remind users to check with a doctor, and to provide regulatory clearance if they
have it.

How DoseCerta stays on the safe side:

- No diagnosis, no dose calculation, no treatment advice. Reminders mirror what the person typed from the
  prescription; the app never changes doses and never suggests substitutions.
- "Consult your doctor or pharmacist" appears in onboarding, the medication page and the missed-dose note.
- Accuracy claims are limited to the official catalogue data, with its source date shown.

**ANVISA (Brazil).** Software as a medical device is regulated by **RDC 657/2022** (with RDC 751/2022). A
reminder, inventory and record-keeping app that doesn't diagnose, monitor physiological parameters or recommend
treatment is *probably* outside that scope, but **this needs a regulatory lawyer's confirmation**. It's added to
REGULACAO.md §3 as question 12. Don't describe the app as a medical device or as clinically validated.

**Apple guideline 5.1.3:** no HealthKit is used, and no health data is stored in iCloud by the app. (iOS device
backups are system behaviour; with encrypted storage on, they hold ciphertext only.)

## Before submitting (later)

1. The physical-device checklist (TESTE_APARELHO) passes, and encrypted storage is on (security report H1).
2. Legal review: REGULACAO §3, LGPD, the privacy policy text, the ANVISA SaMD question.
3. Your approval for the Apple Developer Program ($99/year).
4. In Xcode:
   - set the version and build;
   - archive → **Generate Privacy Report** (check that nothing undeclared appears);
   - upload to App Store Connect;
   - TestFlight internal testing first.
5. Final screenshots from the device, a support URL, and the "Review notes": explain that there are no accounts and
   all data is local, how to test (fictional medicine), and that no regulatory clearance is claimed or needed for the
   features shown.

## Sources

- Apple App Review Guidelines (1.4.1, 5.1.3): https://developer.apple.com/app-store/review/guidelines/
- Apple updated age ratings (13+/16+/18+; new medical/wellness questions): https://developer.apple.com/news/?id=ks775ehf · definitions: https://developer.apple.com/help/app-store-connect/reference/age-ratings
- Privacy manifest files: https://developer.apple.com/documentation/bundleresources/privacy-manifest-files · Capacitor: https://capacitorjs.com/docs/ios/privacy-manifest
- ANVISA RDC 657/2022 (SaMD) Q&A: https://www.gov.br/anvisa/pt-br/assuntos/noticias-anvisa/2022/software-como-dispositivo-medico-perguntas-e-respostas
