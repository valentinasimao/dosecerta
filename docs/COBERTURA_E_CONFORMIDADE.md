# Price data: coverage, frequency, cost and compliance (02/12/2026)

This answers the seven points of the 02/12 instructions. Figures computed from the published catalogue are marked
**(measured)**. Anything that depends on the real API is marked **(assumption)** until we see the first real
response.

## 1. What actually needs prices (measured)

| | Presentations |
|---|---|
| Whole official catalogue (ANVISA/CMED) | 26,635 |
| Hospital-only | 3,968 |
| Controlled (special prescription) | 5,360 |
| Biological | 1,007 |
| Inactive registration | 1,436 |
| Category unknown (not shown, by design) | 2,660 |
| **Shown with retail prices under DoseCerta's current conservative policy** (non-prescription 1,643 + prescription 10,561) | **12,204** |
| …of which with a barcode that identifies one presentation | **12,076** |
| Distinct active-ingredient combinations among those 12,076 | **1,087** |
| Distinct product names among them | 2,748 |

So under today's policy the target is about **12,000 presentations, not 26,635**.

**Correction (02/12, after the advisor's review):** this is **DoseCerta's own conservative policy**
(`regulatorio.json`), **not** a legal determination of what may be shown. Some exclusions rest on rules, others are
caution pending the lawyer, and one is just missing data. The number can go up after legal review (biologicals,
classified "unknown" items) or down (if prescription listings were considered promotional). See
`FONTES_ADICIONAIS.md` §2 for the category-by-category basis. Pharmacies also don't sell every registered presentation
online, and the real overlap will only be known from the first feed.

## 2. How long the Lomadee API needs

Lomadee allows **10 requests per minute** for the whole account. We use 9 per minute as a safety margin, which is
**540 requests per hour**. A GitHub job can run for at most 6 hours, so one daily run can make **about 3,200
requests**.

| Strategy | Requests per full pass | Time at 9/min | Can every price be refreshed daily? |
|---|---|---|---|
| One barcode per request (the advisor's table) | 12,076 | **22 h 22 min** | **No.** One pass takes 4 days, so most prices would be over 48 h old, shown as "Preços antigos" and never as current |
| One search per active ingredient, one page each **(assumption)** | 1,087 | **2 h 01 min** | Yes |
| Same, three pages each on average **(assumption)** | 3,261 | **6 h 02 min** | Barely (at the job limit) |
| Priority list of common continuous-use medicines (`consultas.txt`, 40 terms, current setting) | 40 to 120 | **5 to 14 min** | Yes |

**What this means:**

- One request per presentation is not viable for current prices. The advisor's calculation is right for that case.
- Searching by active ingredient is about **11 times cheaper**, *if* a search returns all presentations of that
  ingredient. Whether it does, and how many results per page, is only visible after sign-up (`--descrever`).
- Lomadee's search can return advertisers we aren't approved for. Those results are discarded, but the requests are
  still spent.
- Generating affiliate links also costs requests (one per link). We don't generate any while affiliate links are off.
- Running at full speed for 6 hours a day may not be what Lomadee intends, even within the limit. We should ask before
  doing it.

**Recommendation:**

- Start with the current 40 to 120 searches a day (about 14 minutes) to see real results.
- Then extend to the 300 to 500 most-used active ingredients (35 to 60 minutes a day).
- Go beyond that only if Lomadee confirms the usage is fine. A batch longer than about 30 minutes will move to its own
  scheduled workflow, so a code push can't cancel it.

## 3. Feeds first

- **Awin:** each approved pharmacy's product feed comes as **one download per day** (Create-a-Feed CSV, or the
  JSONL Enhanced Feed). It covers the pharmacy's whole online catalogue in a few minutes, whatever its size. For
  scale: one online pharmacy alone lists about 40,800 products on Cliquefarma.
- **Lomadee:** API only. It is used *like* a feed, in a daily cached batch, never per user search.
- **Aggregator partnerships (Cliquefarma, Consulta Remédios):** a single feed from an aggregator would cover many
  pharmacies at once.
  - Cliquefarma's public partner list includes Drogasil, Droga Raia, Pague Menos, Farmácia Indiana and Promofarma.
  - That would give us the RD Saúde chains, which neither affiliate network gives us.
  - This is the highest-value contact (see `MODELOS_PARCERIA.md`).
- **Order of preference:** a partner or aggregator feed, then an affiliate-network feed (Awin), then an affiliate API
  in a daily batch (Lomadee). One live request per user search is never used: it doesn't fit the rate limit, it
  would need a paid server, and it would tell a third party which medicine each user searched.

## 4. Expected frequency, size and cost

| | Value |
|---|---|
| Update frequency | Daily (08:41 UTC), plus whenever the workflow is run by hand |
| Freshness shown to users | Each offer carries the **source's** date; over 48 h old → shown only under "Preços antigos — não são atuais" |
| Offer files (example: 3 pharmacies × 8,000 matched presentations ≈ 24,000 offers × 0.54 KB measured per offer) **(assumption on counts)** | ≈ 13 MB per publication, in 100 shards of ≈ 130 KB |
| One price comparison in the app | Downloads 1 shard per source (≈ 130 KB each, less once compressed in transit) |
| Price history (points only when a price changes) | A few MB per year at that scale |
| GitHub Actions | **Free**: standard runners in public repositories (job limit 6 h) |
| GitHub Pages | **Free**: published site up to 1 GB, soft limit 100 GB of traffic per month (≈ 250,000 comparisons a month at the sizes above, before compression) |
| **Total cost now** | **R$ 0** |

Cost risks to decide later. Neither is triggered by the current plan:

1. **Repository visibility:** if the repository were made **private**, GitHub Actions would no longer be unlimited.
   A long daily Lomadee batch would exceed the free minutes and start costing money. Keep it public, or keep batches
   short.
2. **Hosting once monetised:** GitHub Pages may not be used as free hosting for a site run primarily as an online
   business or to facilitate commercial transactions. While prices are informational and affiliate links are off,
   that's fine. **Before switching on affiliate monetisation, move hosting** (for example a free static host whose
   terms allow commercial use, or a paid one). That decision needs your approval.

## 5. Cached or old prices are never shown as current

| Safeguard | Where |
|---|---|
| Each offer's "verified" time is the **source's** date (feed `last_updated`), or the moment the API returned it. Never the import time | `feeds.py`, `lomadee.py` |
| A cached API answer keeps its **original** fetch time | `rede.py` (`DiskCache`) |
| An offer with no date from the source is **never** shown as a current price | `engine.ts` (`undated`) |
| Over 48 h old → moved to "Preços antigos — não são atuais", without discounts or links | `engine.ts`, `PriceComparison.tsx` |
| Offers not returned in today's run are **dropped**, not carried over | `write_offers` replaces the whole provider folder |
| **New:** price files are never kept for offline use on the web, and old caches are deleted (service worker v3) | `public/sw.js` |
| **New:** the installed app reads the current files from the public site, not the copy frozen inside the package | `src/config/dados.ts` |
| History is labelled as history ("listado até dd/mm") and is never used as a current price | `PriceComparison.tsx` |

## 6. Redistribution and retention under the network terms

**Awin (Brazil publisher terms, August 2025), what they say:**

- Awin's licence to show advertiser material is to display it "sem modificações", only as needed to promote the
  advertiser within the network (10.1).
- Information and data obtained through the network may be used only for the contract's purposes; any other use or
  disclosure is prohibited (10.7).
- Advertiser material must be reproduced precisely and faithfully (9.2.11).
- On request from the advertiser or Awin, material must be removed immediately (4.6). On termination, all licences end
  and the material must be removed (15.2.1).
- **The terms don't mention product feeds, keeping price history or price-comparison sites.** Awin does say feeds are
  used mainly by comparison sites. Each advertiser's programme terms can add rules (e.g. Pague Menos doesn't list
  comparators among accepted affiliate types).

**Lomadee:** its terms and API rules are only visible inside an account. **Not verified.**

**Open questions to ask both networks before switching anything on.** They are included in the e-mail in
`MODELOS_PARCERIA.md` §0.

1. May the prices be published daily in **public static files** that the app downloads? Anyone could download those
   files in bulk; that's how a free static site works. **This is the key question.** If the answer is no, showing
   prices would need a server that only answers the app, which is a cost and needs your approval.
2. May we keep a **price history** (only price changes, up to 400 days) and show it to users?
3. May we send users **price-drop alerts**?
4. How fast must data be removed when a pharmacy leaves or asks?

**Already built to respect the rules we do know:**

- Prices are shown unmodified: package price, full price only when the source gives it, the source's name and date.
- **Removal within minutes:** set the store to `"aprovado": false` in `comerciantes.json` and run the workflow. Its
  offers disappear from the site, and **its whole price history is deleted** in the same run (new). The apps keep no
  offline copy (new).
- An empty history file replaces the published one, so removed data doesn't linger.

## 7. Nothing restricted is in the public repository (checked today)

| Check | Result |
|---|---|
| Whole git history scanned for keys and tokens (Awin feed URLs, GitHub/AWS/API-key patterns, private keys, `token=`/`apikey=` in URLs) | **None found** |
| `.env`, signing keys, Firebase/Google service files ever committed | **None** |
| Offer or feed data ever committed | **None.** Only `awin_sintetico.csv` (synthetic test data, labelled) and samples of public ANVISA/CMED open data |
| `.gitignore` | `public/ofertas/` (generated offers), `.env`, signing keys, and now `.cache/` (API responses) |
| Secrets in workflows | Only `${{ secrets.* }}` and `${{ vars.* }}` references, never values. Error messages never print URLs or tokens (tested) |
| `comerciantes.json` | Public on purpose: store names, public Awin merchant ids and domains. No credentials |

## 8. Integrations stay switched off until authorised

Three independent locks, all closed today:

1. **No credentials:** without `AWIN_FEED_URL` or `LOMADEE_TOKEN` in GitHub Secrets, the source isn't even contacted.
2. **New: global switch.** `comerciantes.json → "publicacao_habilitada": false`. With credentials added, the pipeline
   still only runs a **dry run**: it prints how many offers *would* be published and writes nothing. Tested.
3. **New: per-store approval.** Every store has `"aprovado": false`. A listed but unapproved store is refused and
   counted in the report. Tested, including a test that fails if the real file ever has publication on or a store
   approved.

Affiliate links have their own lock as well (`links_de_afiliado_habilitados: false` in `regulatorio.json`).

**What opens the locks:** you approve each step after the network approves the store, the four questions in §6 are
answered in writing, and the lawyer has reviewed (REGULACAO.md). Until then, the safe next step is a dry run with real
credentials. It shows coverage numbers without publishing a single price.
