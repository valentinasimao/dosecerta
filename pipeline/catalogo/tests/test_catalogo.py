"""Catalogue pipeline tests. Run: python3 -m unittest discover -s pipeline -t .

Fixtures are real rows copied from the official files (CMED list of 09/10/2026 and ANVISA's
registrations file), plus a preamble, an exact duplicate row and an unregistered line added on purpose.
"""

import json
import tempfile
import unittest
from pathlib import Path

from pipeline.catalogo import apresentacao
from pipeline.catalogo.build import MIN_ROWS, build_records, pmc_range, shard, write
from pipeline.catalogo.fontes import FonteInvalida, blank, money, read_anvisa, read_cmed, valid_gtin, yes

FIX = Path(__file__).parent / "fixtures"
CMED = (FIX / "cmed_amostra.csv").read_bytes()
ANVISA = (FIX / "anvisa_amostra.csv").read_bytes()


class TestValues(unittest.TestCase):
    def test_blank_values(self):
        for v in ("", "    -     ", "- (*) ", "-"):
            self.assertIsNone(blank(v))
        self.assertEqual(blank("  Tarja  Preta "), "Tarja Preta")

    def test_money(self):
        self.assertEqual(money("1.234,56"), (1234.56, False))
        self.assertEqual(money("13441,96*"), (13441.96, True))
        self.assertEqual(money(""), (None, False))
        self.assertEqual(money("0,00"), (None, False))

    def test_yes(self):
        self.assertTrue(yes("Sim"))
        self.assertFalse(yes("Não"))
        self.assertIsNone(yes("    -     "))

    def test_gtin_check_digit(self):
        self.assertTrue(valid_gtin("7896676435610"))
        self.assertFalse(valid_gtin("7896676435611"))
        self.assertFalse(valid_gtin("123"))


class TestApresentacao(unittest.TestCase):
    def check(self, text, **expected):
        got = apresentacao.parse(text).to_dict()
        for k, v in expected.items():
            self.assertEqual(got.get(k), v, f"{k} for {text!r}: {got}")

    def test_prefilled_syringes(self):
        self.check("40 MG SOL INJ CT 6 SER PREENC VD TRANS GRAD X 0,4 ML + SIST SEGURANÇA",
                   unidade="seringa", quantidade=6.0, dosagem="40 MG", concentracao="40 MG/0,4 ML", via="injetável")

    def test_messy_syringe_text(self):
        self.check("40 MG SOL INJ CT 2 SER PRÉ - ENCHIDAS VD INC X 0,4 ML + SIST SEGURANÇA", unidade="seringa", quantidade=2.0)
        self.check("100 MG/ML SOL. INJ. CX 1 SER VD TRANS X 0,2 ML", unidade="seringa", quantidade=1.0, concentracao="100 MG/ML")
        self.check("20 MG SOL INJ CT 10 SER VD INC PREENCHIDA X 0,2 ML&nbsp;01", quantidade=10.0)

    def test_blisters_multiply(self):
        self.check("50 MG COM REV CT 2 BL AL PLAS INC X 10", unidade="comprimido", quantidade=20.0, forma="comprimido revestido")
        self.check("16MG COM CT BL AL AL X 30", dosagem="16 MG", quantidade=30.0)

    def test_liquids_in_ml(self):
        self.check("5 MG/ML XPE CT FR VD AMB X 120 ML + COP", unidade="ml", quantidade=120.0, forma="xarope")

    def test_explicit_route_wins(self):
        self.check("100 MG/ML SOL INJ SC/IV 5 FA VD TRANSP X 3 ML", via="subcutânea ou intravenosa", unidade="frasco", quantidade=5.0)

    def test_unknown_stays_empty(self):
        p = apresentacao.parse("800 MG + 20 MG CT BL AL PLAS TRANS X 6 COM AMARELO + 6 COM BRANCO")
        self.assertFalse(p.confiavel and p.quantidade == 6.0 and p.unidade is None)
        self.assertEqual(apresentacao.parse("").to_dict(), {"confiavel": False})


class TestReadCmed(unittest.TestCase):
    def test_finds_header_after_preamble(self):
        f = read_cmed(CMED)
        self.assertEqual(f.header_line, 2)
        self.assertIn("ggrem", f.columns)
        self.assertIn(("PMC", "18"), [(k, rate) for k, rate, _ in f.price_columns])
        self.assertIn(("PF", "23 ALC"), [(k, rate) for k, rate, _ in f.price_columns])

    def test_latin1_copy_reads_the_same(self):
        latin = CMED.decode("utf-8-sig").encode("cp1252", errors="replace")
        self.assertEqual(len(read_cmed(latin).rows), len(read_cmed(CMED).rows))

    def test_missing_column_is_an_error(self):
        broken = CMED.decode("utf-8-sig").replace("CÓDIGO GGREM", "CODIGO X").encode()
        with self.assertRaises(FonteInvalida):
            read_cmed(broken)

    def test_not_a_cmed_file(self):
        with self.assertRaises(FonteInvalida):
            read_cmed(b"a;b;c\n1;2;3\n")


class TestReadAnvisa(unittest.TestCase):
    def test_dedupes_and_prefers_active(self):
        regs, stats = read_anvisa(ANVISA)
        self.assertGreater(stats["repetidas"], 0)
        self.assertEqual(stats["sem_registro"], 1)
        self.assertEqual(regs["102980508"]["nome"], "HEPARINOX")
        self.assertEqual(regs["102980508"]["situacao"], "Ativo")


class TestBuild(unittest.TestCase):
    def setUp(self):
        self.records, self.report = build_records(CMED, ANVISA)
        self.by_id = {r["id"]: r for r in self.records}

    def test_exact_duplicate_dropped(self):
        self.assertEqual(self.report["duplicadas_exatas"], 1)
        self.assertEqual(len(self.records), self.report["linhas_cmed"] - 1)

    def test_heparinox_record(self):
        hep = next(r for r in self.records if r["produto"] == "HEPARINOX" and "CT 6 SER" in r["apresentacao"]["raw"])
        self.assertEqual(hep["eans"], ["7896676435610"])
        self.assertEqual(hep["apresentacao"]["quantidade"], 6.0)
        self.assertEqual(hep["substancias"], ["ENOXAPARINA SÓDICA"])
        self.assertEqual(hep["pmc"]["18"], 527.08)
        self.assertEqual(hep["anvisa"]["situacao"], "Ativo")
        self.assertEqual(hep["prescricao"], "Venda sob prescrição médica")
        lo, hi = pmc_range(hep)
        self.assertLess(lo, hi)

    def test_shared_barcode_keeps_both_presentations(self):
        shared = [r for r in self.records if "7898920500624" in r["eans"]]
        self.assertEqual(len(shared), 2)
        self.assertNotEqual(shared[0]["id"], shared[1]["id"])
        self.assertGreaterEqual(self.report["eans_compartilhados"], 1)

    def test_hospital_only_has_no_pmc(self):
        hosp = [r for r in self.records if r["restricao_hospitalar"]]
        self.assertTrue(hosp)
        self.assertTrue(all(pmc_range(r) == (None, None) for r in hosp if not r["pmc"]))

    def test_invalid_barcodes_reported_not_dropped(self):
        self.assertTrue(self.report["eans_invalidos"])
        bad = self.report["eans_invalidos"][0]
        self.assertIn(bad["ean"], self.by_id[bad["ggrem"]]["eans"])

    def test_asterisk_prices_flagged(self):
        self.assertGreaterEqual(self.report["precos_com_asterisco"], 1)
        self.assertTrue(any(r.get("preco_com_asterisco") for r in self.records))

    def test_without_anvisa_file(self):
        records, report = build_records(CMED)
        self.assertNotIn("anvisa", records[0])
        self.assertNotIn("com_dados_anvisa", report)


class TestWrite(unittest.TestCase):
    def test_refuses_tiny_catalogue(self):
        records, report = build_records(CMED)
        with tempfile.TemporaryDirectory() as d, self.assertRaises(FonteInvalida):
            write(records, report, [], Path(d))

    def test_output_layout_and_lookup(self):
        records, report = build_records(CMED, ANVISA)
        many = []
        for i in range(MIN_ROWS // len(records) + 1):  # enough copies to pass the size check
            for r in records:
                c = json.loads(json.dumps(r))
                c["id"] = f"{r['id']}{i:03d}"
                c["eans"] = [] if i else r["eans"]
                many.append(c)
        with tempfile.TemporaryDirectory() as d:
            out = Path(d)
            (out / "velha").mkdir()
            meta = write(many, report, [{"nome": "CMED", "publicado": "2026-10-09"}], out)
            self.assertFalse((out / "velha").exists(), "old versions are removed")
            self.assertTrue(meta["versao"].startswith("20261009-"))
            busca = json.loads((out / meta["arquivos"]["busca"]).read_text())
            self.assertEqual(len(busca["rows"]), len(many))
            ean = "7896676435610"
            idx = json.loads((out / meta["arquivos"]["ean"].format(shard=shard(ean))).read_text())
            pid = idx[ean][0]
            rec = json.loads((out / meta["arquivos"]["detalhe"].format(shard=shard(pid))).read_text())[pid]
            self.assertEqual(rec["produto"], "HEPARINOX")
            rates = meta["aliquotas"]
            self.assertEqual(rec["pmc"][rates.index("18")], 527.08)

    def test_shard_is_stable(self):
        # Must match src/lib/catalog/shard.test.ts
        self.assertEqual(shard("7896676435610"), shard("7896676435610"))
        self.assertEqual(shard(""), "23")
        self.assertEqual(shard("7896676435610"), "25")
        self.assertEqual(shard("520500901178410"), "87")


if __name__ == "__main__":
    unittest.main()
