# Medication data sources

DoseCerta's catalogue is built **only from official open data published by ANVISA**. Nothing in it is typed in by hand or
copied from pharmacy sites.

## Sources in use

| | CMED price list | ANVISA registered medicines |
|---|---|---|
| File | `TA_PRECO_MEDICAMENTO.csv` | `DADOS_ABERTOS_MEDICAMENTOS.csv` |
| URL | https://dados.anvisa.gov.br/dados/TA_PRECO_MEDICAMENTO.csv | https://dados.anvisa.gov.br/dados/DADOS_ABERTOS_MEDICAMENTOS.csv |
| Also listed at | dados.gov.br, dataset “Preços de Medicamentos – Consumidor” | dados.gov.br, dataset “Medicamentos Registrados no Brasil” |
| One row per | presentation (pack) with a regulated price | registration event (many repeats per registration) |
| Format | `;`-separated, UTF-8 with BOM (older files: Latin-1) | `;`-separated, Latin-1 |
| Updated | monthly (CMED) | roughly weekly |
| Access | public, no login, no API key | public, no login, no API key |
| Version in this build | published 09/10/2026, 17,148,070 bytes, SHA-256 `e843e1ba…8c7cf` | 46,141,137 bytes, SHA-256 `2df04ae9…9f7f6` |
| Rows | 26,635 presentations, 74 columns | 229,929 lines → 32,920 unique registrations |

Data dictionaries: `TA_PRECO_MEDICAMENTO - Dicionario de Dados.pdf` and
`Documentacao_e_Dicionario_de_Dados_Registros_Validos_Medicamento_V1.pdf`, both in https://dados.anvisa.gov.br/dados/.

**Provenance of this build.** The workspace used to build V0.2 can't reach gov.br, so the two files were supplied by
Valentina. The CMED file is byte-identical to the one ANVISA published on 09/10/2026 (same size as the official
directory listing and the same SHA-256 recorded by an independent daily archive of that URL). From now on the GitHub
Action downloads both files directly from dados.anvisa.gov.br and records URL, `Last-Modified`, size and SHA-256 in
`public/catalogo/meta.json`.

## Field mapping

| DoseCerta field | Source | Notes |
|---|---|---|
| Commercial name | CMED `PRODUTO` | |
| Active ingredient(s) | CMED `SUBSTÂNCIA` (split on `;`); ANVISA `PRINCIPIO_ATIVO` also kept | |
| Manufacturer / holder | CMED `LABORATÓRIO`, `CNPJ`; ANVISA `EMPRESA_DETENTORA_REGISTRO` | |
| ANVISA registration | CMED `REGISTRO` (13 digits: product + presentation) | first 9 digits = ANVISA `NUMERO_REGISTRO_PRODUTO` |
| Presentation id | CMED `CÓDIGO GGREM` | unique per presentation; used as the catalogue id |
| EAN/GTIN | CMED `EAN 1`, `EAN 2`, `EAN 3` | all kept; check digit validated and failures reported, not dropped |
| Strength / concentration / form / route / pack quantity | parsed from CMED `APRESENTAÇÃO` | best effort, see below; the official text is always shown |
| Generic / similar / new / biological… | CMED `TIPO DE PRODUTO`; ANVISA `CATEGORIA_REGULATORIA` | “reference” status is **not** in these files |
| Prescription requirement | CMED `TARJA` | mapped to plain language; `- (*)` = not informed |
| Regulated maximum prices | CMED `PF …` and `PMC …` columns for every ICMS rate (0%–23%, with and without ALC) | columns found by name, so new rates are picked up automatically |
| Hospital-only | CMED `RESTRIÇÃO HOSPITALAR` | these have no consumer price (PMC) |
| Tax categories | CMED `LISTA DE CONCESSÃO DE CRÉDITO TRIBUTÁRIO (PIS/COFINS)`, `CAP`, `CONFAZ 87`, `ICMS 0%` | |
| Price regime | CMED `REGIME DE PREÇO` (Regulado / Liberado) | |
| Sold last year | CMED `COMERCIALIZAÇÃO <ano>` | |
| Registration status and expiry | ANVISA `SITUACAO_REGISTRO`, `DATA_VENCIMENTO_REGISTRO` | joined on the 9-digit registration: 26,634 of 26,635 presentations matched |
| Source and date | file URL, `Last-Modified`, SHA-256, download time | in `meta.json`; shown in the app |

### Reading the presentation text

CMED writes packs like `40 MG SOL INJ CT 6 SER PREENC VD TRANS GRAD X 0,4 ML + SIST SEGURANÇA`. The parser
(`pipeline/catalogo/apresentacao.py`) reads the form (`SOL INJ` → solução injetável), the dose before it
(`40 MG`), explicit routes (`SC/IV`), and the count of units (`CT 6 SER` → 6 seringas; `CT 2 BL … X 10` → 20
comprimidos; `FR … X 120 ML` → 120 mL). It handles the spelling variations found in the real file
(`SOL. INJ.`, `PRÉ - ENCHIDAS`, `16MG`, `TRANSX`, stray `&nbsp;`).

On the 09/10/2026 list it reads the unit and quantity for **25,734 of 26,635 presentations (96.6%)**. The other 901
(multi-part kits, aerosols counted in doses, unusual packs) keep their official text and leave the quantity blank for
the person to fill in. Nothing is guessed.

### Quirks found in the real data

- 161 barcodes are shared by more than one presentation (e.g. one EAN on two different products). A scan shows all
  matches and asks the person to pick the one on their box.
- 100 barcodes fail the GS1 check digit (mostly imported products). They're kept and listed in `relatorio.json`.
- 1,174 presentations have a price followed by `*`. The data dictionary doesn't explain the asterisk, so the app shows
  the price with a note and doesn't interpret it.
- 3,961 presentations have no PMC — almost all are hospital-only.
- `TIPO DE PRODUTO` is `-` for 50 rows.
- ANVISA's file repeats registrations (one line per process). The pipeline keeps one per number, preferring an
  `Ativo` line and then the most recently finalised process.

## What these sources do NOT provide

| Needed | Status |
|---|---|
| Retail prices from pharmacies | Not in any official dataset. PMC is a legal **ceiling**, often far above street prices: Heparinox 40 mg × 6 has a PMC of R$ 527,08 (ICMS 18%), but a real purchase was R$ 218. The app always labels PMC as the regulated maximum, never as a price. |
| Reference-medicine status | Separate ANVISA list (“Lista de Medicamentos de Referência”). Not ingested yet. |
| Package leaflet (bula) | Bulário Eletrônico — not ingested. |
| Products outside CMED price regulation (many OTC/notified products, supplements) | Not in the CMED list, so their barcodes aren't recognised. Manual registration is offered. |
| Which ICMS rate applies in each state | States change their rates. The app asks the person to pick their state's rate instead of hard-coding a table that could go stale. |
| Farmácia Popular eligibility | Separate Ministry of Health list. Not ingested yet. |

## Licence and attribution

Both files are published by ANVISA as open data under Brazil's open-data policy (Decreto nº 8.777/2016). The app and
`meta.json` cite ANVISA/CMED as the source with the publication date.
