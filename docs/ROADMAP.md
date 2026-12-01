# Roadmap and status

## Where we are (V0.2, steps 1–3 done)

| Step | Status |
|---|---|
| 1. Preserve V0.1 | ✅ Tagged `v0.1.0`, work on branch `v0.2-dev`. V0.1 data and backups load unchanged (tested). Unreadable data is now kept and a warning is shown instead of silently starting over. Backups are validated before import, and the replaced data is kept. |
| 2. Official catalogue | ✅ Pipeline + monthly GitHub Action. Catalogue built from the CMED list of 09/10/2026 and ANVISA's registration file: 26,635 presentations, 8,532 products, 27,731 barcodes; 26,634 joined to ANVISA registration status. |
| 3. Scanner → catalogue | ✅ Scan → official presentation(s) → confirm → form pre-filled (name, ingredient, strength, unit, pack size, barcodes) → the person enters dose, times and stock. Multiple barcodes per medication. Unknown code → search by name (the code is carried along) or manual registration. Code already on one of your meds → register a new box. |
| 4. Buscar over the catalogue | 🟡 Started, because the scanner needed it: search over the whole catalogue (name, partial name, no accents, ingredient, manufacturer, dose, form, barcode), grouped by product, plus a product page with presentations, regulatory data and the PMC by ICMS rate, labelled as a ceiling, not a price. Still to do: filters (form, pack size), reference/generic labelling. |
| 5. Pharmacy price integrations | ⏳ Next: research each source (APIs, affiliate feeds, terms) and define the provider interface. No paid API without approval. |
| 6. Like-for-like comparison | ⏳ Needs real offers from step 5. The maths (price per unit, packs needed, total with delivery) will be built and tested first with labelled illustrative data. |
| 7. iPhone hardening | ⏳ IndexedDB for personal data, persistent storage request, install instructions, safe-area/keyboard review, physical iPhone test. |
| 8. Calendar fixes | ⏳ Start/end dates, temporary treatments, privacy titles, stable UIDs for updates. |
| 9. Cloud architecture | ⏳ Supabase schema + RLS (design only, optional). |
| 10. Reliable notifications | ⏳ Web Push vs Capacitor comparison. |
| 11–12. Reliability & tests | ⏳ Ongoing. |

## Known limitations and blockers

- **No physical iPhone test yet.** The scanner uses the browser's own reader on Android Chrome and ZXing (JavaScript)
  on iPhone Safari. Everything was tested in headless Chrome with a phone-sized screen, with codes typed in, because
  there's no camera there. A real-device checklist is below.
- **Personal data is still in `localStorage`.** iOS Safari may clear site data for sites not added to the Home
  Screen after ~7 days without use. Migrating to IndexedDB with `navigator.storage.persist()` is step 7. Until then,
  install the app on the Home Screen and export backups.
- **No retail prices.** The CMED PMC is a legal ceiling and is always labelled as such. Real offers need authorised
  sources (step 5).
- **Offline scanning works only for codes looked up before.** Offline, every screen opens, catalogue search works
  once the index has been downloaded, and product pages and barcodes that were opened before still open. A barcode
  that was never looked up needs a connection: about 1 MB per shard family would have to be pre-downloaded. That is
  planned with step 7.
- **Products outside CMED price regulation** (some OTC/notified products, supplements, cosmetics) aren't in the
  catalogue. Their barcodes fall back to manual registration.
- **3.4% of presentations** have pack quantities the parser can't read with confidence. The quantity is left blank.
- **Reference-medicine status, package leaflets and Farmácia Popular eligibility** need other ANVISA/Ministry of Health
  datasets, not yet ingested.
- **The workspace that builds the app can't reach gov.br.** The GitHub Action can (no credentials needed). This
  version's files were supplied manually and verified by SHA-256.

## Physical device checklist (please run on an iPhone)

1. Safari → open the site → Share → Add to Home Screen → open from the icon (standalone, no Safari bars).
2. Escanear → Abrir câmera → allow → scan a medicine box → the official presentation appears.
3. Repeat inside the installed app (iOS asks for camera permission separately for Home Screen apps).
4. Deny the camera once → the message offers typing the code instead.
5. Airplane mode → Buscar still finds medicines (after one online search); a product page opened before still opens.
6. Add a medication from a scan → dose and times start empty and must be typed in.

## Product milestones

| Version | Goal | Depends on |
|---|---|---|
| V0.1 ✅ | Working tracker | — |
| V0.2 🟡 | Official catalogue, scanner, catalogue search | ✅ done; iPhone hardening and calendar fixes remain |
| V0.3 | Automatic pharmacy price comparison | authorised data sources |
| V0.4 | Accounts and sync (Supabase) | RLS + consent design |
| V0.5 | Reliable notifications | Web Push or native shell |
| V1.0 | Public beta in Brazil | LGPD review |
| V2.0 | Native apps | App Store / Play accounts |
