# Real pharmacy prices: access status and next steps (02/12/2026)

This document responds to the reprioritisation of 02/12/2026: real prices and the cheapest-pharmacy comparison are now
the top priority. It updates `PESQUISA_FARMACIAS.md` (the full source-by-source report) with what was re-checked
today.

## Bottom line

- **No real price can be shown until you create accounts.** Every authorised source is either an affiliate network
  where the publisher has to sign up and be approved, or a company we would have to sign a partnership with. Neither
  can be done on your behalf.
- **Fastest route:** Lomadee and Awin.
  - Both are free to join and take up to about 10 working days to approve you.
  - **Lomadee:** Drogaria São Paulo and Drogarias Pacheco.
  - **Awin:** Pague Menos, plus several smaller chains.
- **Coverage gaps:**
  - **Drogasil:** listed by a third-party directory as having an affiliate programme; the network has to be confirmed
    after sign-up.
  - **Droga Raia:** its programme was shown as **inactive**.
  - **Ultrafarma:** no programme found.
  - **Panvel:** only third-party mentions of a programme; unverified.
- **Prices are national online prices, not per CEP.** Neither network provides prices by CEP. Each offer will show
  the online price, the delivery fee where the feed has one, and when the source last updated it.
- **New lead (free, slow):** state government price apps built from electronic invoices (NFC-e).
  - These are real shelf prices, including medicines, by establishment.
  - They have no public API. Access would need a formal request to each state's Fazenda (see §3).
  - The apps' websites must not be scraped.

## 1. Accounts you need to create (in this order)

| # | Account | Link | Cost | What you need | Unlocks |
|---|---|---|---|---|---|
| 1 | **Lomadee** (affiliate) | https://www.lomadee.com.br (Cadastre-se) | Free | CPF, Pix key, the DoseCerta website address as your "site/app" | Drogaria São Paulo, Drogarias Pacheco (up to 7%), Promofarma (9%); product search API |
| 2 | **Awin Brasil** (publisher) | https://ui.awin.com/publisher-signup/br/step1 | Small **refundable** deposit at sign-up | CPF (+ PIS) or CNPJ for payment; description of DoseCerta as a price comparator | Pague Menos, Drogaria Catarinense, Farmácias Indiana, Farmácia Preço Popular, Drogal, Drogaria Venancio, Promofarma |
| 3 | After approval: apply to each pharmacy programme inside both networks | (inside each network) | Free | Same description | Each pharmacy approves separately (can take weeks) |

**Decision for you: pessoa física or CNPJ.** Some programmes refuse individual affiliates. Pague Menos's programme
page does not list price comparators among accepted affiliate types, and an earlier read of its Portuguese terms
found individual affiliates excluded. A MEI registration would solve that, but MEI has a **monthly tax (DAS)**, so
it is a cost and needs your approval. Start as pessoa física and see which programmes accept you.

**When you describe DoseCerta to the networks, use this text:**

> "DoseCerta é um aplicativo gratuito que ajuda famílias a organizar medicamentos de uso contínuo e comparar o preço
> do mesmo produto (mesmo código de barras) entre farmácias online. Mostramos o preço do anunciante, o frete e a
> data da atualização, ao lado do preço máximo oficial (CMED). Não exibimos publicidade de medicamentos sob
> prescrição e não vendemos dados pessoais."

**After approval, send me:**

- **Lomadee:** the **API token**. Find it under your name, then "Credenciais de API".
- **Awin:** your **publisher ID** and a **feed download link**.

**Never paste these into the app, the website or the public GitHub repository.** They go into GitHub's private
repository secrets (instructions in `AFILIADOS_GUIA.md`). The monthly pipeline then downloads offers on GitHub's
servers, and the app only receives the resulting price list.

## 2. Status of every source requested

| Source | Authorised access? | Cost | Medicine prices? | Coverage / update | Status |
|---|---|---|---|---|---|
| **Lomadee** (network) | Yes. Product API with a token, **10 requests/minute** | Free | Yes, for approved advertisers | National online price; no reliable way to refresh one product by id | **Sign up (1)** |
| **Awin** (network) | Yes. Product feeds (CSV/JSONL) per approved advertiser | Refundable deposit | Yes, if the advertiser publishes a feed | National online price; feed has `last_updated`, delivery cost, stock, EAN (when filled) | **Sign up (2)** |
| Drogaria São Paulo | Via Lomadee: up to 7% CPA, 30-day cookie | Free | Through the Lomadee API | Online | Apply after (1) |
| Drogarias Pacheco | Via Lomadee (same group as DSP) | Free | Same | Online | Apply after (1) |
| Pague Menos | Via Awin: 5% CPA, 14-day cookie. Comparators **not** among the listed allowed types | Free | If it publishes a feed | Online | Apply after (2) and ask explicitly about comparators |
| Drogasil | Listed by third-party directories as having a programme. The network must be confirmed after sign-up | — | — | — | Check inside Lomadee after (1) |
| Droga Raia | Programme previously shown as **inactive** | — | — | — | Partnership request |
| Panvel | Only third-party mentions; not found on Awin or Lomadee | — | — | — | Partnership request |
| Ultrafarma | No affiliate programme found | — | — | — | Partnership request |
| Consulta Remédios | No public API or affiliate programme. It is itself a marketplace and comparator | — | — | — | Partnership request only |
| Cliquefarma | No public API. It is itself a comparator | — | — | — | Partnership request only |
| Buscapé | The old developer API from the Buscapé/Lomadee era is no longer documented | — | — | — | Not a route |
| Google Shopping "data providers" | Google has **no public shopping search API**. Third-party "Shopping APIs" are paid scraping services | Paid | — | — | **Not a route** (scraping, cost) |
| ANVISA / CMED | Yes, open data | Free | **Ceiling price only**, not a selling price | Monthly | Already in the app |

The partnership request text is already written in `PESQUISA_FARMACIAS.md` §"Partnership request". It has to be sent
from **your** dedicated support e-mail.

## 3. New lead: government price data from electronic invoices (NFC-e)

Several states publish real selling prices taken from consumer invoices, including medicines, by establishment:

- **Paraná:** "Menor Preço – Nota Paraná". Prices are updated in real time from NFC-e records, and every sale is
  registered whether or not the buyer gives a CPF.
- **Bahia:** "Preço da Hora Bahia". More than 500,000 products from about 240,000 establishments, with price history.
- **Rio Grande do Sul:** "Menor Preço" (Nota Fiscal Gaúcha), more than 300,000 establishments.
- **Espírito Santo:** uses the Paraná app.

These are exactly the "real price at the pharmacy, near the user's CEP" data the advisor's mock-up shows. But:

- **No public API exists.** The only "clients" found online scrape the websites, which we must not do.
- **The authorised route is institutional:** a formal request to each state's Secretaria da Fazenda for a data
  agreement or an open-data release, possibly under the Lei de Acesso à Informação. It costs nothing, but it is slow
  and uncertain, and it would cover only those states.
- **Recommendation:** send a short request to SEFAZ-PR and SEFAZ-BA in parallel with the affiliate sign-ups. This is
  your decision, because it is an official contact made in DoseCerta's name.

## 4. What is already built vs. what is missing

| Phase 2/3 item | Status in the code |
|---|---|
| Search by name or barcode | Done (catalogue + scanner) |
| Match identical products by EAN, strength, form, pack size | Done (`prices/matching.ts`, `units.ts`; ambiguous EANs quarantined) |
| Compare across pharmacies, sort by total cost, savings | Done (`engine.ts`, `optimizer.ts`, `PriceComparison.tsx`) |
| Delivery fee, availability, "updated at", CEP coverage field | Done in the data model. CEP-dependent prices: no source provides them yet |
| Link to the pharmacy product page; affiliate link only where regulation allows | Done (`regulatorio.json` policy) |
| Selling price clearly separated from the CMED ceiling | Done |
| Low stock → search offers | Partly: the medicine page links to its catalogue entry with prices; a direct "buscar ofertas" button on the low-stock warning is missing |
| Awin feed import | Done (`pipeline/ofertas/feeds.py`), waiting for a feed |
| Lomadee import | **Not written.** The API's field list is only visible after sign-up; writing it blind would be guesswork |
| Price history, price-drop alerts, monthly spend estimate | **Not built** |

## 5. What I will build next, and when

**Now, without accounts (no invented prices):**

1. A "Buscar ofertas" button on low-stock warnings that opens the price comparison for that medicine.
2. **Monthly spend estimate:**
   - Built from the person's own recorded purchase prices and the dose already entered.
   - When no price is recorded, it says so and never guesses a price.
   - It shows "até R$ X" using the CMED ceiling where useful, always labelled as a ceiling.
3. **Local price history:** each real offer the app receives is stored with its date, so history starts on the first
   day a source is connected.

**As soon as you send a Lomadee token or an Awin feed:**

4. The Lomadee importer, written against the real API responses, and the Awin feed connected.
   - Both run in the monthly or daily pipeline on GitHub, never in the app.
   - First milestone: real prices for the top 200 medicines in the catalogue from at least one pharmacy, displayed
     with their source and timestamp.
5. Price-drop alerts:
   - Run on the device, comparing new prices against the stored history.
   - Off by default.
   - Neutral wording that never encourages buying more than prescribed.

## 6. Regulatory reminders (unchanged, see REGULACAO.md)

- Affiliate approval does **not** mean regulatory compliance.
- RDC 96/2008 restricts advertising of prescription medicines. The current policy is:
  - prices are shown;
  - affiliate links appear only for non-prescription items;
  - biologicals, controlled medicines and hospital-only medicines get no link;
  - no promotional wording.
- Some programmes pay 0% on certain medicines (e.g. Drogal on GLP-1 drugs). Commission must never influence ordering:
  results are always sorted by total cost.
- A lawyer's review is still required before monetisation is switched on.

## Sources

- Lomadee programme pages: Drogaria São Paulo (up to 7% CPA, 30-day cookie), Promofarma (9% CPA).
- Lomadee API limits: 10 requests/minute; no reliable per-product refresh.
- Awin merchant profiles:
  - Pague Menos (merchant 64086): 5% CPA, 14-day cookie, allowed types;
  - Drogal (68224): 4%, 0% on GLP-1 medicines;
  - Farmácia Preço Popular (123268): 5.6%;
  - Drogaria Catarinense (123266);
  - Farmácias Indiana (122836).
- Awin Brazil publisher sign-up: https://ui.awin.com/publisher-signup/br/step1
- Paraná Menor Preço (fazenda.pr.gov.br); Preço da Hora Bahia (ba.gov.br, Portaria SEFAZ-BA nº 42/2020); RS
  Menor Preço (gov.br state services); third-party note that precodahora.ba.gov.br has no public API.
