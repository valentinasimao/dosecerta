# Catalogue: pipeline, file format and storage

## Pipeline

```
dados.anvisa.gov.br ──fetch.py──▶ data/raw/*.csv + fontes.json      (not committed)
                       build.py ──▶ public/catalogo/                 (committed, served by GitHub Pages)
```

```bash
python3 -m pipeline.catalogo.fetch --dir data/raw            # download (conditional GET; exit 3 = unchanged)
python3 -m pipeline.catalogo.build \
  --cmed data/raw/TA_PRECO_MEDICAMENTO.csv \
  --anvisa data/raw/DADOS_ABERTOS_MEDICAMENTOS.csv \
  --fontes data/raw/fontes.json --out public/catalogo          # ~12 s
python3 -m unittest discover -s pipeline -t .                # 25 tests, standard library only
```

Python 3.10+, standard library only (no pip installs).

**Automatic refresh.** `.github/workflows/catalogo.yml` runs on the 12th of every month and on demand. It runs the
tests, downloads both files, rebuilds and commits `public/catalogo` **only if the data changed**. That commit
triggers the normal Pages deploy. The job fails and nothing is published when:

- the server is unreachable;
- a required column is missing or renamed beyond recognition;
- the CMED list has fewer than 10,000 presentations.

In all of these cases the current catalogue stays online.

**Cleaning and normalisation:**

- Encoding is detected (UTF-8 BOM / CP1252 / Latin-1). Any preamble lines are skipped (the header row is found).
- Columns are found by name, accent- and space-insensitively.
- Placeholders (`-`, `    -     `, `- (*)`) become empty values.
- Brazilian number format is parsed, and the `*` is kept as a flag.
- `Sim`/`Não` become booleans.

**Duplicate detection:**

- Exact duplicate rows are dropped.
- Repeated GGREM codes are merged, with the union of substances and barcodes.
- Shared barcodes are kept and reported.
- Repeated ANVISA registrations are reduced to one (see FONTES_DE_DADOS.md).

Every merge or drop is counted in `public/catalogo/relatorio.json`.

## Files

| File | Size (09/10/2026 list) | Loaded |
|---|---|---|
| `catalogo/meta.json` | 1 KB | every app start (network first, IndexedDB copy offline) |
| `catalogo/<versao>/busca.json` | 6.3 MB, ~0.95 MB gzip | once per catalogue version → IndexedDB |
| `catalogo/<versao>/p/NN.json` (100 files) | ~350 KB, ~85 KB gzip each | when a product page or scan result opens; cached by the service worker |
| `catalogo/<versao>/ean/NN.json` (100 files) | ~10 KB each | on a scan; cached by the service worker |

`<versao>` = CMED publication date + hash of the index (e.g. `20261009-b0975d3862`). A new catalogue gets new paths,
so caches never serve a mix of versions. Shards use the same hash in Python and TypeScript (FNV-1a + murmur3
finaliser, mod 100). Both are tested with the same expected values.

### `busca.json`

```json
{ "cols": ["id","produto","substancias","laboratorio","apresentacao","dosagem","forma","tipo",
           "eans","unidade","quantidade","pmc_min","pmc_max","hosp","situacao"],
  "rows": [["538920110094105","HEPARINOX","ENOXAPARINA SÓDICA","CRISTÁLIA …","40 MG SOL INJ CT 6 SER …",
            "40 MG","solução injetável","Biológico",["7896676435610"],"seringa",6,…]] }
```

### Presentation record (`p/NN.json` → `{ "<GGREM>": record }`)

| Field | Type | Example |
|---|---|---|
| `id` | GGREM code | `"538920110094105"` |
| `produto` | string | `"HEPARINOX"` |
| `substancias` | string[] | `["ENOXAPARINA SÓDICA"]` |
| `laboratorio`, `cnpj` | string | |
| `registro` | 13 digits | |
| `apresentacao` | `{raw, dosagem, concentracao, forma, via, unidade, quantidade, volume_unidade, confiavel}` | `quantidade: 6, unidade: "seringa"` |
| `classe`, `tipo`, `regime` | string | |
| `tarja`, `prescricao` | string | `"Venda sob prescrição médica"` |
| `restricao_hospitalar`, `cap`, `confaz87`, `icms0` | boolean | |
| `lista_pis_cofins`, `analise_recursal` | string | |
| `comercializado` | `{ano, valor}` | |
| `eans` | string[] | |
| `pf`, `pmc` | number[] aligned with `meta.aliquotas` | `meta.aliquotas = ["sem impostos","0","12","12 ALC",…]` |
| `preco_com_asterisco` | boolean | |
| `anvisa` | `{registro, nome, situacao, categoria, vencimento, detentora, classe, principio_ativo}` | |
| `linha_cmed` | number | line in the source file, for audits |

## Storage choice

| Option | For | Against | Decision |
|---|---|---|---|
| **Static compressed JSON + IndexedDB (chosen)** | Free on GitHub Pages; nothing to install; search index downloaded once per version (~1 MB); details fetched on demand in small shards; works offline afterwards | Search runs in JS over 26k rows — measured 40–130 ms per query in Chrome with 4× CPU slowdown (not yet measured on a real phone); index kept in memory while searching | ✅ |
| SQLite in the browser (sql.js / wa-sqlite) | Real SQL, full-text search | +1 MB WebAssembly; the database (~20 MB) must be downloaded whole, unless an HTTP-range VFS is used (fragile on GitHub Pages); more moving parts | Reconsider if the catalogue grows past ~100k rows or needs complex queries |
| Everything in IndexedDB | Fully offline product pages | ~36 MB per device per month; iOS storage limits | Rejected — only the search index is stored |
| Server API (Supabase) | Smallest download | Needs a server and a network for every search; costs | Later, for pharmacy offers (Phase 3), not for public catalogue data |

**Public vs private data.** The catalogue is public data and is served as static files. It never mixes with the
person's medications, which stay on the device (`localStorage` today, see the roadmap for the IndexedDB migration).
