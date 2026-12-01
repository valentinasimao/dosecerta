"""Converts authorised price feeds into DoseCerta offer files.

Runs server-side only (GitHub Actions or a backend) because feeds need credentials:

    AWIN_FEED_URL=... python3 -m pipeline.ofertas.feeds awin --out public/ofertas
    python3 -m pipeline.ofertas.feeds awin --file feed.csv --out public/ofertas   # local test

Secrets come from environment variables (GitHub → Settings → Secrets and variables → Actions).
They are never written to the output, the repository, or the browser bundle: the published
files contain only offers (pharmacy, price, links) already matched to the official catalogue.

Matching is by barcode only (EAN/GTIN). An offer whose barcode isn't a catalogue presentation
is dropped and counted in the report — it is never attached to "something similar".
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


def awin_offers(rows: list[dict], eans: dict[str, list[str]], now: str) -> tuple[dict[str, list[dict]], dict]:
    by_id: dict[str, list[dict]] = {}
    rep = {"linhas": len(rows), "sem_ean": 0, "ean_fora_do_catalogo": 0, "sem_preco": 0, "ofertas": 0}
    for r in rows:
        ean = digits(pick(r, AWIN_COLUMNS["ean"]))
        if not ean:
            rep["sem_ean"] += 1
            continue
        ids = lookup(ean, eans)
        if not ids:
            rep["ean_fora_do_catalogo"] += 1
            continue
        price = cents(pick(r, AWIN_COLUMNS["price"]))
        if not price:
            rep["sem_preco"] += 1
            continue
        full = cents(pick(r, AWIN_COLUMNS["full_price"]))
        stock = str(pick(r, AWIN_COLUMNS["stock"]) or "").strip().lower()
        merchant = str(pick(r, AWIN_COLUMNS["merchant"]) or "Farmácia")
        offer = {
            "kind": "feed",
            "providerId": "awin",
            "pharmacyId": f"awin:{pick(r, AWIN_COLUMNS['merchant_id']) or merchant}",
            "pharmacyName": merchant,
            "product": {"ean": ean, "name": str(pick(r, AWIN_COLUMNS["name"]) or ""), "sourceProductId": str(pick(r, AWIN_COLUMNS["product_id"]) or "")},
            "packagePrice": price,
            "availability": "in_stock" if stock in ("1", "yes", "true", "in stock", "in_stock") else "out_of_stock" if stock in ("0", "no", "false", "out of stock", "out_of_stock") else "unknown",
            "coverage": "BR (online)",
            "verifiedAt": _iso(pick(r, AWIN_COLUMNS["updated"])) or now,
            "source": "Feed de produtos Awin",
        }
        if full and full > price:
            offer["fullPrice"] = full
        d = cents(pick(r, AWIN_COLUMNS["delivery"]))
        if d is not None:
            offer["deliveryFee"] = d
        if (u := pick(r, AWIN_COLUMNS["url"])):
            offer["url"] = str(u)
        if (a := pick(r, AWIN_COLUMNS["affiliate_url"])):
            offer["affiliateUrl"] = str(a)
        for pid in ids:
            o = dict(offer, id=hashlib.sha1(f"awin|{offer['pharmacyId']}|{ean}|{pid}".encode()).hexdigest()[:16])
            by_id.setdefault(pid, []).append(o)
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
    by_id, rep = awin_offers(rows, load_catalog_eans(a.catalogo), now)
    write_offers(a.provider, by_id, rep, a.out, now)
    print(json.dumps(rep, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    sys.exit(main())
