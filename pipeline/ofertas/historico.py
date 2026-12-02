"""Price history of real offers (server-side).

Built ONLY from the offers the authorised sources published in this run (public/ofertas/<fonte>/).
Nothing is estimated, interpolated or filled in: a day without data is simply absent.

Format (sharded by presentation like the catalogue):
  ofertas/historico/meta.json         {"atualizado_em", "arquivos": "{shard}.json", "dias_mantidos"}
  ofertas/historico/NN.json           {"<GGREM>": {"<pharmacyId>": {"nome", "p": [["YYYY-MM-DD", cents], …], "visto": "YYYY-MM-DD"}}}

Only stores currently approved (comerciantes.json, with publication on) are kept: a store that
leaves the programme or is un-approved has its whole history deleted on the next run.

A point is added only when the price CHANGES (plus the first observation); "visto" is the last day
the source still listed the offer. Points older than `dias_mantidos` are pruned, but the most recent
one is always kept so the current level is never lost.

The previous history is read back from the published site (it is public anyway), so it survives
the site being rebuilt from scratch on every deploy. If it can't be read, history restarts — it is
never reconstructed. If it exists but can't be read, the build stops (exit 2) so the live site
and its history stay as they are.

  python -m pipeline.ofertas.historico --ofertas public/ofertas \
      --anterior https://valentinasimao.github.io/dosecerta/ofertas/historico
"""

from __future__ import annotations

import argparse
import json
import sys
import urllib.error
import urllib.request
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

from pipeline.catalogo.build import shard

DIAS = 400


def current_offers(ofertas_dir: Path) -> dict[str, dict[str, dict]]:
    """{GGREM: {pharmacyId: {"nome", "cents"}}} from every provider's published files (lowest price per store)."""
    out: dict[str, dict[str, dict]] = {}
    for meta_f in sorted(ofertas_dir.glob("*/meta.json")):
        if meta_f.parent.name == "historico":
            continue
        meta = json.loads(meta_f.read_text())
        tmpl = meta.get("ofertas")
        if not tmpl:
            continue
        for f in (meta_f.parent / Path(tmpl).parent).glob("*.json"):
            for pid, offers in json.loads(f.read_text()).items():
                for o in offers:
                    c = o.get("packagePrice")
                    if not isinstance(c, int) or c <= 0:
                        continue
                    cur = out.setdefault(pid, {}).get(o["pharmacyId"])
                    if cur is None or c < cur["cents"]:
                        out[pid][o["pharmacyId"]] = {"nome": o.get("pharmacyName", ""), "cents": c}
    return out


def allowed_pharmacies(config: dict) -> set[str]:
    """pharmacyIds whose data may be kept: only approved stores, and only while publication is on."""
    if config.get("publicacao_habilitada") is not True:
        return set()
    return {f"{net}:{k}" for net in ("awin", "lomadee") for k, v in config.get(net, {}).items() if isinstance(v, dict) and v.get("aprovado") is True}


def merge(prev: dict, current: dict[str, dict[str, dict]], today: str, keep_days: int = DIAS, allowed: set[str] | None = None) -> dict:
    """
    `allowed`: when given, history of any pharmacy NOT in it is deleted now (store left the programme,
    approval withdrawn, or the network asked for removal — Awin terms 4.6/15.2.1: remove immediately).
    """
    keep = (lambda ph: True) if allowed is None else (lambda ph: ph in allowed)
    hist = {pid: {ph: {"nome": v["nome"], "p": [list(x) for x in v["p"]], "visto": v["visto"]} for ph, v in by.items() if keep(ph)} for pid, by in prev.items()}
    current = {pid: {ph: o for ph, o in by.items() if keep(ph)} for pid, by in current.items()}
    for pid, by in current.items():
        for ph, o in by.items():
            h = hist.setdefault(pid, {}).setdefault(ph, {"nome": o["nome"], "p": [], "visto": today})
            h["nome"] = o["nome"] or h["nome"]
            if not h["p"] or h["p"][-1][1] != o["cents"]:
                if h["p"] and h["p"][-1][0] == today:
                    h["p"][-1][1] = o["cents"]  # two runs on the same day: keep the later price
                else:
                    h["p"].append([today, o["cents"]])
            h["visto"] = today
    cutoff = (date.fromisoformat(today) - timedelta(days=keep_days)).isoformat()
    for pid in list(hist):
        for ph in list(hist[pid]):
            h = hist[pid][ph]
            if h["visto"] < cutoff:
                del hist[pid][ph]  # not listed for over a year
                continue
            old, recent = [x for x in h["p"] if x[0] < cutoff], [x for x in h["p"] if x[0] >= cutoff]
            h["p"] = ([old[-1]] if old else []) + recent
        if not hist[pid]:
            del hist[pid]
    return hist


def write(hist: dict, out: Path, now: str, keep_days: int = DIAS) -> None:
    out.mkdir(parents=True, exist_ok=True)
    for f in out.glob("*.json"):
        f.unlink()
    shards: dict[str, dict] = {}
    for pid, v in hist.items():
        shards.setdefault(shard(pid), {})[pid] = v
    for s, data in shards.items():
        (out / f"{s}.json").write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
    (out / "meta.json").write_text(json.dumps({"atualizado_em": now, "arquivos": "{shard}.json", "dias_mantidos": keep_days, "fragmentos": sorted(shards)}, ensure_ascii=False, indent=2))


class HistoryUnavailable(RuntimeError):
    """The published history exists but couldn't be read: don't publish, or it would be lost."""


def load_previous(source: str | None, opener=urllib.request.urlopen) -> dict:
    """
    Previous history from a folder or the published site.
    Not there yet (404 / no folder) → {} and history starts now.
    Any other failure → HistoryUnavailable: the build must stop so the live site (with its history)
    stays as it is, instead of being replaced by one without history.
    """
    if not source:
        return {}

    def read(name: str):
        if source.startswith("https://"):
            with opener(f"{source.rstrip('/')}/{name}", timeout=60) as r:
                return json.loads(r.read().decode("utf-8"))
        return json.loads((Path(source) / name).read_text())

    try:
        meta = read("meta.json")
    except FileNotFoundError:
        return {}
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return {}
        raise HistoryUnavailable(f"histórico publicado ilegível (HTTP {e.code})") from None
    except Exception as e:  # noqa: BLE001
        raise HistoryUnavailable(f"histórico publicado ilegível ({type(e).__name__})") from None
    try:
        hist: dict = {}
        for s in meta.get("fragmentos", []):
            hist.update(read(meta["arquivos"].replace("{shard}", s)))
        return hist
    except Exception as e:  # noqa: BLE001 — partial history must not overwrite the full one
        raise HistoryUnavailable(f"fragmento do histórico ilegível ({type(e).__name__})") from None


def main(argv=None) -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--ofertas", type=Path, default=Path("public/ofertas"))
    ap.add_argument("--anterior", help="pasta ou URL https do histórico já publicado")
    ap.add_argument("--dias", type=int, default=DIAS)
    a = ap.parse_args(argv)
    current = current_offers(a.ofertas)
    try:
        prev = load_previous(a.anterior)
    except HistoryUnavailable as e:
        print(f"::error::{e}. Build interrompido para não apagar o histórico do site publicado.")
        return 2
    if not current and not prev:
        print("Sem ofertas reais nesta execução e sem histórico anterior — nada a publicar.")
        return 0
    # NOTE: when every store is removed, an EMPTY history is written on purpose, so the published
    # copy is replaced (deleted) instead of lingering on the site.
    now = datetime.now(timezone.utc)
    config = json.loads((Path(__file__).parent / "comerciantes.json").read_text(encoding="utf-8"))
    hist = merge(prev, current, now.date().isoformat(), a.dias, allowed=allowed_pharmacies(config))
    write(hist, a.ofertas / "historico", now.isoformat(timespec="seconds"), a.dias)
    print(json.dumps({"apresentacoes": len(hist), "ofertas_hoje": sum(len(v) for v in current.values())}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
