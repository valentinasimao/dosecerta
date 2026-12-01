# Regulation: price information, affiliate links and health data

> **This is not legal advice.** It is a map of the rules found, how the app implements them conservatively, and the
> questions a Brazilian lawyer specialised in health regulation (direito sanitário) and data protection must answer
> **before a public launch**.

## 1. What the rules say

| Rule | Content (summary) | Source |
|---|---|---|
| RDC 96/2008, art. 1 | Applies to advertising, publicity, **information** and other practices aimed at the commercial promotion of medicines, in any medium | ANVISA |
| RDC 96/2008, art. 11 | Consumer-facing price comparison only between **interchangeable** medicines. §1: comparing non-interchangeable medicines with the same active ingredient is reserved to prescribers. §2: compare treatment costs or daily doses. **§3: advertising of biological medicines may not present price comparisons.** §4: when a discount or promotional price is shown, the **full price** must also be shown. | RDC 96/2008 |
| RDC 96/2008, art. 18 | Prices informed to the general public must be given in **lists**. The lists contain the commercial name, active ingredient (DCB/DCI), presentation, ANVISA registration number, registration holder and price. | RDC 96/2008 |
| ANVISA clarification to CRF-SP (2009) | Price lists must contain **only** commercial name, DCB substance, presentation (concentration, form, quantity), ANVISA registration number, registration holder and price. Lists **are not considered advertising** because they may not carry advertising arguments or images. | CRF-SP |
| RDC 96/2008, art. 27/29 | Advertising of prescription medicines only to professionals; online, only in restricted areas for prescribers/dispensers | RDC 96/2008 |
| RDC 96/2008, art. 8 | Advertising may not stimulate indiscriminate use, create sales expectations, etc. | RDC 96/2008 |
| STJ, 1ª Turma (2024) | In a specific case, held that ANVISA exceeded its competence when creating advertising restrictions in RDC 96/2008. This creates legal uncertainty, but it is not a general invalidation. | STJ |
| RDC 44/2009 + Lei 15.357/2026 | Remote sale only by licensed pharmacies. The 2026 law allows pharmacies to use digital platforms and marketplaces for sale/logistics; ANVISA still has to regulate the details. **Online sale of controlled medicines remains prohibited.** | B. M. A. Law summary; ANVISA |
| ANVISA vote nº 130/2025 | In a case on irregular advertising, ANVISA treated commission-paid "facilitators" as participants. Relevant to affiliate models. | ANVISA |
| Lei 11.951/2009 | Price comparison of **compounded** (manipulados) medicines is not permitted. These are not in the CMED catalogue and DoseCerta does not list them. | (as reported) |
| LGPD art. 5 II and 11 | Health data is **sensitive**. Consent must be specific and highlighted, per purpose. **§4: sharing sensitive health data between controllers to obtain economic advantage is prohibited** (with narrow exceptions). | LGPD |

## 2. How DoseCerta implements this today (conservative defaults)

1. **Same presentation only.** Offers are matched by EAN/GTIN. A different brand, strength, form or pack is never
   shown as "the same", and different medicines are never compared on price (`src/lib/prices/matching.ts`).
2. **Art. 18 fields** appear on every product page: commercial name, active ingredient, presentation (concentration,
   form, quantity), ANVISA registration number, registration holder. The CMED price cites its source and date.
3. **CMED ceiling ≠ price.** The regulated maximum price is labelled as a legal ceiling, in its own card, never mixed
   with offers. Mixed-brand search results carry no prices at all.
4. **No promotional wording.** A test fails the build if phrases like "melhor remédio", "compre já" or "aproveite"
   appear in the app (`src/lib/wording.test.ts`). Neutral labels only ("menor valor por unidade registrado").
5. **Full price next to any discount**, when discounts are enabled. Conditions (club, coupon, PBM) are named.
6. **Regulatory switches per category.** The single source is `src/config/regulatorio.json`. The app reads it via
   `src/config/regulatorio.ts` and `src/lib/regulatory.ts`. The **server-side feed generator** reads the same file via
   `pipeline/ofertas/regulatorio.py`. A parity test checks that both classify 175 real catalogue rows identically.

| Category (most restrictive wins, in this order) | Rows in CMED 09/10/2026 | Retail price list | Sorting by price | Affiliate links | Discounts | Pharmacy links |
|---|---|---|---|---|---|---|
| Uso restrito a hospitais (CMED field) or radiopharmaceutical | 3,968 | **off** | off | off | off | **off** |
| Registro inativo/vencido (ANVISA `situação` ≠ Ativo, or expiry month passed) | 1,436 | **off** | off | off | off | **off** |
| Controlado (tarja preta / vermelha "sob restrição") | 5,360 | **off** | off | off | off | **off** |
| Biológico / terapia avançada (e.g. enoxaparina) | 1,007 | **off** | off | off | off | on (search only) |
| **Categoria desconhecida** (no tarja in the list) | 2,660 | **off** (V0.4; was on) | off | off | off | **off** (V0.4) |
| Venda sob prescrição | 10,561 | on (neutral, alphabetical) | **off** | **off** | **off** | on |
| Isento de prescrição | 1,643 | on | on | **off** | on (only with verified full price) | on |

   The counts are after precedence (a hospital-only biological counts as hospital). The audit's figures (4,610
   without tarja, 3,968 hospital) are the raw source counts before precedence.
   Each switch can be changed independently after legal review, by editing one reviewed file.
7. **Your own history is always available.** Recording and reviewing what *you* paid is personal record-keeping, not
   advertising, and it works for every category.
8. **No health data in links.** Pharmacy links carry no information about the person's medications. Affiliate
   networks see only a click, which is relevant to LGPD art. 11 §4.

### Offer-level rules (V0.4), enforced in the app *and* when generating public files

- **Promotions:**
  - A price marked as a sale without a verified full price is never published or shown (art. 11 §4).
  - Where discounts are off (all categories except OTC), any promotional or conditional price is suppressed rather
    than re-labelled.
- **Affiliate URLs:** never written to generated files while `links_de_afiliado_habilitados` is `false`. The app
  strips them too.
- **Merchants:** only merchants in `pipeline/ofertas/comerciantes.json` are published, with the name from that file.
  Links are kept only if they are `https` on the merchant's own domains (no credentials, ports or IP hosts).
- **Barcodes:**
  - GTIN check digits are validated.
  - A barcode shared by more than one presentation (161 in the current list) is quarantined, because the offer
    can't be attributed safely.
  - 100 barcodes *in the official list itself* fail the check digit. They are kept for scanning (the box may carry
    the same code), and the scanner warns when a typed or read code fails the check.
- **Dates:**
  - `verifiedAt` is only the source's own date.
  - The import time is stored separately as `importedAt`.
  - An offer without a source date is never shown as a current price.
- **Availability and region:**
  - Out-of-stock offers are excluded from ordering and purchase calculations.
  - The current feed sources have no CEP-specific prices, and the screen says so instead of showing a CEP field.

Nothing in this section is a claim of legal compliance. It is the most conservative technical reading until a
lawyer answers section 3.

## 3. Open questions for legal review (please take this list to the lawyer)

1. **Same product, several pharmacies.** Is a list showing the *same presentation* (same EAN) at several pharmacies a
   "price comparison between medicines" (art. 11), or an art. 18 price list? Does the answer change for:
   (a) prescription medicines, (b) biological medicines (art. 11 §3), (c) controlled medicines?
2. **Who is the advertiser?** Does art. 18 apply only to pharmacies and drugstores informing their own prices, or
   also to a third-party app aggregating several pharmacies' prices?
3. **Sorting.** Does letting the person sort by "lowest price" add a persuasive or advertising element that turns a
   neutral list into advertising?
4. **Affiliate commission.** If DoseCerta earns a commission on sales from its links, does the listing become
   "commercial promotion" under art. 1 of RDC 96/2008? Does ANVISA's position on commission-paid "facilitators" (vote
   130/2025) apply to an independent app?
5. **Biological medicines.** Can a patient see where the exact same biological product is sold and at what price, if
   there is no commission and no promotional content?
6. **Personal and community price records.** Are user-reported prices (labelled as such, with date and region)
   subject to RDC 96/2008?
7. **STJ 2024 decision.** Does the STJ ruling that ANVISA exceeded its competence change the risk assessment, or
   was it limited to that case?
8. **Lei 15.357/2026.** What will ANVISA's new regulation of digital platforms require from apps that only link to
   pharmacies (no sales)?
9. **LGPD.**
   - The legal basis for processing medication data locally and in a future cloud sync.
   - Consent wording.
   - Whether any affiliate attribution could be "sharing for economic advantage" under art. 11 §4.
   - Caregiver access to a family member's data.
   - Children's data (art. 14).
10. **Consumer law (CDC).** What disclaimers are needed for prices that may be out of date?
11. **Registration with authorities.** Does an app that only informs and links (no sale, no dispensing) need any
    sanitary licence or responsible pharmacist?

Until these are answered, the defaults in the table above stay on.

12. **Software as a medical device (RDC 657/2022, RDC 751/2022).** Is DoseCerta — reminders that mirror the
    person's own prescription, stock forecasts, dose history, official catalogue look-up; no diagnosis, no dose
    calculation, no treatment advice — outside the SaMD definition? Does any planned feature (e.g. refill
    estimates, caregiver alerts) change that? (Also relevant to App Store guideline 1.4.1; see loja/LOJA_CHECKLIST.md.)

## 4. Business model and its regulatory limits

| Revenue idea | Fit | Regulatory notes |
|---|---|---|
| Affiliate commissions (Awin/Lomadee) | Possible, **after legal review**. Switched off in the code (`affiliateLinks: false`). | Q4 above. Some programmes pay 0% on certain medicines. Networks require disclosure of affiliate links. |
| Pharmacy partnerships (data feeds, CEP delivery) | Good fit | The contract must forbid any transfer of users' health data (LGPD art. 11 §4) |
| Premium family / caregiver features (shared profiles, sync, reports for doctors) | **Best fit**: no medicine promotion involved | LGPD consent for caregiver access |
| Services for clinics (adherence reports) | Later | Professional context; data-processing agreements |
| Advertising | **No** (decision) | RDC 96/2008 plus user trust |
| Selling or sharing health data | **Never** | LGPD art. 11 §4 |

The medication tracker and refill reminders stay free.

## Sources

- RDC 96/2008 (full text): http://antigo.anvisa.gov.br/documents/33864/284972/rdc_96.pdf/89e6425a-f2b5-4053-a9ed-be28a0bbc813 · https://www.legisweb.com.br/legislacao/?id=109121 · https://bvsms.saude.gov.br/bvs/saudelegis/anvisa/2008/rdc0096_17_12_2008.html
- ANVISA clarification to CRF-SP on price lists (2009): http://portal.crfsp.org.br/component/content/article.html?id=1471:anvisa-esclarece-o-crf-sp-sobre-propaganda-de-medicamentos-3062009
- STJ, 2024: https://www.stj.jus.br/sites/portalp/Paginas/Comunicacao/Noticias/2024/26082024-Para-Primeira-Turma--Anvisa-extrapolou-sua-competencia-ao-criar-regras-sobre-propaganda-de-remedios.aspx
- Lei 15.357/2026 analysis: https://www.bmalaw.com.br/conteudo/infraestrutura-regulacao-e-assuntos-governamentais/artigos-e-noticias/a-nova-lei-n-153572026-e-seus-impactos-na-comercializacao-de-medicamentos-por-plataformas-digitais/pdf
- RDC 44/2009 remote sales (ANVISA consumer guide): https://bibliotecadigital.anvisa.gov.br/jspui/bitstream/anvisa/170/1/Consumo%20e%20sa%c3%bade_venda%20de%20medicamentos%20pela%20internet.pdf
- ANVISA vote 130/2025: https://www.gov.br/anvisa/pt-br/composicao/diretoria-colegiada/reunioes-da-diretoria/votos-dos-circuitos-deliberativos-1/2025/cd-0801-2025-voto.pdf/@@download/file
- Compounded medicines price comparison: http://videbula.far.br/medicamentos-manipulados/
- LGPD art. 11 (commentary): https://www.aurum.com.br/blog/lgpd-comentada/art-11-a-13-lgpd/
