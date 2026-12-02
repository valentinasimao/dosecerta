"""Lomadee product API → DoseCerta offers (server-side only).

STATUS: prepared, NOT verified against the real API. Lomadee only shows its API documentation and
response format inside an approved account. Until then:
  - the endpoint and the way the token is sent come from configuration (GitHub *Variables*, not
    code), so nothing here guesses them;
  - the response fields are read through candidate names (LOMADEE_FIELDS), like the Awin columns;
  - `--descrever` prints only the FIELD NAMES and types of one response (no values, no token), so
    the mapping can be checked and corrected after the first real call;
  - nothing is published unless the store is listed under "lomadee" in comerciantes.json, which is
    empty until each pharmacy's programme approves DoseCerta.

Why a batch job and not one request per user search: the API allows 10 requests/minute for the
whole account. A daily job queries a fixed list of common continuous-use medicines (consultas.txt)
within a request budget, keeps the answers in a cache, and publishes static offer files that every
user reads for free. See docs/PRECOS_REAIS.md §"Feeds vs API".

Configuration (GitHub → Settings → Secrets and variables → Actions):
  secret   LOMADEE_TOKEN        token from Lomadee → your name → "Credenciais de API"
  variable LOMADEE_API_URL      search URL from Lomadee's API docs, with {q} where the search text goes
  variable LOMADEE_AUTH         how the token is sent: "header:<Header-Name>" or "query:<param>"
  variable LOMADEE_ITEMS_PATH   (optional) dotted path to the list of products in the response

Usage:
  python -m pipeline.ofertas.lomadee --descrever               # one request, prints the field names
  python -m pipeline.ofertas.lomadee --out public/ofertas      # daily job
"""

from __future__ import annotations

import argparse
import json
import os
import sys
import urllib.parse
from datetime import datetime, timezone
from pathlib import Path

from pipeline.ofertas.feeds import _iso, build_offers, cents, digits, load_catalog_eans, load_catalog_items, lookup, write_offers
from pipeline.ofertas.rede import AuthError, Budget, BudgetExceeded, DiskCache, RateLimiter, SourceError, get_json

HERE = Path(__file__).parent

# Candidate field names (dotted paths allowed). Check against `--descrever` after the first real call.
LOMADEE_FIELDS = {
    "items": ["products", "offers", "data", "items", "results"],
    "ean": ["ean", "gtin", "barcode", "product.ean", "product.gtin"],
    "name": ["name", "title", "productName", "product.name"],
    "price": ["price", "salePrice", "priceSale", "price.value", "pricing.price"],
    "full_price": ["priceFrom", "listPrice", "originalPrice", "price.from", "pricing.listPrice"],
    "store_id": ["store.id", "storeId", "advertiser.id", "advertiserId", "seller.id"],
    "url": ["url", "productUrl", "link.original"],
    "affiliate_url": ["link", "affiliateLink", "deeplink", "link.affiliate"],
    "delivery": ["shipping", "shippingPrice", "delivery.price"],
    "stock": ["available", "availability", "inStock", "stock"],
    "updated": ["updatedAt", "lastUpdate", "updated_at"],
    "id": ["id", "productId", "sku"],
}


def dig(obj, path: str):
    for part in path.split("."):
        if isinstance(obj, dict) and part in obj:
            obj = obj[part]
        else:
            return None
    return obj


def first(obj, paths: list[str], *, scalar: bool = True):
    """First candidate path with a value. Scalar fields skip objects/lists ("price": {"value": …}
    must fall through to "price.value", not return the object)."""
    for p in paths:
        v = dig(obj, p)
        if v in (None, "", [], {}):
            continue
        if scalar and isinstance(v, (dict, list)):
            continue
        return v
    return None


def items_of(payload, items_path: str | None = None) -> list[dict]:
    if isinstance(payload, list):
        return [x for x in payload if isinstance(x, dict)]
    found = dig(payload, items_path) if items_path else first(payload, LOMADEE_FIELDS["items"], scalar=False)
    return [x for x in found if isinstance(x, dict)] if isinstance(found, list) else []


def lomadee_record(it: dict, fetched_at: str) -> dict:
    """One product from the API → the provider-independent record build_offers() validates."""
    stock = first(it, LOMADEE_FIELDS["stock"])
    stock_s = ("true" if stock else "false") if isinstance(stock, bool) else str(stock or "").strip().lower()
    on_sale_full = cents(first(it, LOMADEE_FIELDS["full_price"]))
    return {
        "ean": digits(first(it, LOMADEE_FIELDS["ean"])),
        "name": str(first(it, LOMADEE_FIELDS["name"]) or ""),
        "price": cents(first(it, LOMADEE_FIELDS["price"])),
        "full_price": on_sale_full,
        "merchant_id": str(first(it, LOMADEE_FIELDS["store_id"]) or ""),
        "url": first(it, LOMADEE_FIELDS["url"]),
        "affiliate_url": first(it, LOMADEE_FIELDS["affiliate_url"]),
        "delivery": cents(first(it, LOMADEE_FIELDS["delivery"])),
        "stock": stock_s,
        # The price is what the API returned at fetched_at; a date from the source wins if it has one.
        "updated": _iso(first(it, LOMADEE_FIELDS["updated"])) or fetched_at,
        # A "from" price higher than the price means a promotion → needs the full-price rules.
        "on_sale": bool(on_sale_full),
        "product_id": str(first(it, LOMADEE_FIELDS["id"]) or ""),
    }


def describe(obj, depth: int = 0, max_depth: int = 4) -> object:
    """Shape of a JSON value with every value replaced by its type — safe to share."""
    if depth > max_depth:
        return "…"
    if isinstance(obj, dict):
        return {k: describe(v, depth + 1) for k, v in obj.items()}
    if isinstance(obj, list):
        return [describe(obj[0], depth + 1)] if obj else []
    return type(obj).__name__


class Config:
    def __init__(self, env=os.environ):
        self.token = env.get("LOMADEE_TOKEN", "")
        self.url = env.get("LOMADEE_API_URL", "")
        self.auth = env.get("LOMADEE_AUTH", "")
        self.items_path = env.get("LOMADEE_ITEMS_PATH") or None

    def problems(self) -> list[str]:
        p = []
        if not self.token:
            p.append("secret LOMADEE_TOKEN não definido")
        if "{q}" not in self.url or not self.url.startswith("https://"):
            p.append("variável LOMADEE_API_URL ausente ou sem {q} (copie a URL de busca da documentação da Lomadee)")
        if not (self.auth.startswith("header:") or self.auth.startswith("query:")):
            p.append('variável LOMADEE_AUTH deve ser "header:<Nome>" ou "query:<parametro>"')
        return p

    def request_for(self, q: str) -> tuple[str, dict[str, str]]:
        url = self.url.replace("{q}", urllib.parse.quote(q))
        kind, name = self.auth.split(":", 1)
        if kind == "header":
            return url, {name: self.token}
        sep = "&" if "?" in url else "?"
        return f"{url}{sep}{urllib.parse.quote(name)}={urllib.parse.quote(self.token)}", {}


def read_queries(path: Path) -> list[str]:
    return [l.strip() for l in path.read_text(encoding="utf-8").splitlines() if l.strip() and not l.startswith("#")]


def rotate(queries: list[str], budget: int, day: int) -> list[str]:
    """When the budget is smaller than the list, cover it over several days (different slice each day)."""
    if budget >= len(queries) or not queries:
        return queries
    start = (day * budget) % len(queries)
    return (queries + queries)[start:start + budget]


def fetch_all(cfg: Config, queries: list[str], *, limiter: RateLimiter, cache: DiskCache, budget: Budget, opener=None, sleep=None) -> tuple[list[dict], dict]:
    records, stats = [], {"consultas": 0, "do_cache": 0, "erros": 0, "parado_por_orcamento": False}
    kw = {}
    if opener:
        kw["opener"] = opener
    if sleep:
        kw["sleep"] = sleep
    for q in queries:
        url, headers = cfg.request_for(q)
        try:
            payload, fetched_at, cached = get_json(url, cache_key=f"lomadee|{q}", headers=headers, limiter=limiter, cache=cache, budget=budget, label=f"Lomadee '{q}'", **kw)
        except BudgetExceeded:
            stats["parado_por_orcamento"] = True
            break
        except SourceError as e:
            stats["erros"] += 1
            print(f"::warning::{e}")
            continue
        stats["consultas"] += 1
        stats["do_cache"] += int(cached)
        records += [lomadee_record(it, fetched_at) for it in items_of(payload, cfg.items_path)]
    return records, stats


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--consultas", type=Path, default=HERE / "consultas.txt")
    ap.add_argument("--catalogo", type=Path, default=Path("public/catalogo"))
    ap.add_argument("--out", type=Path, default=Path("public/ofertas"))
    ap.add_argument("--cache", type=Path, default=Path(".cache/lomadee"))
    ap.add_argument("--orcamento", type=int, default=120, help="máximo de requisições nesta execução")
    ap.add_argument("--por-minuto", type=int, default=9, help="limite de requisições por minuto (Lomadee: 10)")
    ap.add_argument("--ttl-horas", type=float, default=20)
    ap.add_argument("--descrever", action="store_true", help="uma requisição; mostra só os nomes dos campos")
    a = ap.parse_args(argv)

    cfg = Config()
    if cfg.problems():
        print("Lomadee não configurada — nada a fazer:\n  - " + "\n  - ".join(cfg.problems()))
        return 0
    limiter = RateLimiter(min(a.por_minuto, 10), 60)
    cache = DiskCache(a.cache, a.ttl_horas * 3600)
    queries = read_queries(a.consultas)
    try:
        if a.descrever:
            url, headers = cfg.request_for(queries[0])
            payload, _, _ = get_json(url, cache_key="lomadee-descrever", headers=headers, limiter=limiter, cache=None, budget=Budget(1), label="Lomadee")
            print(json.dumps(describe(payload), ensure_ascii=False, indent=2))
            return 0
        day = datetime.now(timezone.utc).timetuple().tm_yday
        records, stats = fetch_all(cfg, rotate(queries, a.orcamento, day), limiter=limiter, cache=cache, budget=Budget(a.orcamento))
    except AuthError as e:
        print(f"::error::{e}")
        return 1

    merchants = json.loads((HERE / "comerciantes.json").read_text(encoding="utf-8")).get("lomadee", {})
    merchants = {k: v for k, v in merchants.items() if isinstance(v, dict)}
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    eans = load_catalog_eans(a.catalogo)
    wanted = {i for r in records for i in lookup(r["ean"], eans)}
    by_id, rep = build_offers("lomadee", "API de produtos Lomadee", records, eans, now, items=load_catalog_items(a.catalogo, wanted),
                              merchants=merchants, affiliate_domains=["lomadee.com", "lomadee.com.br", "redir.lomadee.com"])
    rep["requisicoes"] = stats
    write_offers("lomadee", by_id, rep, a.out, now)
    print(json.dumps(rep, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
