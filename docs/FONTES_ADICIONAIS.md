# Additional price sources and open questions (02/12/2026)

This responds to the advisor's review of 02/12. **Research only:** no collection was run, nothing was built for it,
and no service was activated.

## 1. Collecting prices from pharmacy websites: site by site

The advisor is right that **authorised** automated collection of publicly displayed prices is not the same as
bypassing anti-bot protections. What decides it is each site's robots.txt, its terms of use, applicable law and,
best of all, written permission. Here is what was checked today. robots.txt says what crawlers may *fetch*; the terms
of use govern what may be *done* with the content.

| Pharmacy | robots.txt (product pages, generic bots) | Terms of use on copying or extraction | Status |
|---|---|---|---|
| **Drogasil** (RD Saúde) | **Not blocked.** Blocks query-string URLs, catalogue internals, search and checkout. No crawl-delay | Terms not located in today's search (only the privacy policy). Every page says prices and promotions are valid only for internet purchases | **Read the terms by hand, then ask RD Saúde in writing** |
| **Droga Raia** (RD Saúde) | Not checked today (same platform as Drogasil, likely similar) | Same group: same request | Ask with Drogasil |
| **Drogaria São Paulo** (DPSP) | **Not blocked.** The file says AI crawlers are "habilitados explicitamente" | Doesn't mention robots or scraping. **Forbids copying, distributing, sharing and reproducing content without DPSP's prior, express authorisation, and says the e-commerce databases belong to DPSP** | **Needs written permission** (also reachable through Lomadee) |
| **Drogarias Pacheco** (DPSP) | Same group | Same terms as DPSP | Same |
| **Pague Menos** | Not checked today | Terms not located (privacy policy only) | Read the terms; ask (also reachable through Awin) |
| **Panvel** | Not checked today | Terms not located. **Its site prices depend on the customer's address and company-scheme discounts**, so one collected price wouldn't be "the" price | Ask; prices vary per user |
| **Ultrafarma** | **Not blocked.** Blocks only `/api/` and checkout pages | Terms not located | Read the terms; ask |
| **Drogal** (for comparison) | — | **Explicitly forbids**: site information may not be altered, copied, *extracted* or used without prior written authorisation | **No**, unless authorised (prices available through Awin) |
| **Cliquefarma** (aggregator) | **Not blocked** (almost everything allowed) | Terms page didn't render in today's check | Partnership e-mail (best option) |

**Conclusions:**

1. Technically, most product pages are open to crawlers. Legally, the clearest terms (DPSP, Drogal) **require prior
   written authorisation** to copy, extract or reproduce content. Prices as plain facts may not be protected by
   copyright on their own, but the sites' terms and database claims, and unfair-competition rules, still apply. That
   question is for the lawyer, not for code.
2. So "authorised website data extraction" means: **ask each pharmacy for written permission to read prices from its
   site**, within limits it accepts (frequency, which pages, attribution). The question is now part of the pharmacy
   e-mails (`MODELOS_PARCERIA.md` §3, §4 and §6).
3. If a pharmacy says yes in writing, the technical side is small. The existing server-side code already has a
   polite rate limiter, cache, budget and the same regulatory gate. It would read only that pharmacy's public product
   pages, preferably their **structured product data** (the schema.org Product/Offer block many stores publish for
   search engines). It would respect robots.txt, identify itself, and never log in, solve CAPTCHAs or evade blocks.
   Not built: it waits for a written yes.
4. Even with permission, website prices can depend on CEP, login, company schemes or app-only discounts (Panvel
   says so openly). They would be shown as "preço no site da farmácia em dd/mm", never as the price every user will
   pay.

## 2. Legal basis of the "12,076" figure (correction)

**The number is not a legal limit.** It is the result of DoseCerta's conservative policy (`regulatorio.json`, set out
in `REGULACAO.md`). Category by category:

| Excluded group | Presentations | Basis | Type |
|---|---|---|---|
| Hospital-only (CMED list) | 3,968 | CMED marks them as restricted to hospitals. There is no consumer retail sale, so no retail price to show | **Factual** (regulatory status of the product) |
| Controlled (black stripe, prescription retention) | 5,360 | Online sale of controlled medicines remains prohibited (RDC 44/2009; the 2026 law kept it, as summarised in REGULACAO.md). We show no price and no link, to avoid steering people to an illegal online purchase | **Rule-based, plus caution.** Whether a neutral price list for controlled items is allowed is a lawyer question |
| Biological | 1,007 | RDC 96/2008 art. 11 §3: **advertising** of biologicals may not present price comparisons. Whether a neutral same-product list is "advertising" is open question 5 in REGULACAO.md | **Caution pending legal review** |
| Inactive or expired registration | 1,436 | The product isn't regularly marketable. Showing where to buy it would be unsafe | **Safety, plus regulatory status** |
| Category unknown (no stripe in the list) | 2,660 | The official list doesn't give the sale category, so we can't apply the right rule | **Data gap**: can be reduced by checking the classification |
| **Shown today** | 12,204 (12,076 with an unambiguous barcode) | Non-prescription: sortable. Prescription: neutral, alphabetical, no sorting, no discounts, no affiliate links | Policy |

**Neutral price information vs advertising:**

- RDC 96/2008 art. 18 says prices informed to the public are given in **lists** with fixed fields (commercial name,
  active ingredient, presentation, registration number, holder, price).
- ANVISA's clarification to CRF-SP (2009) said such lists are **not advertising** because they carry no advertising
  arguments or images.
- DoseCerta's prescription-medicine display is modelled on that: same presentation only, those fields, no
  promotional wording (a test enforces this), no sorting by price.
- **Open for the lawyer** (REGULACAO.md §3):
  - whether an aggregator showing several pharmacies' prices for the same product is an art. 18 list or an art. 11
    "comparison";
  - whether sorting or "potential saving" adds a promotional element;
  - whether commissions turn it into promotion.

  The "Economia potencial" line added this morning shows **only for non-prescription items** (`priceSorting` is
  false for prescription). That should be confirmed in the legal review too.

## 3. Serving commercial prices privately (no public files)

First, a clarification: **the price files are never in the GitHub repository.** They are generated during the
deploy and published only on the website (`public/ofertas/` is git-ignored). The exposure is the **website**: static
files anyone can download in bulk.

| Option | Bulk download possible? | Cost | Notes |
|---|---|---|---|
| Today: static files on GitHub Pages | Yes | R$ 0 | Fine for public data. For commercial feeds, only if the network says yes (question 5 in `MODELOS_PARCERIA.md` §0) |
| **Small serverless endpoint holding the prices, answering one presentation per request, rate-limited per IP.** Example: Cloudflare Workers + KV. The daily GitHub job writes the data there with a token stored in GitHub Secrets | Harder (one product per request, throttled); a determined scraper could still query product by product | **Free tier**: Workers 100,000 requests a day; KV 100,000 reads and 1,000 writes a day, 1 GB. Writing 100 shards daily fits | **Needs a new external account (free, no billing).** Your approval required. Also solves GitHub Pages' "no commercial site" limit for the price part |
| Same with Netlify Functions or Vercel (the repository already has a `netlify.toml` from an early version) | Same | Free tiers exist; limits not checked today | Same approval needed |
| Private GitHub Pages | — | Only on GitHub Enterprise | Not an option |

**Limits of any option:** whatever the app can read, a determined person can read too. For the web version there's no
reliable way to prove a request comes from our app. A private endpoint stops casual bulk copying and enforces rate
limits. It can't make data secret from users.

**Recommendation:** keep static files while the data is public or the networks allow it. If a network or partner
requires non-public delivery, the free serverless endpoint above is the first choice. It needs your approval for the
account, and stays at R$ 0 within the free tier.

## 4. Community-reported prices (future, design only)

**Already exists, locally:** each person can record what they paid ("Seus registros de preço"). It stays on the
phone and is used for the monthly estimate.

**Possible future step, an opt-in shared database:**

| Topic | Proposal |
|---|---|
| What is shared | Barcode (presentation), pharmacy (chosen from a list or typed), price paid, units, **month** (not day), and city **or** the first 3 digits of the CEP |
| What is never shared | No account, no name, no CPF, no device id, no exact location, no other medicines of the person, no time of day |
| Why so coarse | Under LGPD, a purchase linked to a person is **health data** (art. 11). Sending it unlinked and coarse makes re-identification hard. Even then, a shared price can reveal that someone in a small town bought a rare medicine, so rare items need minimum counts |
| Publication rule | Show a community price only when **at least 3 independent reports** exist for the same product, area and month (k-anonymity). Show the median, not individual reports |
| Quality and abuse | Outlier filter against the CMED ceiling and the other reports; rate limit per IP; reports expire after 90 days; pharmacy names from a fixed list where possible |
| Labelling | Three kinds of price, never mixed: **"Preço da farmácia"** (authorised current offer), **"Preço pago por consumidores"** (community median, with month and area), **"Preço máximo CMED"** (legal ceiling) |
| Regulatory | REGULACAO.md open question 6 (are user-reported prices subject to RDC 96/2008?). Same category rules apply (e.g. nothing for controlled medicines) |
| Infrastructure | Needs a small server and database, and moderation: the V0.6 cloud work, which is **on hold**. Free tiers would cover a beta |
| Consent | A separate opt-in toggle per report ("Compartilhar anonimamente…"), off by default, explained in plain words in the privacy policy |

Nothing is built. It becomes a candidate once V0.6 (cloud) is approved and the lawyer has answered question 6.

## 5. Consistent Android test signing key

Investigated and prepared: see `BUILDS_DE_TESTE.md` § "Signing".

- **Workflow support is in place** and inactive until a secret is added. Tested here with a throwaway key.
- **Your choice:** (a) I generate the key and send it to you, or (b) you generate it on your computer once Android
  Studio is installed.
- Also changed: test APK downloads are kept for **7 days**, not 90. In a public repository any signed-in GitHub user
  can download artifacts, so the permanent copy goes in a private draft release.

## Contacts for the partnership e-mails

| Company | Legal entity (public records) | Channel |
|---|---|---|
| **Cliquefarma** | CliqueFarma Drogarias Online Ltda., Rua Voluntários da Pátria 2.820 cj. 58, São Paulo-SP. Site footer: Afya Participações S.A. | https://www.cliquefarma.com.br/contato (choose the business/partnership subject). Also LinkedIn (Cliquefarma / Afya), asking for partnerships |
| **Consulta Remédios** | Drogarias On Line Agência de Farmácias Ltda., CNPJ 08.434.085/0001-28, Curitiba-PR | "Canais de Contato" at consultaremedios.com.br, and the company's LinkedIn page, asking for business development or partnerships |
| RD Saúde (Drogasil, Raia) | Raia Drogasil S.A. | atendimento@drogasil.com.br (customer service: ask them to forward to partnerships/e-commerce) |
| Panvel | Grupo Dimed | sac@panvel.com.br (ask them to forward) |
| DPSP (São Paulo, Pacheco) | Drogaria São Paulo S.A. | Through Lomadee first; LinkedIn "Grupo DPSP" |

No e-mail address for partnerships was published by Cliquefarma or Consulta Remédios in what was found today. Use
the contact forms, which leave a record.
