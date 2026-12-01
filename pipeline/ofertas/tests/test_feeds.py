"""Feed converter tests. The fixture is SYNTHETIC (fictional pharmacies, example.* URLs) and only
exercises the conversion; it is never published."""

import csv
import json
import tempfile
import unittest
from pathlib import Path

from pipeline.catalogo.build import shard
from pipeline.ofertas.feeds import awin_offers, cents, write_offers

FIX = Path(__file__).parent / "fixtures" / "awin_sintetico.csv"
EANS = {"7896676435610": ["506725100105507"], "7896676430875": ["506720020081107"]}


class TestAwin(unittest.TestCase):
    def setUp(self):
        rows = list(csv.DictReader(FIX.open(encoding="utf-8")))
        self.by_id, self.rep = awin_offers(rows, EANS, "2026-12-01T12:00:00+00:00")

    def test_only_exact_barcodes_are_kept(self):
        self.assertEqual(list(self.by_id), ["506725100105507"])
        self.assertEqual(self.rep, {"linhas": 5, "sem_ean": 1, "ean_fora_do_catalogo": 1, "sem_preco": 1, "ofertas": 2})

    def test_fields_in_centavos(self):
        a, b = self.by_id["506725100105507"]
        self.assertEqual(a["packagePrice"], 21800)
        self.assertEqual(a["deliveryFee"], 1500)
        self.assertEqual(a["availability"], "in_stock")
        self.assertEqual(a["url"], "https://farmacia-a.example/heparinox")
        self.assertTrue(a["affiliateUrl"].startswith("https://www.awin1.com/"))
        self.assertEqual(a["verifiedAt"], "2026-12-01T10:00:00+00:00")
        self.assertEqual((b["packagePrice"], b["fullPrice"], b["availability"]), (23000, 25000, "out_of_stock"))

    def test_cents(self):
        self.assertEqual(cents("218.00"), 21800)
        self.assertEqual(cents("1.234,56"), 123456)
        self.assertEqual(cents("R$ 36,33"), 3633)
        self.assertIsNone(cents(""))
        self.assertIsNone(cents("-1"))

    def test_output_layout_matches_the_app(self):
        with tempfile.TemporaryDirectory() as d:
            pdir = write_offers("awin", self.by_id, self.rep, Path(d), "2026-12-01T12:00:00+00:00")
            meta = json.loads((pdir / "meta.json").read_text())
            f = pdir / meta["ofertas"].replace("{shard}", shard("506725100105507"))
            self.assertEqual(len(json.loads(f.read_text())["506725100105507"]), 2)
            self.assertNotIn("AWIN_FEED_URL", (pdir / "meta.json").read_text())


if __name__ == "__main__":
    unittest.main()
