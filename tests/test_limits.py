"""Capacity, one-off stops and the reader of Excel workbooks."""
import dataclasses
import io
import os
import tempfile
import unittest
import zipfile

from plantsim import limits, lotlog
from plantsim.model import Plant, Stage, simulate
from plantsim.xlsx import read_sheets


def line(**k):
    return Plant(stages=[Stage("Cut", "process", hours=1.0, cv=0), Stage("Press", "process", hours=2.0, cv=0, **k), Stage("Pack", "process", hours=.5, cv=0)], products=["A"], release_every=2.5, horizon=168 * 6, warmup=168, seed=1)


def workbook(rows, title=True):
    """A small .xlsx: shared strings, an inline string, date and time styles (one of them custom), and a first sheet without data."""
    shared, xml = [], []

    def cell(ref, v):
        if isinstance(v, tuple):                                   # (serial, style)
            return f'<c r="{ref}" s="{v[1]}"><v>{v[0]!r}</v></c>'
        if isinstance(v, (int, float)):
            return f'<c r="{ref}"><v>{v}</v></c>'
        if v.startswith("="):
            return f'<c r="{ref}" t="inlineStr"><is><t>{v[1:]}</t></is></c>'
        if v not in shared:
            shared.append(v)
        return f'<c r="{ref}" t="s"><v>{shared.index(v)}</v></c>'
    for i, r in enumerate(([["Export"], []] if title else []) + rows, 1):
        xml.append(f'<row r="{i}">' + "".join(cell("ABCDEFGHIJ"[j] + str(i), v) for j, v in enumerate(r) if v != "") + "</row>")
    esc = lambda t: t.replace("&", "&amp;").replace("<", "&lt;")
    b = io.BytesIO()
    with zipfile.ZipFile(b, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("xl/workbook.xml", '<workbook xmlns:r="r"><sheets><sheet name="Cover" sheetId="1" r:id="rId1"/><sheet name="Data" sheetId="2" r:id="rId2"/></sheets></workbook>')
        z.writestr("xl/_rels/workbook.xml.rels", '<Relationships><Relationship Id="rId2" Target="worksheets/sheet2.xml"/><Relationship Id="rId1" Target="/xl/worksheets/sheet1.xml"/></Relationships>')
        z.writestr("xl/styles.xml", '<styleSheet><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy\\ hh:mm;@"/></numFmts><cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="164"/><xf numFmtId="14"/><xf numFmtId="21"/></cellXfs></styleSheet>')
        z.writestr("xl/sharedStrings.xml", "<sst>" + "".join(f"<si><r><t>{esc(s[:2])}</t></r><r><t xml:space=\"preserve\">{esc(s[2:])}</t></r></si>" for s in shared) + "</sst>")
        z.writestr("xl/worksheets/sheet1.xml", "<worksheet><sheetData/></worksheet>")
        z.writestr("xl/worksheets/sheet2.xml", "<worksheet><sheetData>" + "".join(xml) + "</sheetData></worksheet>")
    return b.getvalue()


SERIAL = 46082                                                     # 1 March 2026
ONE = [["Lote", "Etapa", "Máquina", "Inicio real", "Fin real"]] + [[1000 + i, "Mezcla & <co>", "=M1", (SERIAL + i / 4, 1), (SERIAL + i / 4 + 1 / 32, 1)] for i in range(12)]
TWO = [["Orden", "Operación", "Puesto de trabajo", "Fecha inicio", "Hora inicio", "Fecha fin", "Hora fin"]] + [[f"L{i}", "Mezcla", "M1", (SERIAL + i, 2), (.25, 3), (SERIAL + i, 2), (.28125, 3)] for i in range(12)]


class StopTests(unittest.TestCase):
    def test_a_stop_holds_the_lot_inside_and_lets_nobody_start(self):
        for engine in ({}, {"dispatch": "same_product_first"}):        # both engines
            free = simulate(dataclasses.replace(line(), **engine))
            r = simulate(dataclasses.replace(line(stop=(302.0, 10.0)), **engine))
            inside = [(a, b) for a, b in zip(free.batches, r.batches) if a.trace[1][2] < 302 < a.trace[1][3]]
            self.assertEqual(len(inside), 1)
            self.assertAlmostEqual(inside[0][1].trace[1][3] - inside[0][0].trace[1][3], 10)
            self.assertFalse([b for b in r.batches if 302 < b.trace[1][2] < 312])
            self.assertAlmostEqual(r.stats[1].repair, 10)
            self.assertEqual([b.done for b in free.batches[:100]], [b.done for b in r.batches[:100]])

    def test_a_bad_stop_is_refused(self):
        for stop in ((-1, 5), (5, 0), (5,)):
            with self.assertRaises(ValueError):
                line(stop=stop)

    def test_worst_resource_delay_and_recovery(self):
        r = limits.stops(line(), 24, 2)
        self.assertEqual(r["rows"][0]["name"], "Press")
        self.assertAlmostEqual(r["rows"][0]["delay_h"], 24, delta=4)       # nothing is lost in this line but the hours of the stop
        self.assertAlmostEqual(r["rows"][0]["back_h"], 24 * 2 / .5, delta=30)   # it catches up half an hour with each lot of two hours
        self.assertIn("Press", limits.render_stops(r))

    def test_capacity_is_the_slowest_machine(self):
        r = limits.capacity(line(), 2)
        self.assertAlmostEqual(r["max"], 84, delta=1)
        self.assertAlmostEqual(r["now"], 67.2, delta=.5)
        self.assertEqual(r["busiest"], "Press")
        self.assertGreater(r["rows"][-1][2], 3 * r["rows"][0][2])
        self.assertIn("80% of what it can take", limits.render_capacity(r))


class WorkbookTests(unittest.TestCase):
    def read(self, raw, name="log.xlsx"):
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, name)
            with open(path, "wb") as f:
                f.write(raw)
            return lotlog.read_log(path)

    def test_dates_strings_and_a_title_above_the_header(self):
        r = self.read(workbook(ONE))
        self.assertEqual((len(r), r[1]["lot"], r[1]["stage"], r[1]["resource"]), (12, "1001", "Mezcla & <co>", "M1"))
        self.assertAlmostEqual(r[1]["start"] - r[0]["start"], 6)
        self.assertAlmostEqual(r[0]["end"] - r[0]["start"], .75)
        self.assertEqual(r[0]["start"] % 24, 0)
        self.assertEqual(read_sheets(workbook(ONE))[1][3][3], "2026-03-01")

    def test_date_and_time_in_two_columns(self):
        r = self.read(workbook(TWO, title=False))
        self.assertEqual((r[0]["start"] % 24, round(r[0]["end"] % 24, 6), r[2]["start"] - r[0]["start"]), (6, 6.75, 48))
        text = "Lote;Etapa;Fecha de inicio;Hora de inicio;Fecha de fin;Hora de fin\n" + "".join(f"L{i};A;{i + 1}.3.2026;8:05;{i + 1}.3.2026;9:35:00\n" for i in range(12))
        r = self.read(text.encode("cp1252"), "log.csv")
        self.assertAlmostEqual(r[0]["end"] - r[0]["start"], 1.5)

    def test_what_is_not_a_workbook_says_so(self):
        for raw, words in ((b"PK\x03\x04nothing", "damaged"), (b"\xd0\xcf\x11\xe0old", "old .xls")):
            with self.assertRaisesRegex(ValueError, words):
                self.read(raw)


if __name__ == "__main__":
    unittest.main()
