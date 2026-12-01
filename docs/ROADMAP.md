# Roadmap and status

## V0.3 (branch `v0.3-dev`; V0.2 tagged `v0.2.0`)

| Area | Status |
|---|---|
| Search | ✅ Form filters with counts (comprimidos/cápsulas, seringas, injetáveis, gotas, xaropes/soluções, inalatórios, cremes, adesivos, colírios). Results grouped by product and manufacturer, with each presentation kept separate. No prices in mixed-brand result lists. |
| CMED vs retail | ✅ The CMED ceiling has its own card ("Preço máximo ao consumidor (CMED)") and never sits alongside offers. Pharmacy offers, your own records and old prices are separate sections. |
| Pharmacy research | ✅ docs/PESQUISA_FARMACIAS.md lists 13 sources with links and includes a PT-BR partnership email. **No free, authorised real-time API exists.** The legitimate route is affiliate product feeds (Awin, Lomadee) after approval. |
| Netlify/ScaleSERP | ✅ Removed. No paid API, no backend required. |
| Provider architecture | ✅ Each provider has its own timeout, cache and maximum age, and failures are isolated. Money is in integer centavos. Expired offers are kept apart. Nothing is ever simulated. |
| Awin provider | 🟡 Built and tested with synthetic data. It switches on when the `AWIN_FEED_URL` secret exists, **once Valentina's account is approved**. |
| Lomadee provider | 🟡 Registered as "aguardando credenciais". The converter waits for the API docs and confirmation that responses carry EAN. |
| EAN-first matching | ✅ Four levels: exact / probable / uncertain / different. Only exact matches are shown. |
| Comparison UI | ✅ Sort (where the policy allows), CEP, verification time, discount conditions, unavailable states, plain links to pharmacy searches. |
| Treatment quantity optimiser | ✅ Whole packs, excess units, delivery and total, using the needed quantity from your own schedule (7–90 days or to the end date, minus stock). An unknown delivery cost means an unknown total. |
| Compare from inventory/alerts | ✅ The medication page and low-stock alerts link to the comparison for that exact presentation. |
| Community prices | 🟡 Recorded locally ("Registrar preço": paid or seen). The shared, moderated version is designed (docs/ARQUITETURA.md) but not active. |
| Regulatory layer | ✅ `src/config/regulatorio.ts`, per category. Conservative for biological, controlled and prescription medicines. Affiliate links are off everywhere. See docs/REGULACAO.md (11 open legal questions). |
| IndexedDB + safe migration | ✅ IndexedDB is primary, localStorage is a mirror, migration is automatic, and the app recovers from whichever copy survives. Persistent storage is requested. |
| Treatments | ✅ Start and end dates; continuous or temporary. Reminders, forecasts and the calendar stop at the end date. "Covers until the end" indicator. |
| Inventory history | ✅ Stock movements (purchase, adjustment, dose) per medication. |
| Monthly spending | ✅ New `#/gastos` page, from purchases and paid records. |
| Forms/units | ✅ Adds ampola, frasco, caneta, dose (inhalers), adesivo; the unit is chosen from the catalogue presentation. |
| Calendar | ✅ Start/end dates, privacy-friendly titles option, stable UIDs. |
| Capacitor prep | ✅ `capacitor.config.json` and `platform.ts`; plan in docs/INFRA_E_NATIVO.md. Not installed yet (no cost, but needs Xcode/Android Studio). |
| Cloud schema | ✅ Draft: `supabase/migrations/0001_esquema_inicial.sql`. Public catalogue, public offers and private health data are in separate schemas, with RLS. Not applied. |

## Blockers (not code)

1. **Affiliate approval.** Awin and Lomadee are handled by Valentina; see docs/AFILIADOS_GUIA.md. Until then the app
   shows "Nenhum preço atual disponível" plus your own records. That is intended.
2. **Legal review** (Brazilian health-regulation lawyer) before enabling affiliate links, retail listing for
   biologics, or price sorting for prescription medicines. The questions are listed in docs/REGULACAO.md.
3. **No physical iPhone test yet.** Everything was tested in headless Chrome at phone size. The checklist is below.
4. **Accountant** before earning commissions (CPF vs CNPJ/MEI).

## Known limitations

- Offline barcode lookup works only for codes looked up before. A code never looked up needs a connection.
  Pre-downloading all barcode shards (~1 MB) is possible later as an opt-in.
- In-app notifications fire only while the app is open. The calendar (.ics) is the reliable option until the native
  app.
- Products outside CMED price regulation aren't in the catalogue; they fall back to manual entry.
- 3.4% of presentations have a pack quantity the parser can't read with confidence, so it's left blank.
- Reference/generic status, leaflets and Farmácia Popular eligibility are not ingested yet.

## Physical device checklist (iPhone)

1. Safari → Share → Add to Home Screen → open from the icon.
2. Escanear → scan a box → the official presentation appears → add it. Dose and times must be empty.
3. Add a temporary treatment with an end date. The forecast and calendar stop at that date.
4. Close the app for a day, reopen it, and confirm the data is still there (IndexedDB + persistent storage).
5. Airplane mode → Buscar still works (after one online search). Pages opened before still open.
6. Product page → "Registrar preço" → the record appears under "Seus registros" and in Gastos.

## Next milestones

| Version | Goal | Depends on |
|---|---|---|
| V0.3 🟡 | Price comparison architecture, regulation layer, treatments, IndexedDB | Affiliate approval for real offers |
| V0.4 | Accounts, sync, family sharing (Supabase free tier) | LGPD consent design |
| V0.5 | Native shell (Capacitor) with local notifications; native scanner | Mac with Xcode (free); stores later |
| V0.6 | Shared community prices with moderation | V0.4 accounts, legal review |
| V1.0 | Public beta in Brazil | LGPD + regulatory review |
| V1.x | App Store / Google Play | Apple $99/year and Google $25 (only after approval) |
