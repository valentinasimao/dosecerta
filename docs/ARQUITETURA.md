# Architecture (V0.4)

## Data areas: kept apart on purpose

| Area | Where today | Where later (V0.4, optional) | Who can read |
|---|---|---|---|
| **Public catalogue** (ANVISA/CMED) | Static files `public/catalogo/` → browser cache + IndexedDB `dosecerta` | `catalogo.*` schema | Everyone |
| **Public pharmacy offers** (authorised feeds) | Static files `ofertas/<provider>/`, generated at deploy time from secrets | `ofertas.*` schema | Everyone |
| **Private health data**: profiles, medications, schedules, dose events, stock movements, purchases, price records, notification settings | IndexedDB `dosecerta-pessoal` (primary) + localStorage mirror, on the device only | `app.*` schema with Row Level Security | Only the account and explicitly granted caregivers |

The draft cloud schema with RLS policies is in `supabase/migrations/0001_esquema_inicial.sql` (not applied). Its
private tables mirror the local model, so sync can be added without rebuilding the app:

| Local (`src/lib/types.ts`) | Cloud (`app.*`) |
|---|---|
| `Profile` | `perfil` (+ `acesso_cuidador` for family sharing) |
| `Medication` (+ `startDate`/`endDate`, `barcodes`, `catalogo`) | `medicamento` + `esquema` |
| `DoseLog` | `evento_dose` (unique per med/day/time: no duplicate confirmations) |
| `StockEvent` | `movimento_estoque` |
| `PriceRecord` (on a med) + `PriceReport` (from the catalogue) | `compra` |
| `settings` | `preferencia_notificacao`, `consentimento` |

## Local persistence (`src/lib/persist.ts`, `src/lib/store.ts`)

V0.4 changes:

- **Start-up gate:** the app renders a loading screen until reconciliation ends, with a 4 s timeout if IndexedDB
  never answers. Changes made before that are queued.
- **Revisions:** every save increments `dosecerta:v1:rev` (also stored in the snapshot). If another tab saved a
  higher revision, its data is loaded before applying this tab's change.
- **Conflicts:**
  - When the copies differ, the newer one wins (by revision, then by time).
  - The other copy is stored in the `copias` store, or in a localStorage key as a fallback. If it can't be stored
    anywhere, **nothing is overwritten**.
  - Unreadable snapshots are kept before anything replaces them.
  - Copies are shown in Seus dados.
- **Stock ledger:** every change to `stock` writes a `StockEvent` (reason, delta, before/after, link to the dose log
  or purchase). `DoseLog.deducted` makes undo exact.

- IndexedDB is the primary copy. localStorage is a synchronous mirror, so the first screen draws instantly and
  V0.1/V0.2 still find the data.
- **Migration:** on first start of V0.3, existing localStorage data is copied into IndexedDB. Nothing is deleted.
- **Recovery:** if localStorage is cleared or corrupt but IndexedDB is intact, the app restores from IndexedDB. The
  damaged copy is kept under a recovery key.
- Without IndexedDB (rare), the app keeps working on localStorage only.
- `navigator.storage.persist()` is requested to reduce eviction (important on iPhone).
- **Backups** (Perfis → Exportar) contain everything: profiles, medications, doses, stock movements, purchases, price
  records. Imports are validated first, and the data they replace is kept.

## Price engine (`src/lib/prices/`)

```
PriceQuery (one catalogue presentation: GGREM + EANs)
   │
   ├─ provider: awin     → static feed files (pipeline/ofertas, server-side)
   ├─ provider: lomadee  → (converter pending — needs API docs after sign-up)
   └─ provider: reported → the person's own records (purchases + "Registrar preço")
   │      each provider: own timeout (8 s), own cache, own max age; failure isolated
   ▼
engine.fetchAllOffers → valid offers only (integer centavos > 0, sane dates) → dedupe
   ▼
matching.matchOffer   → 'exact' only (EAN/GTIN; 13/14-digit variants) — others dropped and counted
   ▼
regulatory policy     → which parts may be shown for this medicine's category
   ▼
optimizer             → whole packages for the needed quantity, excess, delivery, total
```

**Offer** fields (`src/lib/prices/types.ts`):

- **Identity:** `pharmacyId`, `pharmacyName`, and `product` (EAN, name, active ingredient, manufacturer, strength,
  form, route, package quantity, source product id).
- **Price:** `packagePrice` and `fullPrice`, in **integer centavos**.
- **Delivery:** `deliveryFee`, `freeDeliveryFrom` and `deliveryDays`.
- **Availability and reach:** `availability` and `coverage`.
- **Links:** `url` (plain) and `affiliateUrl` (used only if the policy allows).
- **Provenance:** `verifiedAt` and `source`.
- **Conditions:** `condition` (membership / coupon / loyalty / PBM).

**Rules enforced in code and covered by tests:**

- A price is never invented. If no provider has one, the screen says so.
- Expired offers (older than the provider's max age; 48 h for feeds) appear only under "preços antigos".
- Unknown delivery cost means the total is unknown: it is sorted last and never treated as zero.
- The needed quantity comes from the person's own schedule (`unitsNeeded`). The app never changes dose or duration.
- Different pack sizes of the same product are compared **per unit only**. Different brands are never compared.

### Matching levels (`matching.ts`)

| Level | When | Shown as an offer? |
|---|---|---|
| exact | Same EAN/GTIN (incl. leading-zero 14-digit form) | Yes |
| probable | No EAN; same ingredient, strength, form and manufacturer | No (kept for future review tools) |
| uncertain | Missing data, or a different EAN without other evidence | No |
| different | Ingredient, strength, form, route or manufacturer differs | No |

## Community price reports (prepared, not active)

- **Today:** "Registrar preço" on a product page stores a `PriceReport` on the device. It records barcode, pharmacy,
  units, total in centavos, date, paid/seen, and optional city/UF. Nothing is uploaded.
- **Later:** an opt-in "share anonymously" option posts to `ofertas.relato_preco`.
  - **No health data:** no CPF, prescription or name. The report carries no link to the person's medications. A salted
    account hash is kept only for rate limiting.
  - **Moderation:** reports start as `pendente` and become visible only when approved, automatically (consistent
    with other reports and within the CMED ceiling) or manually.
  - **Duplicates:** one report per account × EAN × pharmacy × day.
  - **Freshness:** shown with their date, and dropped from summaries after 90 days.
  - **Fraud:** rate limits per account hash; outliers above the CMED ceiling or far below the median are held for
    review; there is no reward for reporting.
  - **Labelling:** always "preço informado por usuários", never a live offer.

## Search

The whole catalogue is searched in the browser: name, partial name, ingredient (accents optional), manufacturer,
dose, form, pack quantity and barcode.

- **Form filters:** comprimidos/cápsulas, seringas, injetáveis, gotas, xaropes/soluções, inalatórios, cremes,
  adesivos, colírios.
- **Grouping:** results are grouped by product and manufacturer, and every presentation stays separate.
- **No prices** in mixed-brand results.

## Units (`src/lib/units.ts`)

`presentationCount(item)` gives the counted unit and the package size from the official description, or `null` with a
reason. `checkUnits(med, item)` allows purchase calculations only when the medication's unit equals the package's unit
and the size is known. No conversions are assumed.

## Native reminders (`src/lib/native/`)

- `schedule.ts`: pure planner (repeating vs one-shot, iOS limit).
- `notifications.ts`: Capacitor sync on start, on change and on resume.
- `lock.ts`: optional app lock.

Details are in NATIVO.md.

## Inventory units

The units are comprimido, cápsula, seringa, ampola, frasco, caneta, mL, gota, dose (inhalers), sachê, adesivo,
aplicação and unidade. From the catalogue, the unit is chosen from the presentation (e.g. aerosol → dose, pen →
caneta). Dose and schedule are always typed by the person.
