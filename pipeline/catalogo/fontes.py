"""Reading the two official files.

CMED price list (TA_PRECO_MEDICAMENTO.csv) — one row per presentation, with EANs and regulated prices.
ANVISA registered medicines (DADOS_ABERTOS_MEDICAMENTOS.csv) — one row per registration, with status.

Both files change their encoding, header spelling and columns over time (e.g. new ICMS rates are added
as new columns), so columns are found by name pattern, never by position, and a missing required
column stops the build instead of producing a wrong catalogue.
"""

from __future__ import annotations

import csv
import io
import re
import unicodedata
from dataclasses import dataclass, field

CMED_URL = "https://dados.anvisa.gov.br/dados/TA_PRECO_MEDICAMENTO.csv"
ANVISA_URL = "https://dados.anvisa.gov.br/dados/DADOS_ABERTOS_MEDICAMENTOS.csv"


class FonteInvalida(Exception):
    """The file doesn't look like the expected official dataset."""


def decode(raw: bytes) -> str:
    for enc in ("utf-8-sig", "cp1252", "latin-1"):
        try:
            return raw.decode(enc)
        except UnicodeDecodeError:
            continue
    raise FonteInvalida("encoding desconhecido")


def key(s: str) -> str:
    """Header/name normal form: no accents, upper case, single spaces."""
    s = unicodedata.normalize("NFKD", s.replace(" ", " ").replace("﻿", ""))
    s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"\s+", " ", s).strip().upper()


def blank(v: str | None) -> str | None:
    """CMED writes missing values as '-', '    -     ', '- (*)'…"""
    if v is None:
        return None
    v = re.sub(r"\s+", " ", v.replace(" ", " ")).strip()
    return None if v in ("", "-", "- (*)", "(*)") else v


def yes(v: str | None) -> bool | None:
    v = blank(v)
    if v is None:
        return None
    k = key(v)
    return True if k in ("SIM", "S", "YES") else False if k in ("NAO", "N", "NO") else None


def money(v: str | None) -> tuple[float | None, bool]:
    """'1.234,56*' -> (1234.56, True). The asterisk is kept as a flag, not interpreted."""
    v = blank(v)
    if v is None:
        return None, False
    marked = "*" in v
    v = v.replace("*", "").replace("R$", "").strip()
    try:
        n = float(v.replace(".", "").replace(",", ".")) if "," in v else float(v)
    except ValueError:
        return None, marked
    return (n if n > 0 else None), marked


def digits(v: str | None) -> str | None:
    v = blank(v)
    if v is None:
        return None
    d = re.sub(r"\D", "", v)
    return d or None


def valid_gtin(code: str) -> bool:
    """GS1 check digit for EAN-8/12/13/14."""
    if not code or not code.isdigit() or len(code) not in (8, 12, 13, 14):
        return False
    body, check = code[:-1], int(code[-1])
    total = sum(int(c) * (3 if i % 2 == 0 else 1) for i, c in enumerate(reversed(body)))
    return (10 - total % 10) % 10 == check


# ── CMED ────────────────────────────────────────────────────────────────

CMED_REQUIRED = {
    "substancia": r"^SUBSTANCIA$",
    "cnpj": r"^CNPJ$",
    "laboratorio": r"^LABORATORIO$",
    "ggrem": r"^CODIGO GGREM$",
    "registro": r"^REGISTRO$",
    "produto": r"^PRODUTO$",
    "apresentacao": r"^APRESENTACAO$",
}
CMED_OPTIONAL = {
    "ean1": r"^EAN 1$",
    "ean2": r"^EAN 2$",
    "ean3": r"^EAN 3$",
    "classe": r"^CLASSE TERAPEUTICA$",
    "tipo": r"^TIPO DE PRODUTO",
    "regime": r"^REGIME DE PRECO$",
    "restricao_hospitalar": r"^RESTRICAO HOSPITALAR$",
    "cap": r"^CAP$",
    "confaz87": r"^CONFAZ 87$",
    "icms0": r"^ICMS 0%$",
    "analise_recursal": r"^ANALISE RECURSAL$",
    "lista_pis_cofins": r"^LISTA DE CONCESSAO",
    "comercializacao": r"^COMERCIALIZACAO( \d{4})?$",
    "tarja": r"^TARJA$",
    "destinacao": r"^DESTINACAO COMERCIAL$",
}
PRICE_COL = re.compile(r"^(PF|PMC) (SEM IMPOSTOS|(\d+(?:,\d+)?) ?%( ?ALC)?)$")


@dataclass
class CmedFile:
    rows: list[dict]
    columns: dict[str, int]
    price_columns: list[tuple[str, str, int]]  # (PF|PMC, rate label like "18" / "18 ALC" / "sem impostos", index)
    comercializacao_ano: str | None
    header_line: int
    warnings: list[str] = field(default_factory=list)


def read_cmed(raw: bytes) -> CmedFile:
    text = decode(raw)
    lines = text.splitlines()
    header_at = next((i for i, l in enumerate(lines[:200]) if "SUBST" in key(l) and "APRESENTA" in key(l)), None)
    if header_at is None:
        raise FonteInvalida("cabeçalho da lista CMED não encontrado")
    reader = csv.reader(io.StringIO("\n".join(lines[header_at:])), delimiter=";")
    header = next(reader)
    hk = [key(h) for h in header]

    columns: dict[str, int] = {}
    for name, pattern in {**CMED_REQUIRED, **CMED_OPTIONAL}.items():
        idx = next((i for i, h in enumerate(hk) if re.search(pattern, h)), None)
        if idx is not None:
            columns[name] = idx
    missing = [n for n in CMED_REQUIRED if n not in columns]
    if missing:
        raise FonteInvalida(f"colunas obrigatórias ausentes na lista CMED: {missing}")

    prices = []
    for i, h in enumerate(hk):
        m = PRICE_COL.match(h)
        if m:
            label = "sem impostos" if m.group(2) == "SEM IMPOSTOS" else m.group(3) + (" ALC" if m.group(4) else "")
            prices.append((m.group(1), label, i))
    if not any(p[0] == "PMC" for p in prices):
        raise FonteInvalida("nenhuma coluna de PMC encontrada")

    ano = None
    if "comercializacao" in columns:
        mm = re.search(r"(\d{4})", hk[columns["comercializacao"]])
        ano = mm.group(1) if mm else None

    rows, warnings = [], []
    for n, cells in enumerate(reader, start=header_at + 2):
        if not any(c.strip() for c in cells):
            continue
        if len(cells) < len(header):
            warnings.append(f"linha {n}: {len(cells)} colunas (esperado {len(header)}) — completada com vazios")
            cells = cells + [""] * (len(header) - len(cells))
        rows.append({"_linha": n, "_cells": cells})
    return CmedFile(rows, columns, prices, ano, header_at, warnings)


# ── ANVISA registrations ────────────────────────────────────────────────

ANVISA_COLUMNS = {
    "tipo_produto": "TIPO_PRODUTO",
    "nome": "NOME_PRODUTO",
    "data_finalizacao": "DATA_FINALIZACAO_PROCESSO",
    "categoria": "CATEGORIA_REGULATORIA",
    "registro": "NUMERO_REGISTRO_PRODUTO",
    "vencimento": "DATA_VENCIMENTO_REGISTRO",
    "processo": "NUMERO_PROCESSO",
    "classe": "CLASSE_TERAPEUTICA",
    "detentora": "EMPRESA_DETENTORA_REGISTRO",
    "situacao": "SITUACAO_REGISTRO",
    "principio_ativo": "PRINCIPIO_ATIVO",
}


def read_anvisa(raw: bytes) -> tuple[dict[str, dict], dict]:
    """Returns registrations keyed by 9-digit registration number, plus stats.

    The file repeats registrations (one line per process/holder change). When the same number appears
    more than once, an 'Ativo' line wins, then the most recently finalised process.
    """
    text = decode(raw)
    reader = csv.reader(io.StringIO(text), delimiter=";")
    header = [key(h) for h in next(reader)]
    idx = {}
    for name, col in ANVISA_COLUMNS.items():
        if col in header:
            idx[name] = header.index(col)
    for required in ("registro", "situacao", "nome"):
        if required not in idx:
            raise FonteInvalida(f"coluna {ANVISA_COLUMNS[required]} ausente no arquivo da ANVISA")

    out: dict[str, dict] = {}
    stats = {"linhas": 0, "sem_registro": 0, "repetidas": 0}
    for cells in reader:
        if not cells:
            continue
        stats["linhas"] += 1
        rec = {k: blank(cells[i]) if i < len(cells) else None for k, i in idx.items()}
        reg = digits(rec.get("registro"))
        if not reg:
            stats["sem_registro"] += 1
            continue
        reg = reg.zfill(9)[-9:]
        rec["registro"] = reg
        prev = out.get(reg)
        if prev is not None:
            stats["repetidas"] += 1
            if _rank(prev) >= _rank(rec):
                continue
        out[reg] = rec
    stats["registros_unicos"] = len(out)
    return out, stats


def _rank(rec: dict) -> tuple:
    active = key(rec.get("situacao") or "") == "ATIVO"
    d = rec.get("data_finalizacao") or ""
    m = re.match(r"(\d{2})/(\d{2})/(\d{4})", d)
    when = (m.group(3), m.group(2), m.group(1)) if m else ("", "", "")
    return (active, when)
