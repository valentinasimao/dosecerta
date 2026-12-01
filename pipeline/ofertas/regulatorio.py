"""Server-side copy of the app's regulatory rules (src/lib/regulatory.ts).

Reads the SAME policy file the app uses (src/config/regulatorio.json), so offers that the app
would not show are never written to the public files in the first place. A parity test checks
that both implementations classify the same real catalogue rows identically.
"""

from __future__ import annotations

import json
import re
import unicodedata
from datetime import date
from pathlib import Path

POLICY_FILE = Path(__file__).resolve().parents[2] / "src" / "config" / "regulatorio.json"


def load_rules(path: Path = POLICY_FILE) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def norm(s: str | None) -> str:
    s = unicodedata.normalize("NFD", (s or "").lower())
    return re.sub(r"\s+", " ", "".join(c for c in s if unicodedata.category(c) != "Mn")).strip()


def registration_expired(vencimento: str | None, today: date) -> bool:
    m = re.match(r"^(\d{2})/(\d{4})$", vencimento or "")
    if not m:
        return False
    return int(m.group(2)) * 12 + int(m.group(1)) < today.year * 12 + today.month


def reg_category(item: dict, today: date | None = None) -> str:
    """Same order as regCategory() in the app: the most restrictive applicable category wins."""
    today = today or date.today()
    anvisa = item.get("anvisa") or {}
    tarja, tipo, cat, situacao = norm(item.get("tarja")), norm(item.get("tipo")), norm(anvisa.get("categoria")), norm(anvisa.get("situacao"))
    if item.get("restricao_hospitalar") is True or "radiofarmaco" in cat:
        return "hospitalar"
    if (situacao and situacao != "ativo") or registration_expired(anvisa.get("vencimento"), today):
        return "registro_inativo"
    if "preta" in tarja or "sob restricao" in tarja:
        return "controlado"
    if "biologic" in tipo or "biologic" in cat or "terapia avancada" in tipo or "produto de t" in cat:
        return "biologico"
    if "vermelha" in tarja:
        return "prescricao"
    if tarja in ("tarja sem tarja", "sem tarja"):
        return "isento"
    return "desconhecido"


def policy(rules: dict, category: str) -> dict:
    p = dict(rules["categorias"][category])
    p["affiliateLinks"] = bool(p["affiliateLinks"]) and bool(rules["links_de_afiliado_habilitados"])
    return p


def gtin_valid(code: str) -> bool:
    """GS1 check digit for GTIN-8/12/13/14."""
    if not code.isdigit() or len(code) not in (8, 12, 13, 14):
        return False
    digits = [int(c) for c in code]
    body = digits[:-1][::-1]
    total = sum(d * (3 if i % 2 == 0 else 1) for i, d in enumerate(body))
    return (10 - total % 10) % 10 == digits[-1]


def safe_url(url: str | None, hosts: list[str]) -> bool:
    """https, real host on the merchant's own domain list, no credentials or ports."""
    from urllib.parse import urlsplit

    if not url:
        return False
    try:
        u = urlsplit(str(url).strip())
    except ValueError:
        return False
    host = (u.hostname or "").lower()
    if u.scheme != "https" or u.username or u.password or u.port or "." not in host or re.fullmatch(r"[\d.]+", host):
        return False
    return any(host == h or host.endswith("." + h) for h in hosts)
