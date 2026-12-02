# Contact directory: pharmacies, affiliate networks and price platforms (02/12/2026)

**How to read this:**

- Every channel below was found on the company's **own website** (or its official affiliate-network page) during
  today's research. The "Source" column says where.
- Most are **customer-service** channels: ask them to forward the message to e-commerce, partnerships or business
  development.
- None of the companies publishes a dedicated "partnerships" e-mail. Where a form exists, prefer it, because it
  leaves a record.
- Nothing here confirms that a company will offer a partnership.
- Send everything **from DoseCerta's dedicated e-mail address**, and keep every reply (written permission matters,
  `COBERTURA_E_CONFORMIDADE.md` §6).

## Price platforms (aggregators): highest value

| Company | Channel | Also | Source |
|---|---|---|---|
| **Cliquefarma** | Contact form: https://www.cliquefarma.com.br/contato | LinkedIn company page (Cliquefarma / Afya), asking for partnerships. Legal: CliqueFarma Drogarias Online Ltda., São Paulo; site footer shows Afya Participações S.A. | cliquefarma.com.br (contato, proteção de dados, footer) |
| **Consulta Remédios** | "Canais de Contato" on https://consultaremedios.com.br (linked from its privacy policy) | LinkedIn company page. Legal: Drogarias On Line Agência de Farmácias Ltda., CNPJ 08.434.085/0001-28, Curitiba-PR | consultaremedios.com.br/politica-de-privacidade |

## Affiliate networks

| Network | Channel | Source |
|---|---|---|
| **Lomadee** | Contact and help page: https://www.lomadee.com.br/en/contact. After registering, use the support inside the dashboard | lomadee.com.br |
| **Awin Brasil** | Publisher registration: https://ui.awin.com/publisher-signup/br/step1. After registering: "Suporte" → open a ticket, and each advertiser's programme contact | awin.com (merchant profiles, sign-up) |

## Pharmacies

| Pharmacy | Verified channel | Notes | Source |
|---|---|---|---|
| **Drogasil** (RD Saúde) | atendimento@drogasil.com.br · 3004-8007 (Mon–Sat 8h–21h) | Ask to forward to e-commerce or partnerships. Possibly also reachable via Lomadee | drogasil.com.br (Troca Fácil and Mais Saúde pages) |
| **Droga Raia** (RD Saúde) | rac@drogaraia.com.br | Same group as Drogasil: one message to RD Saúde can cover both | drogasil.com.br (Mais Saúde page) |
| **Drogaria São Paulo / Drogarias Pacheco** (DPSP) | Contact form: https://www.drogariaspacheco.com.br/fale-conosco | First through Lomadee (their affiliate programme), then LinkedIn "Grupo DPSP" | drogariaspacheco.com.br |
| **Pague Menos** | No public partnerships channel found today | Best route: its **Awin programme** (merchant 64086) contact after you register. A 2024 press article named a director of "Retail Media e Parcerias Estratégicas", so LinkedIn is an option (the role may have changed) | Awin merchant profile; mercadoeconsumo.com.br (2024) |
| **Panvel** | sac@panvel.com.br · 0800 642 9001 · WhatsApp (51) 3218-9000 | Ask to forward to e-commerce or partnerships | panvel.com (Central de informações, FAQ) |
| **Ultrafarma** | Chat or e-mail service on the site; press office: imprensa@ultrafarma.com.br | The press office is a reasonable first contact for a business introduction | ultrafarma.com.br (Imprensa page, policies) |
| **Drogal** | sac@drogal.com.br · 0800 771 2120 | Already reachable through Awin. Its terms forbid extraction without written authorisation | drogal.com.br |

**Not suitable for this purpose:** the privacy and data-protection addresses (e.g. `dpo@…`, `dpd@…`). They exist for
personal-data requests, not business proposals.

## State Fazenda price databases

See `MODELOS_PARCERIA.md` §5:

- **Paraná** "Menor Preço – Nota Paraná" (fazenda.pr.gov.br);
- **Bahia** "Preço da Hora Bahia" (precodahora.ba.gov.br, SEFAZ-BA);
- **Rio Grande do Sul** "Menor Preço" (Nota Fiscal Gaúcha).

Use each Fazenda's "Fale conosco"/Ouvidoria, or a request under the Lei de Acesso à Informação through the state's
e-SIC portal.

---

## The three partnership models (offer all three, let them choose)

Add this paragraph to any pharmacy or aggregator message (`MODELOS_PARCERIA.md` §1–6). It makes clear we aren't
asking anyone to pay us first.

> Podemos trabalhar em qualquer um destes formatos, o que for mais simples para vocês:
>
> 1. **Parceria de afiliados:** recebemos os preços (feed ou API) e uma comissão sobre compras elegíveis
>    encaminhadas ao seu site.
> 2. **Parceria de dados, sem comissão inicialmente:** vocês autorizam a exibição dos preços dos seus produtos no
>    DoseCerta, com link para o seu site. Sem custo para nenhum dos lados.
> 3. **Autorização para leitura automatizada:** vocês autorizam, por escrito, a leitura dos preços públicos das
>    páginas de produto, em frequência combinada (por exemplo, uma vez por dia), com identificação clara do nosso
>    sistema e a [empresa] citada como fonte.
>
> Em todos os casos mostramos apenas a mesma apresentação (mesmo código de barras), sem linguagem promocional, e
> não compartilhamos dados de saúde dos usuários.

**Why this order works:** models 2 and 3 cost the pharmacy nothing and bring it customers with a recurring need. They
are the easiest yes. Model 1 can follow once there is traffic to show.

**What a written authorisation (models 2 and 3) should state**, so it's usable:

- which products and pages;
- update frequency;
- whether prices may be stored, for how long, and whether history may be shown;
- whether price-drop alerts are allowed;
- how to credit the source;
- how and how fast to remove data on request;
- whether the data may be published in files the app downloads.

---

## Do pharmacies offer official catalogues (XML, CSV, JSON, feeds or APIs)?

Summary of today's and earlier research (`PESQUISA_FARMACIAS.md`):

| Route | Exists? | Usable by DoseCerta? |
|---|---|---|
| **Affiliate-network product feeds** (Awin Create-a-Feed CSV, Enhanced Feed JSONL) | **Yes**, for advertisers that publish them: Pague Menos, Drogal, Drogaria Catarinense, Farmácias Indiana, Farmácia Preço Popular, Promofarma, Drogaria Venancio | **Yes, after approval.** The converter is built and its publication switch is off |
| **Affiliate-network product API** (Lomadee) | Yes: Drogaria São Paulo, Pacheco, Promofarma | **Yes, after approval.** The client is built and its publication switch is off |
| **Aggregator data** (Cliquefarma, Consulta Remédios) | No public API or feed found. Data only through a partnership | Partnership e-mail |
| **A pharmacy's own public price API or downloadable catalogue for third parties** | **None found** for Drogasil, Raia, DPSP, Pague Menos, Panvel or Ultrafarma | Ask in models 1–3 |
| **Merchant feeds for Google Shopping** | Pharmacies send them **privately to Google**. Google offers no public API to read other merchants' feeds | No |
| **Structured data in product pages** (schema.org Product/Offer for search engines) | Common on e-commerce sites; not verified page by page today | Only with written authorisation (model 3). The terms of use still apply |
| **E-commerce platform endpoints** (some stores run on platforms whose catalogue endpoints answer without a login) | Technically, on some sites | **No, without authorisation.** A public-looking endpoint is not permission. Same rule as model 3 |
| **Marketplace seller APIs** (e.g. Pague Menos and Panvel marketplaces for third-party sellers) | Yes, for **sellers** listing products | No: they're for selling, not for reading competitors' prices |
| **State NFC-e price databases** (PR, BA, RS) | Real prices, including medicines; no public API | Formal request (`MODELOS_PARCERIA.md` §5) |

**Bottom line:** today there is no open, official price feed from any major pharmacy. The authorised paths are:

1. affiliate networks (Awin, Lomadee): register now;
2. an aggregator partnership (Cliquefarma, Consulta Remédios): contact now;
3. direct written permission from each pharmacy (the three models above);
4. the slower state-data requests.

All integrations stay switched off (three locks, `COBERTURA_E_CONFORMIDADE.md` §8) until permission and legal review
are in place.
