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

**After approval: never paste a token or feed link into a chat, e-mail, the app or the repository.** Add it
yourself to GitHub's encrypted secrets (§8). The daily job uses it on GitHub's servers, and the app only ever
receives the resulting price list.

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

Partnership request templates, one per recipient (including the state Fazendas), are in `MODELOS_PARCERIA.md`. They have to be sent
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

## 4. What is built (updated 02/12/2026, second round)

| Item | Status |
|---|---|
| Search by name or barcode | Done |
| Match identical products by EAN, strength, form, pack size | Done (ambiguous barcodes quarantined) |
| Compare across pharmacies, sort by total cost | Done |
| **Potential saving** (highest vs lowest current package price) | **New:** shown when two or more pharmacies have a current price |
| Delivery fee, availability, "updated at", CEP field | Done. No source provides CEP prices yet |
| Selling price separated from the CMED ceiling | Done |
| **"Buscar ofertas"** from the home list (low or out of stock), Alertas, the medicine page and Gastos | **New** |
| **Monthly spend estimate** (next 30 days) | **New:** prescribed schedule × last price *you* recorded as paid. Medicines without a recorded purchase show "sem preço registrado" and are left out of the total |
| **Price history** | **New:** built daily from published real offers, kept 400 days, shown as "Histórico de preços (90 dias)". Nothing is filled in for days without data |
| **Price-drop detection** | **Prepared** (`priceDrops`), not switched on |
| **Server-side integration** | **New:** a single regulatory gate for every source (`build_offers`). Lomadee client with a 9-requests-per-minute limit, disk cache, retry and backoff, a per-run request budget, and errors that never show the URL or token. Runs in the daily GitHub job only when configured |
| Unified engine | Each source is one entry in `PROVIDERS` (app) and one adapter feeding `build_offers` (pipeline). Adding a pharmacy never touches the comparison or the rules |
| Lomadee field mapping | **Unverified** until the first real response: run `--descrever` (prints field names only) |

## 5. Why feeds instead of one API call per search

| | Downloadable feed (Awin), processed daily | API call on every user search (Lomadee live) |
|---|---|---|
| Rate limits | One download per day for every user | Lomadee allows 10 requests/minute **for the whole account**: with about 10 people searching at once, everyone else waits or fails |
| Credentials | Stay on GitHub's servers | Would need our own always-on server to hide the token (never in the app). That's a paid hosting decision |
| Cost | R$ 0 (GitHub Actions + Pages) | A server: not approved |
| Speed for the user | Instant (static files near the user) | Depends on the network and the source |
| Freshness | Daily; each offer shows when the source last updated it | Live |
| Privacy | The source never sees what the user searched | Every search reveals a medicine to a third party |
| Coverage | Whole catalogue the advertiser publishes | Only what is searched |

**Decision:** use feeds wherever a network offers them (Awin). Where only an API exists (Lomadee), use it like a
feed: a daily, rate-limited batch over a fixed list of common continuous-use medicines (`consultas.txt`), with
answers cached between runs. That gives 120 requests a day, about 14 minutes; a longer list is covered over several
days. A live per-search API would only make sense with a server and a source that allows the traffic, which needs
your approval.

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

## 7. How to add credentials to GitHub (no one else needs to see them)

Do this yourself, on github.com, logged in as the repository owner:

1. Open https://github.com/valentinasimao/dosecerta, then go to **Settings → Secrets and variables → Actions**.
2. **Secrets** tab → **New repository secret**. Secrets are encrypted: after saving, nobody can read them back, not
   even you or me.
   - Awin: Name `AWIN_FEED_URL`. Value: the feed download link from Awin (Toolbox → Create-a-Feed → the link with
     your key).
   - Lomadee: Name `LOMADEE_TOKEN`. Value: the token from Lomadee → your name → "Credenciais de API".
3. Lomadee only, **Variables** tab → **New repository variable**. These are not secret; they describe how to call
   the API, and are copied from Lomadee's API documentation page:
   - `LOMADEE_API_URL`: the search address, with `{q}` where the search text goes (must start with https://).
   - `LOMADEE_AUTH`: how the token is sent. Use `header:<name of the header>` or `query:<name of the parameter>`,
     exactly as the documentation shows.
   - `LOMADEE_ITEMS_PATH` (optional): only if I ask for it after the first test.
4. **Actions** tab → "Deploy to GitHub Pages" → **Run workflow**.
5. In the run's log, the Lomadee step prints only the result counts (offers accepted or refused, and why). Tell me
   when it has run, and I'll read the log. **Don't send me the token.**
6. No pharmacy's prices appear until that store is added to `pipeline/ofertas/comerciantes.json` after its programme
   approves DoseCerta. I'll make that change when you tell me which ones approved.

If you ever think a token leaked: generate a new one in the network's dashboard, then replace the GitHub secret
(same name).

## 8. Real-price launch checklist

Coverage, API time, costs, freshness and the network-terms questions are in `COBERTURA_E_CONFORMIDADE.md`.


| # | Step | Who | Status |
|---|---|---|---|
| 1 | Register with Lomadee | You | To do |
| 2 | Register with Awin | You | To do |
| 3 | Ask both networks the permission questions (EAN, comparison, apps, history, alerts, pessoa física, medicines) | You | To do |
| 4 | Each pharmacy programme approves DoseCerta | Networks | Waiting |
| 5 | Add the credentials to GitHub (§7); first run; read the report | You, then me | — |
| 6 | Map the Lomadee fields from `--descrever`; add approved stores to `comerciantes.json` | Me | — |
| 7 | First real price displayed, then two pharmacies compared | Me | — |
| 8 | Test "Buscar ofertas" → purchase → "Registrar compra" on a phone | You | — |
| 9 | Lawyer reviews comparison, prescription-medicine display and affiliate links | Lawyer | Before step 10 |
| 10 | Switch on approved affiliate links | You decide | Off |

Affiliate links stay **off** (`links_de_afiliado_habilitados: false`) until you approve step 10.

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
