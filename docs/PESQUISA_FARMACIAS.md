# Pharmacy price data — research report (December 2026)

**Question:** how can DoseCerta show real, current pharmacy prices legitimately and, ideally, for free?

**Answer in one line:** no Brazilian pharmacy chain publishes a free public price API. The realistic
authorised route is **affiliate networks (Awin Brasil and Lomadee)**. Both are free to join, but each needs an
approved publisher account, and each pharmacy programme approves publishers separately. Until those approvals exist,
DoseCerta shows *no* live prices rather than estimated ones.

Nothing here was obtained by scraping or by bypassing logins or anti-bot protections. "Not verified" means we could
not find a public, authoritative statement either way. It does **not** mean the source is unavailable.

## Summary table

| Source | Official public price API | Affiliate programme (network) | Product feed / API through network | Price comparison allowed? | Status for DoseCerta |
|---|---|---|---|---|---|
| **Drogasil** (RD Saúde) | Not found | **Lomadee**: listing lists "Comparadores de Preços" and "Aplicativos Mobile" among accepted affiliate types. Rakuten Advertising ran the RD programme historically. | Lomadee product API (token; 10 req/min) | Lomadee listing says yes | **Best candidate.** Apply through Lomadee. |
| **Droga Raia** (RD Saúde) | Not found | Lomadee page shows the programme as **Inactive**. Historically on Rakuten. | — | — | Ask RD directly (partnership), or wait for reactivation |
| **Drogaria São Paulo** (DPSP) | Not found | **Lomadee**: up to 7% CPA, 30-day cookie | Lomadee product API | Not stated on the public page | Candidate (Lomadee) |
| **Drogarias Pacheco** (DPSP) | Not found | **Lomadee**: up to 7% CPA, 30-day cookie | Lomadee product API | Not stated | Candidate (Lomadee) |
| **Pague Menos** | Not found. Has a marketplace for sellers, which is not a price API. | **Awin** (merchant 64086): 5% CPA. Allowed: content, coupons, cashback, loyalty… **Sub-networks and individual affiliates (PF) not allowed** in the PT section. | Awin feeds (Create-a-Feed / Product API) if the advertiser publishes one | "Comparadores" **not mentioned** | Candidate (Awin) — confirm comparison sites are accepted |
| **Panvel** | Not found | Third-party directories mention a programme (5–10%). **Not verified** on Awin/Lomadee/Rakuten. | — | Not verified | Contact Panvel directly |
| **Ultrafarma** | Not found | **Not verified** on any network searched | — | — | Contact directly |
| **Consulta Remédios** | No public API found | No public affiliate programme found | — | — (it is itself a marketplace/comparator) | Partnership request only |
| **Cliquefarma** (Afya) | No public API found | — (it is a comparator; pharmacies advertise *on* it) | — | — | Partnership request only |
| **Buscapé** | Old developer API (via Lomadee/Buscapé) is from a previous era and is not documented today | Buscapé is now a cashback/comparison site | — | — | Not a route |
| **Google Shopping** | **No public search API.** Google's Merchant API (successor of Content API, which shuts down on 18 Aug 2026) only manages a merchant's *own* products. Third-party "Shopping APIs" are paid scraping services. | — | — | — | **Not a route.** This is why the old ScaleSERP integration was removed. |
| **Other pharmacies on Awin Brasil** | — | Drogaria Venancio (7%), Farmácia Preço Popular/CLAMED (5.6%), Farmácias Indiana (5.6%), Drogal (4%; 0% on GLP-1 medicines), Promofarma (7.5%) | Awin feeds if published | Mostly "conteúdo/cupons/cashback"; comparators not listed | Smaller chains; useful once Awin is approved |
| **Lomadee** (network) | Product search + link API, token from "Credenciais de API", **10 requests/minute**; search can return advertisers you're not approved for | Free sign-up, CPF accepted, Pix payouts | — | Per programme | **Apply** |
| **Awin Brasil** (network) | Publisher API (OAuth2) + **product feeds** (Create-a-Feed CSV, Enhanced Feed API in JSONL). Awin says price-comparison publishers are the main feed users. | Small refundable sign-up deposit; CPF (+PIS) or CNPJ for payment | Feeds only for advertisers you've joined (or that allow pre-join) | Per programme | **Apply** |

### What the networks give, field by field

| Field DoseCerta needs | Awin product feed | Lomadee product API |
|---|---|---|
| EAN/GTIN | `ean` column exists in the feed format; populated only if the advertiser fills it | **Not documented publicly** — verify after sign-up |
| Price | `search_price` / `store_price` | yes |
| Full price (for discounts) | `rrp_price` / `base_price` when provided | unknown |
| Delivery fee | `delivery_cost` (flat, not per CEP) | unknown |
| Stock | `in_stock` / `stock_quantity` | unknown |
| CEP-based price/delivery | **No** — national online price | **No** |
| Updated at | `last_updated` | unknown |
| Prescription-medicine restrictions | Per programme (e.g. Drogal pays 0% on some medicines) | Per programme |
| Rate limits | Feed downloads have limits (see Awin "download request limits") | 10 requests/minute |
| Cost | Free (small refundable deposit) | Free |

**Consequence for the design:**

- Prices from networks are **national online prices** with flat delivery fees. CEP-specific prices and delivery need
  direct partnerships. The app stores the CEP region (5 digits) so CEP-aware providers can be added later.
- An offer is matched **only by EAN**. Products whose feed has no EAN are dropped.

## How it is wired in the code

- `pipeline/ofertas/feeds.py` runs **server-side**, in GitHub Actions with the `AWIN_FEED_URL` secret. It:
  - reads the Awin feed;
  - keeps only rows whose EAN is in the official catalogue;
  - converts prices to centavos;
  - publishes `ofertas/awin/…` as static files when the site is deployed.

  No credentials ever reach the browser or the repository.
- `src/lib/prices/providers/` holds one provider per source. Today it has Awin, Lomadee (not yet configured), and the
  person's own records. Adding a pharmacy means adding one provider.
- The app shows each source's status ("aguardando credenciais", "consultado", "erro") and never fills a gap with a
  simulated price.

## Partnership request (to send to Consulta Remédios, Cliquefarma, Panvel, Ultrafarma, RD Saúde)

> **Assunto:** Parceria de dados de preços — DoseCerta (app de gestão de medicamentos)
>
> Olá, equipe [Nome da empresa],
>
> Sou Valentina Simão, criadora do DoseCerta, um aplicativo gratuito que ajuda pacientes e cuidadores a não ficarem
> sem seus medicamentos: o app registra o tratamento como prescrito, calcula quando o estoque vai acabar e avisa
> antes. Usamos o catálogo oficial da ANVISA/CMED para identificar cada apresentação pelo código de barras.
>
> Gostaríamos de mostrar aos nossos usuários onde comprar **exatamente o mesmo medicamento e apresentação** que já
> usam — sem recomendar trocas de marca ou de medicamento — e direcioná-los ao site oficial de [Nome da empresa].
>
> Para isso, gostaríamos de saber se vocês oferecem:
> 1. um feed ou API de produtos com EAN, preço, disponibilidade e link do produto;
> 2. programa de afiliados ou parceria comercial para aplicativos de saúde;
> 3. regras específicas para medicamentos sob prescrição, biológicos e controlados.
>
> Compromissos do DoseCerta: não exibimos preços sem fonte autorizada; listamos apenas a apresentação exata;
> seguimos a RDC 96/2008 (sem linguagem promocional, preço integral junto de qualquer desconto); não compartilhamos
> dados de saúde dos usuários (LGPD, art. 11).
>
> Podemos conversar? Fico à disposição para uma apresentação rápida.
>
> Atenciosamente,
> Valentina Simão — DoseCerta
> [e-mail] · [site]

Contact channels: use each company's "Fale conosco", "Parcerias" or investor-relations page. For RD Saúde and DPSP,
start with the affiliate network (Lomadee) and its account managers.

## Sources

- Lomadee — Drogasil programme (accepted affiliate types incl. price comparators): https://www.lomadee.com.br/anunciante/drogasil
- Lomadee — Droga Raia (inactive): https://www.lomadee.com.br/en/brands/drogaraia
- Lomadee — Drogaria São Paulo: https://www.lomadee.com.br/en/brands/drogaria-sao-paulo · Pacheco: https://www.lomadee.com.br/en/brands/drogaria-pacheco · PromoFarma: https://www.lomadee.com/en/brands/promofarma
- Lomadee API limits (third-party integration docs): https://ce-docs.keywordrush.com/modules/affiliate/lomadeeproducts
- Awin merchant profiles: Pague Menos https://ui.awin.com/merchant-profile/64086 · Venancio https://ui.awin.com/merchant-profile/47165 · Preço Popular https://ui.awin.com/merchant-profile/123268 · Indiana https://ui.awin.com/merchant-profile/122836 · Drogal https://ui.awin.com/merchant-profile/68224 · Promofarma https://ui.awin.com/merchant-profile/120659
- Awin product feeds for publishers: https://help.awin.com/developers/docs/product-feed-publisher.md · Enhanced Feed API: https://developer.awin.com/apidocs/retail-publisher-productapidocumentation-1 · Feed access: https://success.awin.com/articles/en_US/Knowledge/How-can-I-access-a-Product-Feed
- Awin Brazil publisher terms (Aug 2025): https://www.awin.com/docs.awin.com/Legal/Publisher+Terms/2025/BR_PT-Awin-Brazil-Publisher-terms-August-2025.pdf · sign-up deposit: https://success.awin.com/articles/en_US/Knowledge/Why-do-I-have-to-pay-the-sign-up-fee
- Rakuten Advertising — Grupo RD case study: https://rakutenadvertising.com/pt-br/resources/case-study-grupo-rd/
- Google Merchant API / Content API (merchant-only, shutdown 18 Aug 2026): https://developers.google.com/shopping-content/guides/reports/price-competitiveness · https://developers.google.cn/shopping-content/guides/terms?hl=id
- Cliquefarma (comparator, not a marketplace): https://www.cliquefarma.com.br/perguntas-frequentes/parceiro · partners list: https://www.cliquefarma.com.br/drogarias
- Pague Menos marketplace (sellers): https://www.paguemenos.com.br/marketplace
