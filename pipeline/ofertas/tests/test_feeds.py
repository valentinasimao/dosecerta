"""Feed converter tests. The fixture is SYNTHETIC (fictional products, example.* or real-pharmacy
domains only as URL shapes) and only exercises the conversion; it is never published."""

import csv
import json
import tempfile
import unittest
from datetime import date
from pathlib import Path

from pipeline.catalogo.build import shard
from pipeline.ofertas.feeds import awin_offers, cents, write_offers
from pipeline.ofertas.regulatorio import gtin_valid, load_rules, reg_category, safe_url

FIX = Path(__file__).parent / "fixtures" / "awin_sintetico.csv"
NOW = "2026-12-01T12:00:00+00:00"
TODAY = date(2026, 12, 1)

# Synthetic catalogue: barcode → presentation id, and the regulatory fields of each presentation.
EANS = {
    "7890000000017": ["P-OTC"],
    "7890000000024": ["P-RX"],
    "7890000000031": ["P-BIO"],
    "7890000000048": ["P-A", "P-B"],  # same barcode on two presentations
    "7890000000062": ["P-UNK"],
    "7890000000079": ["P-HOSP"],
    "7890000000086": ["P-RX2"],
}
ACTIVE = {"registro": "1", "situacao": "Ativo", "vencimento": "12/2030"}
ITEMS = {
    "P-OTC": {"tarja": "Tarja Sem Tarja", "tipo": "Genérico", "anvisa": ACTIVE},
    "P-RX": {"tarja": "Tarja Vermelha", "tipo": "Genérico", "anvisa": ACTIVE},
    "P-RX2": {"tarja": "Tarja Vermelha", "tipo": "Similar", "anvisa": ACTIVE},
    "P-BIO": {"tarja": "Tarja Vermelha", "tipo": "Biológico", "anvisa": ACTIVE},
    "P-UNK": {"tarja": None, "tipo": "Novo", "anvisa": ACTIVE},
    "P-HOSP": {"tarja": "Tarja Vermelha", "tipo": "Genérico", "restricao_hospitalar": True, "anvisa": ACTIVE},
}
REAL_FILE = json.loads((Path(__file__).parents[1] / "comerciantes.json").read_text(encoding="utf-8"))
# Conversion tests use the real store list marked as approved (the real file keeps them unapproved).
MERCHANTS = {k: {**v, "aprovado": True} for k, v in REAL_FILE["awin"].items() if isinstance(v, dict)}


class TestAwin(unittest.TestCase):
    def setUp(self):
        with FIX.open(encoding="utf-8") as f:
            rows = list(csv.DictReader(f))
        self.by_id, self.rep = awin_offers(rows, EANS, NOW, items=ITEMS, merchants=MERCHANTS, today=TODAY)

    def test_report_counts_every_rule(self):
        self.assertEqual(
            self.rep,
            {
                "linhas": 14, "sem_ean": 1, "gtin_invalido": 1, "ean_fora_do_catalogo": 1, "ean_ambiguo": 1,
                "comerciante_nao_autorizado": 1, "comerciante_nao_aprovado": 0, "sem_preco": 1,
                "bloqueado_categoria": {"biologico": 1, "desconhecido": 1, "hospitalar": 1},
                "promocao_sem_preco_cheio": 1, "promocao_ou_condicao_nao_permitida": 1, "link_removido": 1,
                "sem_data_da_fonte": 1, "duplicada": 0, "ofertas": 3,
            },
        )
        self.assertEqual(sorted(self.by_id), ["P-OTC", "P-RX"])

    def test_no_affiliate_urls_while_disabled(self):
        self.assertFalse(load_rules()["links_de_afiliado_habilitados"])
        for offers in self.by_id.values():
            for o in offers:
                self.assertNotIn("affiliateUrl", o)
                self.assertNotIn("awin1.com", json.dumps(o))

    def test_otc_offers_in_centavos_with_verified_promo(self):
        a, b = self.by_id["P-OTC"]
        self.assertEqual((a["packagePrice"], a["deliveryFee"], a["availability"]), (1290, 990, "in_stock"))
        self.assertEqual(a["url"], "https://www.paguemenos.com.br/p/1")
        self.assertEqual(a["pharmacyName"], "Pague Menos")  # name from the allowlist, not the feed
        self.assertEqual((b["packagePrice"], b["fullPrice"], b["promotional"], b["availability"]), (1000, 1290, True, "out_of_stock"))

    def test_source_date_is_not_the_import_date(self):
        a = self.by_id["P-OTC"][0]
        self.assertEqual(a["verifiedAt"], "2026-12-01T10:00:00+00:00")
        self.assertEqual(a["importedAt"], NOW)
        (rx,) = self.by_id["P-RX"]
        self.assertNotIn("verifiedAt", rx)  # feed had no date: the app never shows it as current
        self.assertEqual(rx["importedAt"], NOW)

    def test_links_only_to_the_merchants_own_https_domain(self):
        (rx,) = self.by_id["P-RX"]
        self.assertNotIn("url", rx)  # http://loja-falsa.example was removed

    def test_cents(self):
        self.assertEqual(cents("218.00"), 21800)
        self.assertEqual(cents("1.234,56"), 123456)
        self.assertEqual(cents("R$ 36,33"), 3633)
        self.assertIsNone(cents(""))
        self.assertIsNone(cents("-1"))

    def test_output_layout_matches_the_app(self):
        with tempfile.TemporaryDirectory() as d:
            pdir = write_offers("awin", self.by_id, self.rep, Path(d), NOW)
            meta = json.loads((pdir / "meta.json").read_text())
            f = pdir / meta["ofertas"].replace("{shard}", shard("P-OTC"))
            self.assertEqual(len(json.loads(f.read_text())["P-OTC"]), 2)
            self.assertNotIn("AWIN_FEED_URL", (pdir / "meta.json").read_text())


class TestRules(unittest.TestCase):
    def test_gtin(self):
        self.assertTrue(gtin_valid("7896676435610"))  # Heparinox, real
        self.assertTrue(gtin_valid("07896676435610"))
        self.assertFalse(gtin_valid("7896676435611"))
        self.assertFalse(gtin_valid("12345"))

    def test_safe_url(self):
        self.assertTrue(safe_url("https://www.paguemenos.com.br/x", ["paguemenos.com.br"]))
        for bad in ["http://www.paguemenos.com.br/x", "https://paguemenos.com.br.evil.example/x", "https://user:pw@paguemenos.com.br/", "https://paguemenos.com.br:8443/", "javascript:alert(1)", "https://1.2.3.4/"]:
            self.assertFalse(safe_url(bad, ["paguemenos.com.br"]), bad)

    def test_categories(self):
        self.assertEqual(reg_category({"tarja": "Tarja Vermelha", "anvisa": {"situacao": "Inativo"}}, TODAY), "registro_inativo")
        self.assertEqual(reg_category({"tarja": "Tarja Vermelha", "anvisa": {"situacao": "Ativo", "vencimento": "10/2026"}}, TODAY), "registro_inativo")
        self.assertEqual(reg_category({"tarja": "Tarja Vermelha", "anvisa": {"situacao": "Ativo", "vencimento": "12/2026"}}, TODAY), "prescricao")
        self.assertEqual(reg_category({"tarja": "Tarja Sem Tarja", "anvisa": {"categoria": "Radiofármaco"}}, TODAY), "hospitalar")
        self.assertEqual(reg_category({"tarja": "Tarja Vermelha", "tipo": "Produto de Terapia Avançada"}, TODAY), "biologico")


class TestParityWithApp(unittest.TestCase):
    """The app (src/lib/regulatory.test.ts) checks the same file: both must agree on real rows."""

    def test_real_catalogue_rows(self):
        fix = json.loads((Path(__file__).parents[3] / "src" / "lib" / "__fixtures__" / "categorias.json").read_text(encoding="utf-8"))
        for it in fix["itens"]:
            self.assertEqual(reg_category(it, TODAY), it["esperado"], it["produto"])


if __name__ == "__main__":
    unittest.main()


class TestPublicationSwitch(unittest.TestCase):
    """Integrations stay off until the founder approves: the REAL configuration publishes nothing."""

    def test_real_configuration_has_publication_off_and_no_store_approved(self):
        self.assertIs(REAL_FILE["publicacao_habilitada"], False)
        for net in ("awin", "lomadee"):
            for k, v in REAL_FILE.get(net, {}).items():
                if isinstance(v, dict):
                    self.assertIs(v.get("aprovado"), False, f"{net}:{k}")

    def test_listed_but_unapproved_store_is_refused(self):
        rows = list(csv.DictReader(FIX.open(encoding="utf-8")))
        unapproved = {k: {**v, "aprovado": False} for k, v in MERCHANTS.items()}
        by_id, rep = awin_offers(rows, EANS, NOW, items=ITEMS, merchants=unapproved, today=TODAY)
        self.assertEqual(rep["ofertas"], 0)
        self.assertGreater(rep["comerciante_nao_aprovado"], 0)

    def test_switch_off_writes_nothing_even_with_offers(self):
        from pipeline.ofertas.feeds import publish_or_dry_run
        with tempfile.TemporaryDirectory() as d:
            rep = {"ofertas": 3}
            publish_or_dry_run("awin", {"P": [{"x": 1}]}, rep, Path(d), NOW, enabled=False)
            self.assertEqual(list(Path(d).iterdir()), [])
            self.assertIs(rep["publicado"], False)
            publish_or_dry_run("awin", {"P": [{"x": 1}]}, rep, Path(d), NOW, enabled=True)
            self.assertTrue((Path(d) / "awin" / "meta.json").exists())

