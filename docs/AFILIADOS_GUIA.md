# Affiliate setup guide (Awin Brasil and Lomadee)

You apply as a **publisher/affiliate** (afiliado), not as an advertiser (anunciante). Both networks are free to join.
Awin asks for a small deposit, which is refunded with your first commission payment.

> Affiliate *links* stay switched off in the app (`affiliateLinks: false`) until the legal questions in
> REGULACAO.md are answered. You can still apply now: the **product feed** (prices plus EAN) is useful
> without earning commissions.

## 1. Before applying

- **A live website.** Awin requires a functioning website to assess you. Use the GitHub Pages address
  (`https://valentinasimao.github.io/dosecerta/`) or your own domain later. The landing page (`#/sobre`) explains the
  project.
- **CPF or CNPJ.**
  - Both networks accept individuals: Lomadee sign-up asks for CPF; Awin's payment details accept CPF (plus PIS) or
    CNPJ.
  - Some Awin programmes **do not accept individual affiliates (PF)**. Pague Menos's Portuguese terms say this, for
    example.
  - At scale, a CNPJ (e.g. MEI) is usually needed to issue invoices and for taxes. **Talk to an accountant** before
    earning commissions.
- A bank account for payouts (Lomadee pays by Pix; Awin Brasil pays BRL programmes).

## 2. Awin Brasil

1. Sign up as a Brazilian publisher: https://ui.awin.com/publisher-signup/br/step1
2. **Promotional type:** choose the closest to "comparação de preços / conteúdo". Describe DoseCerta honestly, for
   example:
   > "DoseCerta é um aplicativo gratuito de gestão de medicamentos para pacientes e cuidadores. Identificamos o
   > medicamento pelo código de barras usando o catálogo oficial da ANVISA/CMED e mostramos onde encontrar
   > exatamente a mesma apresentação, sem recomendar trocas. Não usamos SEM com marcas, cupons falsos ou
   > incentivo à automedicação; seguimos a RDC 96/2008."
3. Complete the profile (logo, description, traffic). An incomplete profile is only partly visible to advertisers.
4. Apply to programmes: **Pague Menos (64086)**, Drogaria Venancio (47165), Preço Popular (123268), Indiana (122836),
   Drogal (68224), Promofarma (120659). In each application, ask explicitly whether a **price-comparison/health app**
   is accepted and whether **prescription medicines** may be listed.
5. Once approved: **Toolbox → Create-a-Feed**. Select the joined pharmacies, CSV, all columns. Make sure **`ean`** is
   included. Copy the **download URL**: it contains your feed key, so **treat it as a password**.
6. Optional: **Toolbox → API Credentials** for the Publisher API (OAuth2 token). The app doesn't need it yet.

## 3. Lomadee

1. Sign up: https://www.lomadee.com (as an affiliate). Register your website/app as a promotion channel and wait for
   validation.
2. Apply to **Drogasil**, **Drogaria São Paulo** and **Drogarias Pacheco**. The Drogasil listing names "Comparadores
   de Preços" and "Aplicativos Mobile" as accepted affiliate types.
3. API token: profile menu (bottom left) → **"Credenciais de API"**.
   - Limit: about **10 requests per minute**.
   - Search can return advertisers you aren't approved for; the converter must filter by your approved advertisers.
4. Send me the API documentation you see after sign-up. The Lomadee converter isn't written yet because the response
   format (especially whether it carries **EAN**) isn't publicly documented. Without EAN, offers can't be matched
   safely.

### After each approval: add the pharmacy to the allowlist

Offers are published **only** for merchants listed in `pipeline/ofertas/comerciantes.json` (V0.4). For each approved
programme, confirm the merchant ID and the shop's domain in the Awin dashboard, then edit the entry:

```json
"64086": { "nome": "Pague Menos", "dominios": ["paguemenos.com.br"], "status": "aprovado em DD/MM/AAAA" }
```

Promofarma (120659) is not in the list, because it wasn't confirmed to sell in Brazil.

## 4. Store the credentials safely (never in the code)

GitHub → repository → **Settings → Secrets and variables → Actions → New repository secret**:

| Name | Value |
|---|---|
| `AWIN_FEED_URL` | The Create-a-Feed download URL from step 2.5 |
| `LOMADEE_TOKEN` | The Lomadee API token (for when the converter exists) |

How they are used:

- The deploy workflow reads them **only inside GitHub Actions**.
- `pipeline/ofertas/feeds.py` downloads the feed and keeps only offers whose barcode is in the official catalogue.
- The site is published with the resulting **offer files**: pharmacy, price, link, verification time.
- The secret itself never goes into the site, the browser, the repository or the logs.
- Rotate a secret in the network dashboard if you think it leaked, then update the GitHub secret.

Rules:

- Never paste a key into a `.ts`/`.tsx` file, `.env` committed to git, an issue or a chat.
- GitHub Pages is public, and so is everything in `dist/`.
- If you later move to a backend (Cloudflare Workers/Supabase), use their encrypted environment variables. The same
  rule applies: the browser only ever receives offers.

## 5. Activation gate (V0.5): all six must be true before live prices appear

| # | Condition | How it's enforced today |
|---|---|---|
| 1 | Affiliate account approved (Awin and/or Lomadee) | Without `AWIN_FEED_URL` the provider reports "aguardando credenciais"; no offers |
| 2 | Each pharmacy's programme approved | Only merchants in `pipeline/ofertas/comerciantes.json` are published |
| 3 | Product feed validated | Run the deploy once and read the feed report (GTIN, ambiguous barcodes, categories, missing dates) **before** merging |
| 4 | Regulatory review done (REGULACAO §3) | Conservative categories in `src/config/regulatorio.json`; biological, controlled, hospital, unknown → no prices |
| 5 | Commercial use authorised (terms allow price-comparison display; CPF/CNPJ settled) | Manual: record the approval date in `comerciantes.json` (`status`) |
| 6 | Credentials configured securely | GitHub Secret only; never in code or the browser (this guide, §4) |

**Affiliate monetisation stays off** (`links_de_afiliado_habilitados: false`) even after 1–6, until a separate
decision with legal sign-off. Matching stays exact-barcode only.

## 6. After approval: turn it on

1. Add `AWIN_FEED_URL` as a secret.
2. Actions → **Deploy to GitHub Pages** → Run workflow. The log shows the feed report: rows, rows without EAN, EANs
   outside the catalogue, offers written.
3. In the app, open a presentation that the pharmacy sells. "Fontes de preço" should show *Awin: consultado (N
   ofertas)*.
4. The deploy runs daily (08:41 UTC) to keep prices fresh. An offer older than 48 h is shown as "preço antigo", never
   as current.

## Sources

- Awin publisher sign-up (Brazil): https://ui.awin.com/publisher-signup/br/step1 · Welcome pack (payment details, CPF/PIS/CNPJ): https://www.awin.com/docs.awin.com/marketing/HQ/Publishers/PT+-+Publisher+Welcome+Pack.pdf · Deposit: https://success.awin.com/articles/en_US/Knowledge/Why-do-I-have-to-pay-the-sign-up-fee · Website requirement: https://www.awin.com/us/terms-and-conditions/awin-access-faq
- Awin product feeds: https://success.awin.com/articles/en_US/Knowledge/How-can-I-access-a-Product-Feed
- Lomadee sign-up (CPF): https://www.idinheiro.com.br/ganhar-dinheiro/afiliados/lomadee-e-confiavel-conheca-a-plataforma-de-afiliados/ · Pix payouts: https://www.lomadee.com/en/affiliates · API token and limits: https://ce-docs.keywordrush.com/modules/affiliate/lomadeeproducts
