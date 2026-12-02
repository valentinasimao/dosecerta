"""Converts authorised price feeds into DoseCerta offer files.

Runs server-side only (GitHub Actions or a backend) because feeds need credentials:

    AWIN_FEED_URL=... python3 -m pipeline.ofertas.feeds awin --out public/ofertas
    python3 -m pipeline.ofertas.feeds awin --file feed.csv --out public/ofertas   # local test

Secrets come from environment variables (GitHub → Settings → Secrets and variables → Actions).
They are never written to the output, the repository, or the browser bundle: the published
files contain only offers (pharmacy, price, links) already matched to the official catalogue.

Matching is by barcode only (EAN/GTIN). An offer whose barcode isn't a catalogue presentation
is dropped and counted in the report — it is never attached to "something similar".

Since V0.4 the regulatory rules are enforced HERE as well as in the app (same policy file):
  - invalid GTIN check digits and barcodes shared by several presentations are quarantined;
  - only merchants listed in comerciantes.json are published, and only links to their domains;
  - presentations whose category may not show retail prices get no offers at all;
  - promotions without a verified full price, and promotions/conditional prices where the
    category doesn't allow discounts, are dropped;
  - affiliate URLs are never written while affiliate links are disabled;
  - verifiedAt is only the source's own date; the import time is stored separately (importedAt).
"""

from __future__ import annotations

import argparse
import csv
import gzip
import hashlib
import io
import json
import os
import re
import shutil
import sys
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

from pipeline.catalogo.build import shard
from pipeline.ofertas.regulatorio import gtin_valid, load_rules, policy, reg_category, safe_url

# Awin product-feed columns (Awin "Column Descriptions"). Several names are accepted because
# advertisers and feed formats differ; check them against the first real download.
AWIN_COLUMNS = {
    "ean": ["ean", "product_GTIN", "gtin", "upc"],
    "name": ["product_name", "title"],
    "price": ["search_price", "store_price", "display_price", "price"],
    "full_price": ["rrp_price", "base_price", "product_price_old"],
    "merchant": ["merchant_name"],
    "merchant_id": ["merchant_id"],
    "affiliate_url": ["aw_deep_link", "link"],
    "url": ["merchant_deep_link"],
    "delivery": ["delivery_cost"],
    "delivery_time": ["delivery_time"],
    "stock": ["in_stock", "stock_status", "availability"],
    "updated": ["last_updated", "update_date"],
    "for_sale": ["is_for_sale", "on_sale"],
    "saving": ["saving", "savings_percent"],
    "product_id": ["aw_product_id", "merchant_product_id", "id"],
}


def cents(v) -> int | None:
    if v is None:
        return None
    s = str(v).strip().replace("R$", "").replace("BRL", "").strip()
    if not s:
        return None
    if "," in s:
        s = s.replace(".", "").replace(",", ".")
    try:
        n = round(float(s) * 100)
    except ValueError:
        return None
    return n if n >= 0 else None


def digits(v) -> str:
    return re.sub(r"\D", "", str(v or ""))


def pick(row: dict, keys: list[str]):
    for k in keys:
        if k in row and str(row[k]).strip() != "":
            return row[k]
    return None


def load_catalog_eans(catalog_dir: Path) -> dict[str, list[str]]:
    """barcode → presentation ids, from the published catalogue."""
    meta = json.loads((catalog_dir / "meta.json").read_text())
    out: dict[str, list[str]] = {}
    ean_dir = catalog_dir / Path(meta["arquivos"]["ean"]).parent
    for f in ean_dir.glob("*.json"):
        out.update(json.loads(f.read_text()))
    return out


def lookup(ean: str, eans: dict[str, list[str]]) -> list[str]:
    if ean in eans:
        return eans[ean]
    if len(ean) == 14 and ean.startswith("0") and ean[1:] in eans:
        return eans[ean[1:]]
    if len(ean) == 12 and "0" + ean in eans:
        return eans["0" + ean]
    return []


def load_catalog_items(catalog_dir: Path, ids) -> dict[str, dict]:
    """Presentation details (for the regulatory category) for the given ids."""
    meta = json.loads((catalog_dir / "meta.json").read_text())
    tmpl = meta["arquivos"]["detalhe"]  # e.g. "<versao>/p/{shard}.json"
    out: dict[str, dict] = {}
    for s_ in {shard(i) for i in ids}:
        f = catalog_dir / tmpl.replace("{shard}", s_)
        if f.exists():
            data = json.loads(f.read_text())
            out.update({k: v for k, v in data.items() if k in ids})
    return out


def _truthy(v) -> bool:
    return str(v or "").strip().lower() in ("1", "yes", "true", "sim", "y")


def awin_record(r: dict) -> dict:
    """One Awin feed row → the provider-independent record that build_offers() validates."""
    return {
        "ean": digits(pick(r, AWIN_COLUMNS["ean"])),
        "name": str(pick(r, AWIN_COLUMNS["name"]) or ""),
        "price": cents(pick(r, AWIN_COLUMNS["price"])),
        "full_price": cents(pick(r, AWIN_COLUMNS["full_price"])),
        "merchant_id": str(pick(r, AWIN_COLUMNS["merchant_id"]) or ""),
        "url": pick(r, AWIN_COLUMNS["url"]),
        "affiliate_url": pick(r, AWIN_COLUMNS["affiliate_url"]),
        "delivery": cents(pick(r, AWIN_COLUMNS["delivery"])),
        "stock": str(pick(r, AWIN_COLUMNS["stock"]) or "").strip().lower(),
        "updated": _iso(pick(r, AWIN_COLUMNS["updated"])),
        "on_sale": _truthy(pick(r, AWIN_COLUMNS["for_sale"])) or (cents(pick(r, AWIN_COLUMNS["saving"])) or 0) > 0,
        "product_id": str(pick(r, AWIN_COLUMNS["product_id"]) or ""),
    }


def awin_offers(rows: list[dict], eans: dict[str, list[str]], now: str, *, items: dict[str, dict], merchants: dict[str, dict], rules: dict | None = None, today=None) -> tuple[dict[str, list[dict]], dict]:
    return build_offers("awin", "Feed de produtos Awin", [awin_record(r) for r in rows], eans, now, items=items, merchants=merchants, rules=rules, today=today, affiliate_domains=["awin1.com"])


def build_offers(provider: str, source: str, records: list[dict], eans: dict[str, list[str]], now: str, *, items: dict[str, dict], merchants: dict[str, dict], rules: dict | None = None, today=None, affiliate_domains: list[str] | None = None) -> tuple[dict[str, list[dict]], dict]:
    """
    The single gate every authorised source goes through (feeds AND APIs). Input: records already
    normalised by the source's adapter (centavos, ISO dates, digits-only EAN). The rules are the same
    for every provider, so adding a pharmacy/network never weakens them.
    """
    rules = rules or load_rules()
    by_id: dict[str, list[dict]] = {}
    rep = {
        "linhas": len(records), "sem_ean": 0, "gtin_invalido": 0, "ean_fora_do_catalogo": 0, "ean_ambiguo": 0,
        "comerciante_nao_autorizado": 0, "comerciante_nao_aprovado": 0, "sem_preco": 0, "bloqueado_categoria": {}, "promocao_sem_preco_cheio": 0,
        "promocao_ou_condicao_nao_permitida": 0, "link_removido": 0, "sem_data_da_fonte": 0, "duplicada": 0, "ofertas": 0,
    }
    seen: set[str] = set()
    for r in records:
        ean = r.get("ean") or ""
        if not ean:
            rep["sem_ean"] += 1
            continue
        if not gtin_valid(ean):
            rep["gtin_invalido"] += 1
            continue
        ids = lookup(ean, eans)
        if not ids:
            rep["ean_fora_do_catalogo"] += 1
            continue
        if len(ids) > 1:  # same barcode on several presentations: can't tell which one is sold
            rep["ean_ambiguo"] += 1
            continue
        pid = ids[0]
        merchant_id = r.get("merchant_id") or ""
        merchant = merchants.get(merchant_id)
        if not merchant:
            rep["comerciante_nao_autorizado"] += 1
            continue
        if merchant.get("aprovado") is not True:  # listed, but its programme/permission isn't confirmed yet
            rep["comerciante_nao_aprovado"] += 1
            continue
        price = r.get("price")
        if not price:
            rep["sem_preco"] += 1
            continue
        item = items.get(pid)
        cat = reg_category(item, today) if item else "desconhecido"
        pol = policy(rules, cat)
        if not pol["retailListing"]:
            rep["bloqueado_categoria"][cat] = rep["bloqueado_categoria"].get(cat, 0) + 1
            continue
        full = r.get("full_price")
        has_full = bool(full and full > price)
        flagged_sale = bool(r.get("on_sale"))
        if flagged_sale and not has_full:  # RDC 96/2008 art. 11 §4: no verified full price → not shown
            rep["promocao_sem_preco_cheio"] += 1
            continue
        if (flagged_sale or has_full) and not pol["discounts"]:
            rep["promocao_ou_condicao_nao_permitida"] += 1
            continue
        oid = hashlib.sha1(f"{provider}|{provider}:{merchant_id}|{ean}|{pid}".encode()).hexdigest()[:16]
        if oid in seen:  # same product listed twice by the same store: keep the first
            rep["duplicada"] += 1
            continue
        seen.add(oid)
        stock = r.get("stock") or ""
        offer = {
            "kind": "feed",
            "providerId": provider,
            "pharmacyId": f"{provider}:{merchant_id}",
            "pharmacyName": merchant["nome"],
            "product": {"ean": ean, "name": r.get("name") or "", "sourceProductId": r.get("product_id") or ""},
            "packagePrice": price,
            "availability": "in_stock" if stock in ("1", "yes", "true", "in stock", "in_stock", "available") else "out_of_stock" if stock in ("0", "no", "false", "out of stock", "out_of_stock", "unavailable") else "unknown",
            "coverage": "Loja online (sem preço por CEP)",
            "importedAt": now,
            "source": source,
        }
        if r.get("updated"):
            offer["verifiedAt"] = r["updated"]
        else:
            rep["sem_data_da_fonte"] += 1
        if has_full:
            offer["fullPrice"] = full
            offer["promotional"] = True
        if r.get("delivery") is not None:
            offer["deliveryFee"] = r["delivery"]
        url = r.get("url")
        if pol["pharmacyLinks"] and safe_url(url, merchant.get("dominios", [])):
            offer["url"] = str(url).strip()
        elif url:
            rep["link_removido"] += 1
        aff = r.get("affiliate_url")
        if aff and pol["affiliateLinks"] and safe_url(aff, affiliate_domains or []):
            offer["affiliateUrl"] = str(aff).strip()  # never while links_de_afiliado_habilitados is false
        offer["id"] = oid
        by_id.setdefault(pid, []).append(offer)
        rep["ofertas"] += 1
    return by_id, rep


def _iso(v) -> str | None:
    if not v:
        return None
    s = str(v).strip()
    for fmt in ("%Y-%m-%d %H:%M:%S", "%Y-%m-%dT%H:%M:%S", "%Y-%m-%d"):
        try:
            return datetime.strptime(s[:19], fmt).replace(tzinfo=timezone.utc).isoformat()
        except ValueError:
            continue
    return None


def write_offers(provider: str, by_id: dict[str, list[dict]], report: dict, out: Path, now: str) -> Path:
    pdir = out / provider
    if pdir.exists():
        shutil.rmtree(pdir)
    versao = datetime.now(timezone.utc).strftime("%Y%m%d%H%M")
    vdir = pdir / versao
    vdir.mkdir(parents=True)
    shards: dict[str, dict] = {}
    for pid, offers in by_id.items():
        shards.setdefault(shard(pid), {})[pid] = offers
    for s, data in shards.items():
        (vdir / f"{s}.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    (pdir / "meta.json").write_text(json.dumps({"atualizado_em": now, "fonte": provider, "ofertas": f"{versao}/{{shard}}.json", "relatorio": report}, ensure_ascii=False, indent=2))
    return pdir


def load_merchants(network: str) -> tuple[dict[str, dict], bool]:
    """(stores for this network, global publication switch). Both must allow a store before it is published."""
    d = json.loads((Path(__file__).parent / "comerciantes.json").read_text(encoding="utf-8"))
    return {k: v for k, v in d.get(network, {}).items() if isinstance(v, dict)}, d.get("publicacao_habilitada") is True


def publish_or_dry_run(provider: str, by_id: dict, rep: dict, out: Path, now: str, enabled: bool) -> None:
    """Writes the offer files only when publication is switched on; otherwise reports what WOULD be published."""
    rep["publicado"] = enabled
    if enabled:
        write_offers(provider, by_id, rep, out, now)
    else:
        print(f"::notice::{provider}: publicação desligada (comerciantes.json → publicacao_habilitada=false). Ensaio: {rep['ofertas']} oferta(s) seriam publicadas; nada foi escrito.")


def read_feed_bytes(args) -> bytes:
    if args.file:
        return Path(args.file).read_bytes()
    url = os.environ.get("AWIN_FEED_URL")
    if not url:
        raise SystemExit("AWIN_FEED_URL não definido (GitHub Secret). Nada a fazer.")
    with urllib.request.urlopen(url, timeout=300) as r:  # URL contains the feed key — never print it
        return r.read()


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("provider", choices=["awin"])
    ap.add_argument("--file", help="feed CSV (or .csv.gz) já baixado, para teste local")
    ap.add_argument("--catalogo", type=Path, default=Path("public/catalogo"))
    ap.add_argument("--out", type=Path, default=Path("public/ofertas"))
    a = ap.parse_args(argv)
    raw = read_feed_bytes(a)
    if raw[:2] == b"\x1f\x8b":
        raw = gzip.decompress(raw)
    rows = list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig", errors="replace"))))
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    eans = load_catalog_eans(a.catalogo)
    wanted = {i for r in rows for i in lookup(digits(pick(r, AWIN_COLUMNS["ean"])), eans)}
    merchants, enabled = load_merchants("awin")
    by_id, rep = awin_offers(rows, eans, now, items=load_catalog_items(a.catalogo, wanted), merchants=merchants)
    publish_or_dry_run(a.provider, by_id, rep, a.out, now, enabled)
    print(json.dumps(rep, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
