"""Downloads the official files from dados.anvisa.gov.br (no credentials needed).

    python3 -m pipeline.catalogo.fetch --dir data/raw

Writes data/raw/TA_PRECO_MEDICAMENTO.csv, data/raw/DADOS_ABERTOS_MEDICAMENTOS.csv and data/raw/fontes.json
(URL, Last-Modified, ETag, size, SHA-256, download time). Uses conditional requests, so a run when
nothing changed downloads nothing and exits with code 3 ("unchanged").
"""

from __future__ import annotations

import argparse
import hashlib
import json
import sys
import urllib.request
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from pathlib import Path
from urllib.error import HTTPError

from .fontes import ANVISA_URL, CMED_URL

FILES = {"CMED": (CMED_URL, "TA_PRECO_MEDICAMENTO.csv"), "ANVISA": (ANVISA_URL, "DADOS_ABERTOS_MEDICAMENTOS.csv")}
UA = "DoseCerta-catalogo/0.2 (+https://github.com/valentinasimao/dosecerta)"


def fetch(dir: Path, previous: dict) -> tuple[dict, bool]:
    dir.mkdir(parents=True, exist_ok=True)
    out, changed = {}, False
    for nome, (url, fname) in FILES.items():
        target = dir / fname
        prev = previous.get(nome, {})
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        if target.exists() and prev.get("etag"):
            req.add_header("If-None-Match", prev["etag"])
        if target.exists() and prev.get("last_modified"):
            req.add_header("If-Modified-Since", prev["last_modified"])
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                data = r.read()
                lm = r.headers.get("Last-Modified")
                info = {
                    "url": url,
                    "etag": r.headers.get("ETag"),
                    "last_modified": lm,
                    "publicado": parsedate_to_datetime(lm).date().isoformat() if lm else None,
                    "bytes": len(data),
                    "sha256": hashlib.sha256(data).hexdigest(),
                    "baixado_em": datetime.now(timezone.utc).isoformat(timespec="seconds"),
                }
                target.write_bytes(data)
                changed = changed or info["sha256"] != prev.get("sha256")
                out[nome] = info
                print(f"{nome}: {len(data):,} bytes, Last-Modified {lm}")
        except HTTPError as e:
            if e.code == 304:
                print(f"{nome}: sem alteração (304)")
                out[nome] = prev
            else:
                raise
    return out, changed


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dir", type=Path, default=Path("data/raw"))
    a = ap.parse_args(argv)
    meta_path = a.dir / "fontes.json"
    previous = json.loads(meta_path.read_text()) if meta_path.exists() else {}
    info, changed = fetch(a.dir, previous)
    meta_path.write_text(json.dumps(info, indent=2, ensure_ascii=False))
    return 0 if changed else 3


if __name__ == "__main__":
    sys.exit(main())
