"""HTTP for authorised price APIs, run server-side only (GitHub Actions).

Three things every API source needs, in one place:

  RateLimiter  — never more than N calls per period (Lomadee: 10 requests/minute). The limiter is
                 conservative (default 9/min) and blocks; it never drops or "bursts".
  DiskCache    — responses kept on disk with the time they were fetched, so a repeated query within
                 the TTL costs no request, and every offer can say WHEN the source returned its price.
                 In GitHub Actions the folder is kept between runs with actions/cache.
  get_json()   — cache → rate limit → request; retries 429/5xx with backoff (honouring Retry-After),
                 stops at once on 401/403, and never puts the URL in an error message (it may carry
                 a key). A per-run request budget stops the job before it gets long or abusive.

No credentials are read here: the caller passes headers built from environment secrets.
"""

from __future__ import annotations

import hashlib
import json
import time
import urllib.error
import urllib.request
from collections import deque
from datetime import datetime, timezone
from pathlib import Path


class AuthError(RuntimeError):
    """The source refused the credentials (401/403). Retrying would not help."""


class BudgetExceeded(RuntimeError):
    """The per-run request budget is used up."""


class SourceError(RuntimeError):
    pass


class RateLimiter:
    def __init__(self, max_calls: int, period: float, *, clock=time.monotonic, sleep=time.sleep):
        if max_calls < 1 or period <= 0:
            raise ValueError("max_calls >= 1 and period > 0")
        self.max_calls, self.period, self.clock, self.sleep = max_calls, period, clock, sleep
        self.calls: deque[float] = deque()
        self.waited = 0.0

    def wait(self) -> None:
        while True:
            now = self.clock()
            while self.calls and now - self.calls[0] >= self.period:
                self.calls.popleft()
            if len(self.calls) < self.max_calls:
                self.calls.append(now)
                return
            delay = self.period - (now - self.calls[0]) + 0.01
            self.waited += delay
            self.sleep(delay)


class DiskCache:
    def __init__(self, folder: Path, ttl_seconds: float, *, clock=time.time):
        self.folder, self.ttl, self.clock = Path(folder), ttl_seconds, clock
        self.folder.mkdir(parents=True, exist_ok=True)

    def _path(self, key: str) -> Path:
        return self.folder / (hashlib.sha256(key.encode()).hexdigest()[:32] + ".json")

    def get(self, key: str, *, max_age: float | None = None) -> tuple[object, str] | None:
        """(payload, fetched_at ISO) if present and younger than max_age (default: the TTL)."""
        p = self._path(key)
        if not p.exists():
            return None
        try:
            entry = json.loads(p.read_text())
        except (OSError, ValueError):
            return None
        age = self.clock() - entry["t"]
        if age > (self.ttl if max_age is None else max_age):
            return None
        return entry["payload"], entry["fetched_at"]

    def put(self, key: str, payload: object) -> str:
        fetched_at = datetime.fromtimestamp(self.clock(), timezone.utc).isoformat(timespec="seconds")
        self._path(key).write_text(json.dumps({"t": self.clock(), "fetched_at": fetched_at, "payload": payload}, ensure_ascii=False))
        return fetched_at


class Budget:
    def __init__(self, max_requests: int):
        self.max, self.used = max_requests, 0

    def take(self) -> None:
        if self.used >= self.max:
            raise BudgetExceeded(f"orçamento de {self.max} requisições usado")
        self.used += 1


def get_json(url: str, *, cache_key: str, headers: dict[str, str], limiter: RateLimiter, cache: DiskCache | None,
             budget: Budget, label: str, retries: int = 3, timeout: float = 30,
             opener=urllib.request.urlopen, sleep=time.sleep) -> tuple[object, str, bool]:
    """
    Returns (payload, fetched_at, from_cache). cache_key must identify the query WITHOUT secrets.
    `label` names the request in errors and logs; the URL never appears in them.
    """
    if cache:
        hit = cache.get(cache_key)
        if hit:
            return hit[0], hit[1], True
    attempt = 0
    while True:
        budget.take()
        limiter.wait()
        req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "DoseCerta-pipeline/1 (+https://valentinasimao.github.io/dosecerta/)", **headers})
        try:
            with opener(req, timeout=timeout) as r:
                payload = json.loads(r.read().decode("utf-8"))
            fetched_at = cache.put(cache_key, payload) if cache else datetime.now(timezone.utc).isoformat(timespec="seconds")
            return payload, fetched_at, False
        except urllib.error.HTTPError as e:
            if e.code in (401, 403):
                raise AuthError(f"{label}: credenciais recusadas (HTTP {e.code}). Confira o token no GitHub Secrets.") from None
            if e.code in (429, 500, 502, 503, 504) and attempt < retries:
                retry_after = e.headers.get("Retry-After") if e.headers else None
                delay = min(float(retry_after), 120.0) if retry_after and retry_after.isdigit() else min(2 ** attempt * 5, 60)
                attempt += 1
                sleep(delay)
                continue
            raise SourceError(f"{label}: HTTP {e.code}") from None
        except (urllib.error.URLError, TimeoutError) as e:
            if attempt < retries:
                attempt += 1
                sleep(min(2 ** attempt * 5, 60))
                continue
            raise SourceError(f"{label}: falha de rede ({type(e).__name__})") from None
        except ValueError:
            raise SourceError(f"{label}: resposta não é JSON") from None
