"""Reads CMED's free-text presentation ("APRESENTAÇÃO") into structured fields.

CMED writes presentations in a compact abbreviated style, e.g.

    40 MG SOL INJ CT 6 SER PREENC VD TRANS GRAD X 0,4 ML + SIST SEGURANÇA
    50 MG COM REV CT 2 BL AL PLAS INC X 10
    5 MG/ML XPE CT FR VD AMB X 120 ML + COP

The text is not standardised, so every derived field is best-effort and the raw text is always kept.
Anything the parser is unsure about is left empty rather than guessed: the app asks the person to
confirm the presentation and never derives a dose or schedule from it.
"""

from __future__ import annotations

import re
from dataclasses import asdict, dataclass

# Pharmaceutical forms, longest first so "COM REV LIB PROL" wins over "COM".
# (abbreviation, readable name, app unit, default route)
FORMS: list[tuple[str, str, str, str]] = [
    ("COM REV LIB PROL", "comprimido revestido de liberação prolongada", "comprimido", "oral"),
    ("COM REV LIB RETARD", "comprimido revestido de liberação retardada", "comprimido", "oral"),
    ("COM REV LIB MOD", "comprimido revestido de liberação modificada", "comprimido", "oral"),
    ("COM LIB PROL", "comprimido de liberação prolongada", "comprimido", "oral"),
    ("COM LIB RETARD", "comprimido de liberação retardada", "comprimido", "oral"),
    ("COM LIB MOD", "comprimido de liberação modificada", "comprimido", "oral"),
    ("COM REV", "comprimido revestido", "comprimido", "oral"),
    ("COM EFERV", "comprimido efervescente", "comprimido", "oral"),
    ("COM MAST", "comprimido mastigável", "comprimido", "oral"),
    ("COM ORODISP", "comprimido orodispersível", "comprimido", "oral"),
    ("COM DISP", "comprimido dispersível", "comprimido", "oral"),
    ("COM SUBL", "comprimido sublingual", "comprimido", "sublingual"),
    ("COM VAG", "comprimido vaginal", "comprimido", "vaginal"),
    ("COM SUS", "comprimido para suspensão", "comprimido", "oral"),
    ("COM", "comprimido", "comprimido", "oral"),
    ("DRG", "drágea", "comprimido", "oral"),
    ("PAST", "pastilha", "comprimido", "oral"),
    ("CAP DURA LIB PROL", "cápsula dura de liberação prolongada", "capsula", "oral"),
    ("CAP DURA LIB RETARD", "cápsula dura de liberação retardada", "capsula", "oral"),
    ("CAP DURA LIB MOD", "cápsula dura de liberação modificada", "capsula", "oral"),
    ("CAP GEL MOLE", "cápsula gelatinosa mole", "capsula", "oral"),
    ("CAP MOLE", "cápsula mole", "capsula", "oral"),
    ("CAP DURA", "cápsula dura", "capsula", "oral"),
    ("CAP", "cápsula", "capsula", "oral"),
    ("PO LIOF SOL INJ", "pó liofilizado para solução injetável", "frasco", "injetável"),
    ("PO LIOF", "pó liofilizado", "frasco", "injetável"),
    ("PO SOL INJ", "pó para solução injetável", "frasco", "injetável"),
    ("PO INJ", "pó injetável", "frasco", "injetável"),
    ("SOL INJ/DIL INFUS", "solução injetável / diluição para infusão", "ampola", "injetável"),
    ("SOL DIL INFUS", "solução para diluição para infusão", "ampola", "injetável"),
    ("SOL INJ", "solução injetável", "ampola", "injetável"),
    ("SUS INJ", "suspensão injetável", "ampola", "injetável"),
    ("EMU INJ", "emulsão injetável", "ampola", "injetável"),
    ("SOL GOT OFT", "solução oftálmica (gotas)", "ml", "oftálmica"),
    ("SOL OFT", "solução oftálmica", "ml", "oftálmica"),
    ("SOL GOT OR", "solução oral (gotas)", "ml", "oral"),
    ("SUS GOT OR", "suspensão oral (gotas)", "ml", "oral"),
    ("SOL INFUS", "solução para infusão", "ml", "injetável"),
    ("SUS SPR NAS", "suspensão spray nasal", "ml", "nasal"),
    ("SOL SPR NAS", "solução spray nasal", "ml", "nasal"),
    ("SOL SPR", "solução spray", "ml", "tópica"),
    ("LIQ INAL", "líquido para inalação", "ml", "inalatória"),
    ("SHAMP", "xampu", "ml", "tópica"),
    ("SUS OFT", "suspensão oftálmica", "ml", "oftálmica"),
    ("POM OFT", "pomada oftálmica", "unidade", "oftálmica"),
    ("GEL OFT", "gel oftálmico", "unidade", "oftálmica"),
    ("SOL NAS", "solução nasal", "ml", "nasal"),
    ("SUS NAS", "suspensão nasal", "ml", "nasal"),
    ("SOL INAL", "solução para inalação", "ml", "inalatória"),
    ("SUS AER", "suspensão aerossol", "unidade", "inalatória"),
    ("AER", "aerossol", "unidade", "inalatória"),
    ("PO INAL", "pó para inalação", "unidade", "inalatória"),
    ("SOL OR", "solução oral", "ml", "oral"),
    ("SUS OR", "suspensão oral", "ml", "oral"),
    ("PO SUS OR", "pó para suspensão oral", "ml", "oral"),
    ("PO SOL OR", "pó para solução oral", "ml", "oral"),
    ("EMU OR", "emulsão oral", "ml", "oral"),
    ("XPE", "xarope", "ml", "oral"),
    ("ELX", "elixir", "ml", "oral"),
    ("GRAN", "granulado", "sache", "oral"),
    ("SOL CAPI", "solução capilar", "ml", "tópica"),
    ("SOL TOP", "solução tópica", "ml", "tópica"),
    ("CREM VAG", "creme vaginal", "unidade", "vaginal"),
    ("CREM DERM", "creme dermatológico", "unidade", "tópica"),
    ("CREM", "creme", "unidade", "tópica"),
    ("POM DERM", "pomada dermatológica", "unidade", "tópica"),
    ("POM", "pomada", "unidade", "tópica"),
    ("GEL DERM", "gel dermatológico", "unidade", "tópica"),
    ("GEL", "gel", "unidade", "tópica"),
    ("LOC", "loção", "ml", "tópica"),
    ("ADES TRANSD", "adesivo transdérmico", "unidade", "transdérmica"),
    ("SUP", "supositório", "unidade", "retal"),
    ("OVL", "óvulo", "unidade", "vaginal"),
]

# Routes written explicitly in the text override the form's default route.
ROUTE_TOKENS = [
    (r"\bSC/IV\b|\bIV/SC\b", "subcutânea ou intravenosa"),
    (r"\bIM/IV\b|\bIV/IM\b", "intramuscular ou intravenosa"),
    (r"\bIV\b", "intravenosa"),
    (r"\bIM\b", "intramuscular"),
    (r"\bSC\b", "subcutânea"),
    (r"\bOFT\b", "oftálmica"),
    (r"\bNAS\b", "nasal"),
    (r"\bVAG\b", "vaginal"),
]

# Containers that hold countable units — "CT 6 SER" means 6 syringes.
UNIT_CONTAINERS = {
    "SER": "seringa",
    "AMP": "ampola",
    "FA": "frasco",
    "CARP": "unidade",  # carpule
    "CAR": "unidade",  # carpule
    "CANETA": "unidade",  # pen
    "CAN": "unidade",
    "CANET": "unidade",  # pen
    "ENV": "sache",
    "SACH": "sache",
    "BOLS": "unidade",
}
# Outer/inner packaging that may carry a count but isn't itself the unit taken.
PACK_CONTAINERS = {"CT", "CX", "EMB", "BL", "STR", "FR", "BG", "TB", "PT", "EST", "CART", "POTE", "FLAC"}

VOLUME_UNITS = {"ML", "L", "G", "MG", "KG", "MCG", "DOSES", "DOSE", "CM"}


@dataclass
class Presentation:
    raw: str
    dosagem: str | None = None  # text before the form, e.g. "40 MG" or "100 MG/ML"
    concentracao: str | None = None  # "40 MG/0,4 ML", "100 MG/ML"
    forma: str | None = None  # readable form
    forma_abrev: str | None = None
    via: str | None = None  # administration route (derived from the text)
    unidade: str | None = None  # DoseCerta unit kind: comprimido, capsula, seringa, ampola, frasco, ml, sache, unidade
    quantidade: float | None = None  # units in the package, in `unidade`
    volume_unidade: str | None = None  # e.g. "0,4 ML" per syringe
    confiavel: bool = False  # quantity and unit both parsed with a known pattern

    def to_dict(self) -> dict:
        return {k: v for k, v in asdict(self).items() if v not in (None, "")}


def clean(text: str) -> str:
    t = text.upper()
    t = re.sub(r"&NBSP;?\d*", " ", t)
    t = t.replace(" ", " ")
    t = re.sub(r"(\d)(MG|ML|G|MCG|UI)\b", r"\1 \2", t)  # "16MG" -> "16 MG"
    t = re.sub(r"\b(SOL|INJ|OR|CT|CX)\.", r"\1", t)  # "SOL. INJ." -> "SOL INJ"
    t = re.sub(r"PR[ÉE]\s*-\s*ENCHIDAS?|PREENCHIDAS?|PREENCH|PREENC", "PREENC", t)
    t = re.sub(r"\bTRANSX\b", "TRANS X", t)
    t = re.sub(r"\s+", " ", t)
    return t.strip()


def _num(s: str) -> float:
    return float(s.replace(".", "").replace(",", ".")) if "," in s else float(s)


def parse(text: str) -> Presentation:
    raw = (text or "").strip()
    p = Presentation(raw=raw)
    t = clean(raw)
    if not t:
        return p

    # 1. Form: first known abbreviation at a word boundary.
    form_match = None
    for abbr, name, unit, route in FORMS:
        m = re.search(r"(?<![A-Z])" + re.escape(abbr) + r"(?![A-Z])", t)
        if m and (form_match is None or m.start() < form_match[0].start()):
            form_match = (m, abbr, name, unit, route)
    if form_match:
        m, abbr, name, unit, route = form_match
        p.forma, p.forma_abrev, p.unidade, p.via = name, abbr, unit, route
        dosagem = t[: m.start()].strip(" -")
        rest = t[m.end():]
    else:
        dosagem, rest = "", t

    if dosagem and re.search(r"\d", dosagem):
        p.dosagem = dosagem
        if "/" in dosagem:
            p.concentracao = re.sub(r"\s*/\s*", "/", dosagem)

    for pattern, route in ROUTE_TOKENS:
        if re.search(pattern, rest):
            p.via = route
            break

    # Only the main package: anything after " + " is an accessory (cup, safety system, diluent…).
    main = re.split(r"\s\+\s?|\s?\+\s", rest)[0]
    tokens = main.split()

    # 2. Countable units held in containers: "CT 6 SER", "CX 100 AMP", "5 FA", "CX 1 SER".
    unit_count = None
    for i, tok in enumerate(tokens):
        if tok in UNIT_CONTAINERS:
            n = _int_before(tokens, i)
            unit_count = n if n is not None else 1
            if p.unidade in (None, "ampola", "frasco", "unidade") or tok == "SER":
                p.unidade = UNIT_CONTAINERS[tok]
            break

    # 3. Final "X <n> [unit]".
    x_value, x_unit = None, None
    xm = re.findall(r"\bX\s*([\d.,]+)\s*([A-Z]+)?", main)
    if xm:
        val, u = xm[-1]
        try:
            x_value = _num(val)
        except ValueError:
            x_value = None
        x_unit = u if u in VOLUME_UNITS else None

    if unit_count is not None:
        p.quantidade = float(unit_count)
        if x_value is not None and x_unit:
            p.volume_unidade = f"{_fmt(x_value)} {x_unit}"
            if p.dosagem and "/" not in p.dosagem and p.unidade == "seringa":
                p.concentracao = f"{p.dosagem}/{_fmt(x_value)} {x_unit}"
        p.confiavel = p.unidade is not None
    elif p.unidade in ("comprimido", "capsula") and x_value is not None and not x_unit:
        # "CT 2 BL AL PLAS INC X 10" -> 2 × 10
        mult = 1
        for i, tok in enumerate(tokens):
            if tok in ("BL", "STR", "ENV", "FR") and (n := _int_before(tokens, i)) is not None:
                mult *= n
        p.quantidade = x_value * mult
        p.confiavel = True
    elif p.unidade == "ml" and x_value is not None and x_unit == "ML":
        n_fr = next((n for i, tok in enumerate(tokens) if tok == "FR" and (n := _int_before(tokens, i))), 1)
        p.quantidade = x_value * n_fr
        p.confiavel = True
    elif p.unidade == "unidade" and x_value is not None and x_unit in ("G", "ML"):
        # creams/ointments: count tubes, keep the size
        n = next((n for i, tok in enumerate(tokens) if tok in ("BG", "TB", "PT") and (n := _int_before(tokens, i))), 1)
        p.quantidade = float(n)
        p.volume_unidade = f"{_fmt(x_value)} {x_unit}"
        p.confiavel = True
    elif p.unidade == "unidade" and x_value is not None and not x_unit:
        p.quantidade = x_value
        p.confiavel = True

    if p.quantidade is not None and p.quantidade <= 0:
        p.quantidade, p.confiavel = None, False
    return p


def _int_before(tokens: list[str], i: int) -> int | None:
    if i > 0 and re.fullmatch(r"\d{1,4}", tokens[i - 1]):
        return int(tokens[i - 1])
    return None


def _fmt(x: float) -> str:
    return (f"{x:.3f}".rstrip("0").rstrip(".")).replace(".", ",")


if __name__ == "__main__":  # quick manual check: python -m pipeline.catalogo.apresentacao "40 MG SOL INJ CT 6 SER ..."
    import json
    import sys

    print(json.dumps(parse(" ".join(sys.argv[1:])).to_dict(), ensure_ascii=False, indent=2))
