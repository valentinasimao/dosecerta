"""Builds DoseCerta's medication catalogue from the official ANVISA/CMED files.

    python3 -m pipeline.catalogo.build --cmed data/raw/TA_PRECO_MEDICAMENTO.csv \
        [--anvisa data/raw/DADOS_ABERTOS_MEDICAMENTOS.csv] [--fontes data/raw/fontes.json] \
        [--out public/catalogo]

Output (static files, served by GitHub Pages and cached on the phone):

    public/catalogo/meta.json                  version, sources, counts, file paths
    public/catalogo/<versao>/busca.json        compact search index (one row per presentation)
    public/catalogo/<versao>/p/<00-99>.json    full presentation records, by last 2 digits of the GGREM code
    public/catalogo/<versao>/ean/<00-99>.json  barcode → presentation ids, by last 2 digits of the barcode
    public/catalogo/relatorio.json             what was merged, dropped or could not be parsed

The phone downloads meta.json (tiny) on each visit, the search index once per catalogue version,
and only the shards it needs for a scan or a product page.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import shutil
import sys
from datetime import datetime, timezone
from pathlib import Path

from . import apresentacao
from .fontes import CMED_URL, ANVISA_URL, FonteInvalida, blank, digits, key, money, read_anvisa, read_cmed, valid_gtin, yes

MIN_ROWS = 10_000  # a CMED list smaller than this is treated as a broken download

TARJA = {
    "TARJA VERMELHA": "Venda sob prescrição médica",
    "TARJA VERMELHA SOB RESTRICAO": "Venda sob prescrição médica, com retenção da receita",
    "TARJA PRETA": "Venda sob prescrição médica, com retenção da receita (controlado)",
    "TARJA SEM TARJA": "Venda sem prescrição médica",
}


def build_records(cmed_raw: bytes, anvisa_raw: bytes | None = None) -> tuple[list[dict], dict]:
    cm = read_cmed(cmed_raw)
    c = cm.columns
    report: dict = {
        "linhas_cmed": len(cm.rows),
        "avisos_leitura": cm.warnings[:200],
        "duplicadas_exatas": 0,
        "ggrem_mesclados": [],
        "sem_ggrem": 0,
        "eans_invalidos": [],
        "eans_compartilhados": 0,
        "apresentacao_nao_interpretada": 0,
        "precos_com_asterisco": 0,
    }

    anvisa, anvisa_stats = ({}, None)
    if anvisa_raw is not None:
        anvisa, anvisa_stats = read_anvisa(anvisa_raw)
        report["anvisa"] = anvisa_stats

    by_id: dict[str, dict] = {}
    seen_rows: set[str] = set()
    for row in cm.rows:
        cells = row["_cells"]
        sig = hashlib.sha1("\x1f".join(x.strip() for x in cells).encode()).hexdigest()
        if sig in seen_rows:
            report["duplicadas_exatas"] += 1
            continue
        seen_rows.add(sig)

        get = lambda name: blank(cells[c[name]]) if name in c else None  # noqa: E731
        ggrem = digits(get("ggrem"))
        if not ggrem:
            report["sem_ggrem"] += 1
            continue

        eans = []
        for col in ("ean1", "ean2", "ean3"):
            e = digits(get(col))
            if not e:
                continue
            if not valid_gtin(e):
                report["eans_invalidos"].append({"ggrem": ggrem, "ean": e})
            if e not in eans:
                eans.append(e)

        pf, pmc, marked = {}, {}, False
        for kind, label, i in cm.price_columns:
            v, m = money(cells[i])
            marked = marked or m
            if v is not None:
                (pf if kind == "PF" else pmc)[label] = v
        if marked:
            report["precos_com_asterisco"] += 1

        ap = apresentacao.parse(get("apresentacao") or "")
        if not ap.confiavel:
            report["apresentacao_nao_interpretada"] += 1

        registro = digits(get("registro"))
        tarja = get("tarja")
        rec = {
            "id": ggrem,
            "produto": get("produto"),
            "substancias": [s.strip() for s in (get("substancia") or "").split(";") if s.strip()],
            "laboratorio": get("laboratorio"),
            "cnpj": get("cnpj"),
            "registro": registro,
            "apresentacao": ap.to_dict(),
            "classe": get("classe"),
            "tipo": get("tipo"),
            "regime": get("regime"),
            "tarja": tarja,
            "prescricao": TARJA.get(key(tarja)) if tarja else None,
            "restricao_hospitalar": yes(get("restricao_hospitalar")),
            "cap": yes(get("cap")),
            "confaz87": yes(get("confaz87")),
            "icms0": yes(get("icms0")),
            "analise_recursal": get("analise_recursal"),
            "lista_pis_cofins": get("lista_pis_cofins"),
            "comercializado": {"ano": cm.comercializacao_ano, "valor": yes(get("comercializacao"))} if "comercializacao" in c else None,
            "eans": eans,
            "pf": pf,
            "pmc": pmc,
            "preco_com_asterisco": marked or None,
            "linha_cmed": row["_linha"],
        }

        reg9 = registro[:9] if registro and len(registro) >= 9 else None
        if reg9 and reg9 in anvisa:
            a = anvisa[reg9]
            venc = a.get("vencimento")
            rec["anvisa"] = {
                "registro": reg9,
                "nome": a.get("nome"),
                "situacao": a.get("situacao"),
                "categoria": a.get("categoria"),
                "vencimento": f"{venc[:2]}/{venc[2:]}" if venc and len(venc) == 6 else venc,
                "detentora": a.get("detentora"),
                "classe": a.get("classe"),
                "principio_ativo": a.get("principio_ativo"),
            }

        prev = by_id.get(ggrem)
        if prev is None:
            by_id[ggrem] = rec
        else:
            # Same presentation listed twice (e.g. once per substance): keep one, union what differs.
            report["ggrem_mesclados"].append(ggrem)
            prev["substancias"] += [s for s in rec["substancias"] if s not in prev["substancias"]]
            prev["eans"] += [e for e in rec["eans"] if e not in prev["eans"]]
            for k in ("pf", "pmc"):
                for lbl, v in rec[k].items():
                    prev[k].setdefault(lbl, v)
            prev["restricao_hospitalar"] = prev["restricao_hospitalar"] or rec["restricao_hospitalar"]

    records = list(by_id.values())
    ean_count: dict[str, int] = {}
    for r in records:
        for e in r["eans"]:
            ean_count[e] = ean_count.get(e, 0) + 1
    report["eans_compartilhados"] = sum(1 for v in ean_count.values() if v > 1)
    report["apresentacoes"] = len(records)
    report["eans"] = len(ean_count)
    if anvisa:
        report["com_dados_anvisa"] = sum(1 for r in records if "anvisa" in r)
    report["ggrem_mesclados"] = report["ggrem_mesclados"][:200]
    report["eans_invalidos"] = report["eans_invalidos"][:200]
    report["aliquotas"] = sorted({lbl for _, lbl, _ in cm.price_columns}, key=_rate_order)
    return records, report


def _rate_order(label: str) -> tuple:
    if label == "sem impostos":
        return (-1, 0)
    base = label.replace(" ALC", "")
    return (float(base.replace(",", ".")), 1 if "ALC" in label else 0)


def pmc_range(rec: dict) -> tuple[float | None, float | None]:
    """Lowest/highest PMC across state ICMS rates (Free Trade Area and 0% excluded unless exempt)."""
    vals = [
        v for lbl, v in rec["pmc"].items()
        if lbl != "sem impostos" and "ALC" not in lbl and (lbl != "0" or rec.get("icms0"))
    ]
    return (min(vals), max(vals)) if vals else (None, None)


SEARCH_COLS = ["id", "produto", "substancias", "laboratorio", "apresentacao", "dosagem", "forma", "tipo",
               "eans", "unidade", "quantidade", "pmc_min", "pmc_max", "hosp", "situacao"]


def search_row(r: dict) -> list:
    lo, hi = pmc_range(r)
    ap = r["apresentacao"]
    return [
        r["id"], r["produto"], " + ".join(r["substancias"]), r["laboratorio"], ap.get("raw"), ap.get("dosagem"),
        ap.get("forma"), r["tipo"], r["eans"], ap.get("unidade"), ap.get("quantidade"), lo, hi,
        1 if r["restricao_hospitalar"] else 0, (r.get("anvisa") or {}).get("situacao"),
    ]


def shard(code: str) -> str:
    """FNV-1a 32-bit hash + murmur3 finaliser, mod 100, zero-padded.

    The finaliser spreads barcodes evenly (they share long prefixes like 789…). The app computes the
    same value in src/lib/catalog/shard.ts — both are covered by tests with the same expected values.
    """
    h = 0x811C9DC5
    for ch in code.encode():
        h ^= ch
        h = (h * 0x01000193) & 0xFFFFFFFF
    h ^= h >> 16
    h = (h * 0x85EBCA6B) & 0xFFFFFFFF
    h ^= h >> 13
    h = (h * 0xC2B2AE35) & 0xFFFFFFFF
    h ^= h >> 16
    return f"{h % 100:02d}"


def compact(r: dict, rates: list[str]) -> dict:
    """Detail record as stored: prices become arrays aligned with meta.aliquotas; empty fields dropped."""
    out = {k: v for k, v in r.items() if v not in (None, [], {}) and k not in ("pf", "pmc")}
    for k in ("pf", "pmc"):
        if r[k]:
            out[k] = [r[k].get(rate) for rate in rates]
    return out


def write(records: list[dict], report: dict, fontes: list[dict], out: Path) -> dict:
    if len(records) < MIN_ROWS:
        raise FonteInvalida(f"apenas {len(records)} apresentações — abaixo do mínimo de {MIN_ROWS}; catálogo não publicado")

    records.sort(key=lambda r: ((r["produto"] or ""), r["apresentacao"].get("raw") or "", r["id"]))
    busca = {"cols": SEARCH_COLS, "rows": [search_row(r) for r in records]}
    busca_bytes = _dumps(busca)
    digest = hashlib.sha256(busca_bytes).hexdigest()[:10]
    stamp = next((f.get("publicado") for f in fontes if f.get("nome") == "CMED" and f.get("publicado")), None)
    versao = f"{(stamp or datetime.now(timezone.utc).strftime('%Y-%m-%d')).replace('-', '')}-{digest}"

    # Replace any previous version so the repository holds one catalogue at a time.
    out.mkdir(parents=True, exist_ok=True)
    for old in out.iterdir():
        if old.is_dir():
            shutil.rmtree(old)
    vdir = out / versao
    (vdir / "p").mkdir(parents=True)
    (vdir / "ean").mkdir()
    (vdir / "busca.json").write_bytes(busca_bytes)

    rates = report["aliquotas"]
    shards: dict[str, dict] = {}
    for r in records:
        shards.setdefault(shard(r["id"]), {})[r["id"]] = compact(r, rates)
    for s, data in shards.items():
        (vdir / "p" / f"{s}.json").write_bytes(_dumps(data))

    eans: dict[str, dict[str, list[str]]] = {}
    for r in records:
        for e in r["eans"]:
            eans.setdefault(shard(e), {}).setdefault(e, []).append(r["id"])
    for s, data in eans.items():
        (vdir / "ean" / f"{s}.json").write_bytes(_dumps(data))

    meta = {
        "versao": versao,
        "gerado_em": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "fontes": fontes,
        "totais": {"apresentacoes": len(records), "produtos": len({(r["produto"], r["laboratorio"]) for r in records}), "eans": report["eans"]},
        "aliquotas": report["aliquotas"],
        "arquivos": {"busca": f"{versao}/busca.json", "detalhe": f"{versao}/p/{{shard}}.json", "ean": f"{versao}/ean/{{shard}}.json"},
        "tamanho_busca_bytes": len(busca_bytes),
    }
    (out / "meta.json").write_bytes(_dumps(meta, pretty=True))
    (out / "relatorio.json").write_bytes(_dumps(report, pretty=True))
    return meta


def _dumps(obj, pretty: bool = False) -> bytes:
    if pretty:
        return json.dumps(obj, ensure_ascii=False, indent=2).encode()
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")).encode()


def file_info(path: Path, nome: str, url: str, known: dict | None) -> dict:
    data = path.read_bytes()
    info = {"nome": nome, "url": url, "bytes": len(data), "sha256": hashlib.sha256(data).hexdigest()}
    if known:
        info.update({k: v for k, v in known.items() if k in ("last_modified", "etag", "baixado_em", "publicado")})
    return info


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--cmed", required=True, type=Path)
    ap.add_argument("--anvisa", type=Path)
    ap.add_argument("--fontes", type=Path, help="fontes.json written by pipeline.catalogo.fetch")
    ap.add_argument("--publicado", help="CMED publication date YYYY-MM-DD, if not in fontes.json")
    ap.add_argument("--out", type=Path, default=Path("public/catalogo"))
    a = ap.parse_args(argv)

    known = json.loads(a.fontes.read_text()) if a.fontes and a.fontes.exists() else {}
    fontes = [file_info(a.cmed, "CMED", CMED_URL, known.get("CMED"))]
    if a.publicado:
        fontes[0]["publicado"] = a.publicado
    if a.anvisa:
        fontes.append(file_info(a.anvisa, "ANVISA", ANVISA_URL, known.get("ANVISA")))

    try:
        records, report = build_records(a.cmed.read_bytes(), a.anvisa.read_bytes() if a.anvisa else None)
        meta = write(records, report, fontes, a.out)
    except FonteInvalida as e:
        print(f"ERRO: {e}", file=sys.stderr)
        return 2
    print(json.dumps({"versao": meta["versao"], **meta["totais"], "relatorio": str(a.out / "relatorio.json")}, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
