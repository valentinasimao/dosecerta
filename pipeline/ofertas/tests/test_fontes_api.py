"""Server-side API integration: rate limiting, cache, retries, Lomadee adapter, price history.

All responses here are SYNTHETIC (fictional products and prices, invented store ids) and only
exercise the code; they are never published. No network access."""

import io
import json
import tempfile
import unittest
import urllib.error
from datetime import date
from pathlib import Path

from pipeline.ofertas import historico, lomadee
from pipeline.ofertas.rede import AuthError, Budget, BudgetExceeded, DiskCache, RateLimiter, SourceError, get_json

TODAY = date(2026, 12, 1)
EANS = {"7890000000017": ["P-OTC"], "7890000000024": ["P-RX"], "7890000000031": ["P-BIO"]}
ACTIVE = {"registro": "1", "situacao": "Ativo", "vencimento": "12/2030"}
ITEMS = {
    "P-OTC": {"tarja": "Tarja Sem Tarja", "tipo": "Genérico", "anvisa": ACTIVE},
    "P-RX": {"tarja": "Tarja Vermelha", "tipo": "Genérico", "anvisa": ACTIVE},
    "P-BIO": {"tarja": "Tarja Vermelha", "tipo": "Biológico", "anvisa": ACTIVE},
}
STORES = {"901": {"nome": "Farmácia Teste A", "dominios": ["example.com"], "aprovado": True}}


class FakeClock:
    def __init__(self):
        self.t = 0.0

    def __call__(self):
        return self.t

    def sleep(self, s):
        self.t += s


class Resp(io.BytesIO):
    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


def http_error(code, retry_after=None):
    hdrs = {"Retry-After": retry_after} if retry_after else {}
    return urllib.error.HTTPError("https://api.example.invalid/x?token=SECRET", code, "err", hdrs, None)


class TestRateLimiter(unittest.TestCase):
    def test_never_more_than_n_calls_in_any_period(self):
        c = FakeClock()
        rl = RateLimiter(9, 60, clock=c, sleep=c.sleep)
        times = []
        for _ in range(30):
            rl.wait()
            times.append(c.t)
        for i in range(len(times)):
            window = [t for t in times if times[i] <= t < times[i] + 60]
            self.assertLessEqual(len(window), 9)
        self.assertGreater(c.t, 180)  # 30 calls at 9/min need > 3 minutes


class TestGetJson(unittest.TestCase):
    def setUp(self):
        self.c = FakeClock()
        self.rl = RateLimiter(10, 60, clock=self.c, sleep=self.c.sleep)
        self.tmp = tempfile.TemporaryDirectory()
        self.cache = DiskCache(Path(self.tmp.name), 3600, clock=lambda: 1_700_000_000 + self.c.t)

    def tearDown(self):
        self.tmp.cleanup()

    def test_cache_hit_costs_no_request_and_keeps_fetch_time(self):
        calls = []

        def opener(req, timeout):
            calls.append(req.full_url)
            return Resp(b'{"ok": 1}')

        p1, t1, c1 = get_json("https://api.example.invalid/q", cache_key="k", headers={}, limiter=self.rl, cache=self.cache, budget=Budget(5), label="t", opener=opener, sleep=self.c.sleep)
        p2, t2, c2 = get_json("https://api.example.invalid/q", cache_key="k", headers={}, limiter=self.rl, cache=self.cache, budget=Budget(5), label="t", opener=opener, sleep=self.c.sleep)
        self.assertEqual((p1, c1, p2, c2), ({"ok": 1}, False, {"ok": 1}, True))
        self.assertEqual(t1, t2)
        self.assertEqual(len(calls), 1)

    def test_429_is_retried_honouring_retry_after(self):
        seq = [http_error(429, "7"), Resp(b"[]")]

        def opener(req, timeout):
            x = seq.pop(0)
            if isinstance(x, Exception):
                raise x
            return x

        before = self.c.t
        payload, _, _ = get_json("https://x.invalid", cache_key="r", headers={}, limiter=self.rl, cache=None, budget=Budget(5), label="t", opener=opener, sleep=self.c.sleep)
        self.assertEqual(payload, [])
        self.assertGreaterEqual(self.c.t - before, 7)

    def test_auth_failure_stops_immediately_and_never_shows_the_url_or_token(self):
        def opener(req, timeout):
            raise http_error(401)

        with self.assertRaises(AuthError) as cm:
            get_json("https://x.invalid?token=SECRET", cache_key="a", headers={}, limiter=self.rl, cache=None, budget=Budget(5), label="Lomadee 'dipirona'", opener=opener, sleep=self.c.sleep)
        self.assertNotIn("SECRET", str(cm.exception))
        self.assertNotIn("x.invalid", str(cm.exception))

    def test_server_errors_give_up_after_retries_without_leaking_url(self):
        def opener(req, timeout):
            raise http_error(503)

        b = Budget(10)
        with self.assertRaises(SourceError) as cm:
            get_json("https://x.invalid?token=SECRET", cache_key="s", headers={}, limiter=self.rl, cache=None, budget=b, label="t", opener=opener, sleep=self.c.sleep)
        self.assertEqual(b.used, 4)  # first try + 3 retries
        self.assertNotIn("SECRET", str(cm.exception))

    def test_budget_stops_the_run(self):
        b = Budget(1)
        get_json("https://x.invalid/1", cache_key="b1", headers={}, limiter=self.rl, cache=None, budget=b, label="t", opener=lambda r, timeout: Resp(b"{}"), sleep=self.c.sleep)
        with self.assertRaises(BudgetExceeded):
            get_json("https://x.invalid/2", cache_key="b2", headers={}, limiter=self.rl, cache=None, budget=b, label="t", opener=lambda r, timeout: Resp(b"{}"), sleep=self.c.sleep)


class TestLomadeeAdapter(unittest.TestCase):
    def test_not_configured_does_nothing_and_says_what_is_missing(self):
        cfg = lomadee.Config({})
        self.assertEqual(len(cfg.problems()), 3)
        self.assertEqual(lomadee.Config({"LOMADEE_TOKEN": "t", "LOMADEE_API_URL": "https://api.example.invalid/s?q={q}", "LOMADEE_AUTH": "header:x-token"}).problems(), [])

    def test_token_goes_where_configured_and_query_is_encoded(self):
        cfg = lomadee.Config({"LOMADEE_TOKEN": "T0K", "LOMADEE_API_URL": "https://api.example.invalid/s?q={q}", "LOMADEE_AUTH": "header:x-token"})
        self.assertEqual(cfg.request_for("ácido 100 mg"), ("https://api.example.invalid/s?q=%C3%A1cido%20100%20mg", {"x-token": "T0K"}))
        cfg.auth = "query:token"
        url, h = cfg.request_for("a")
        self.assertTrue(url.endswith("&token=T0K"))
        self.assertEqual(h, {})

    def test_maps_nested_fields_and_uses_fetch_time_when_source_has_no_date(self):
        it = {"id": "77", "name": "Produto Teste 500 mg", "ean": "7890000000017", "price": {"value": "12,90"}, "store": {"id": 901}, "url": "https://www.example.com/p/77", "available": True}
        r = lomadee.lomadee_record(it, "2026-12-01T06:00:00+00:00")
        self.assertEqual((r["ean"], r["price"], r["merchant_id"], r["stock"], r["updated"]), ("7890000000017", 1290, "901", "true", "2026-12-01T06:00:00+00:00"))

    def test_describe_shows_field_names_and_types_but_no_values(self):
        d = lomadee.describe({"products": [{"name": "Remédio X", "price": 9.9, "store": {"id": 3}}], "token": "SECRET"})
        self.assertEqual(d, {"products": [{"name": "str", "price": "float", "store": {"id": "int"}}], "token": "str"})
        self.assertNotIn("SECRET", json.dumps(d))

    def test_rotation_covers_the_whole_list_over_days(self):
        q = [f"q{i}" for i in range(10)]
        seen = set()
        for day in range(4):
            seen |= set(lomadee.rotate(q, 3, day))
        self.assertEqual(seen, set(q))
        self.assertEqual(lomadee.rotate(q, 50, 1), q)

    def test_same_regulatory_gate_as_feeds_and_nothing_published_without_approved_stores(self):
        from pipeline.ofertas.feeds import build_offers
        recs = [lomadee.lomadee_record(x, "2026-12-01T06:00:00+00:00") for x in [
            {"ean": "7890000000017", "price": "12,90", "store": {"id": "901"}, "url": "https://www.example.com/a"},   # OTC, approved store
            {"ean": "7890000000031", "price": "990,00", "store": {"id": "901"}},                                   # biological → blocked
            {"ean": "7890000000017", "price": "10,00", "store": {"id": "999"}},                                    # store not approved
            {"ean": "7890000000017", "price": "9,00", "priceFrom": "15,00", "store": {"id": "901"}},                  # duplicate store/product
        ]]
        by_id, rep = build_offers("lomadee", "API de produtos Lomadee", recs, EANS, "2026-12-01T06:00:00+00:00", items=ITEMS, merchants=STORES, today=TODAY)
        self.assertEqual(rep["ofertas"], 1)
        self.assertEqual(rep["bloqueado_categoria"], {"biologico": 1})
        self.assertEqual(rep["comerciante_nao_autorizado"], 1)
        self.assertEqual(rep["duplicada"], 1)
        o = by_id["P-OTC"][0]
        self.assertEqual((o["providerId"], o["pharmacyId"], o["verifiedAt"], o["packagePrice"]), ("lomadee", "lomadee:901", "2026-12-01T06:00:00+00:00", 1290))
        self.assertNotIn("affiliateUrl", o)  # affiliate links stay off
        _, rep_empty = build_offers("lomadee", "x", recs, EANS, "n", items=ITEMS, merchants={}, today=TODAY)
        self.assertEqual(rep_empty["ofertas"], 0)

    def test_fetch_all_survives_errors_and_stops_at_budget(self):
        cfg = lomadee.Config({"LOMADEE_TOKEN": "t", "LOMADEE_API_URL": "https://api.example.invalid/s?q={q}", "LOMADEE_AUTH": "header:x"})
        c = FakeClock()
        seq = {"a": Resp(json.dumps({"products": [{"ean": "7890000000017", "price": 5, "store": {"id": "901"}}]}).encode()), "b": http_error(404)}

        def opener(req, timeout):
            x = seq[req.full_url[-1]]
            if isinstance(x, Exception):
                raise x
            return x

        with tempfile.TemporaryDirectory() as d:
            recs, st = lomadee.fetch_all(cfg, ["a", "b", "c"], limiter=RateLimiter(9, 60, clock=c, sleep=c.sleep), cache=DiskCache(Path(d), 60), budget=Budget(2), opener=opener, sleep=c.sleep)
        self.assertEqual(len(recs), 1)
        self.assertEqual(st["erros"], 1)
        self.assertTrue(st["parado_por_orcamento"])


class TestHistory(unittest.TestCase):
    def test_store_no_longer_approved_has_its_history_deleted(self):
        prev = {"P1": {"awin:1": {"nome": "A", "p": [["2026-11-01", 1000]], "visto": "2026-11-30"},
                       "awin:2": {"nome": "B", "p": [["2026-11-01", 900]], "visto": "2026-11-30"}}}
        h = historico.merge(prev, {"P1": {"awin:2": {"nome": "B", "cents": 800}}}, "2026-12-01", allowed={"awin:1"})
        self.assertEqual(list(h["P1"]), ["awin:1"])
        self.assertEqual(historico.merge(prev, {}, "2026-12-01", allowed=set()), {})

    def test_allowed_set_follows_switch_and_approval(self):
        cfg = {"publicacao_habilitada": True, "awin": {"1": {"aprovado": True}, "2": {"aprovado": False}, "comentario": "x"}, "lomadee": {"9": {"aprovado": True}}}
        self.assertEqual(historico.allowed_pharmacies(cfg), {"awin:1", "lomadee:9"})
        self.assertEqual(historico.allowed_pharmacies({**cfg, "publicacao_habilitada": False}), set())

    def test_points_only_when_price_changes_and_keeps_last_seen(self):
        h = historico.merge({}, {"P1": {"awin:1": {"nome": "A", "cents": 1000}}}, "2026-11-01")
        h = historico.merge(h, {"P1": {"awin:1": {"nome": "A", "cents": 1000}}}, "2026-11-02")
        h = historico.merge(h, {"P1": {"awin:1": {"nome": "A", "cents": 900}}}, "2026-11-03")
        self.assertEqual(h["P1"]["awin:1"]["p"], [["2026-11-01", 1000], ["2026-11-03", 900]])
        self.assertEqual(h["P1"]["awin:1"]["visto"], "2026-11-03")

    def test_nothing_is_invented_for_days_without_data(self):
        h = historico.merge({}, {"P1": {"a": {"nome": "A", "cents": 1000}}}, "2026-11-01")
        h = historico.merge(h, {}, "2026-11-20")  # source silent: no new point, last seen unchanged
        self.assertEqual(h["P1"]["a"]["p"], [["2026-11-01", 1000]])
        self.assertEqual(h["P1"]["a"]["visto"], "2026-11-01")

    def test_pruning_keeps_the_latest_old_point_and_drops_long_gone_offers(self):
        prev = {"P1": {"a": {"nome": "A", "p": [["2025-01-01", 1500], ["2025-06-01", 1200], ["2026-11-01", 1100]], "visto": "2026-11-01"},
                       "gone": {"nome": "B", "p": [["2025-01-01", 900]], "visto": "2025-01-02"}}}
        h = historico.merge(prev, {}, "2026-12-01", keep_days=400)
        self.assertEqual(h["P1"]["a"]["p"], [["2025-06-01", 1200], ["2026-11-01", 1100]])
        self.assertNotIn("gone", h["P1"])

    def test_reads_published_offers_writes_shards_and_round_trips(self):
        from pipeline.ofertas.feeds import write_offers
        with tempfile.TemporaryDirectory() as d:
            out = Path(d)
            write_offers("awin", {"P1": [{"pharmacyId": "awin:1", "pharmacyName": "A", "packagePrice": 1290}, {"pharmacyId": "awin:1", "pharmacyName": "A", "packagePrice": 1190}]}, {}, out, "n")
            cur = historico.current_offers(out)
            self.assertEqual(cur, {"P1": {"awin:1": {"nome": "A", "cents": 1190}}})  # lowest per store
            historico.write(historico.merge({}, cur, "2026-12-01"), out / "historico", "n")
            again = historico.load_previous(str(out / "historico"))
            self.assertEqual(again["P1"]["awin:1"]["p"], [["2026-12-01", 1190]])
            self.assertEqual(historico.load_previous(str(out / "nao-existe")), {})

    def test_published_history_404_starts_fresh_but_other_failures_stop_the_build(self):
        def opener_404(url, timeout):
            raise http_error(404)

        def opener_500(url, timeout):
            raise http_error(500)

        self.assertEqual(historico.load_previous("https://site.invalid/h", opener=opener_404), {})
        with self.assertRaises(historico.HistoryUnavailable):
            historico.load_previous("https://site.invalid/h", opener=opener_500)


if __name__ == "__main__":
    unittest.main()
