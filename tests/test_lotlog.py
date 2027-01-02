"""Plant from a lot log: the log of a plant that we know has to give that plant back, and a bad log a clear message."""
import contextlib
import dataclasses
import io
import json
import os
import tempfile
import unittest

from plantsim import lotlog
from plantsim.model import Plant, Stage, simulate

HEAD = "lote;producto;etapa;maquina;inicio;fin\n"


def known():
    return Plant(stages=[Stage("Receive", "process", hours=1.0, cv=.2), Stage("Quarantine", "wait", hours=9.0, cv=.1), Stage("Mix", "process", hours=3.0, servers=2, cv=.1, changeover=1.0),
                         Stage("Deviation", "hold", hours=20.0, cv=.2, p=.1), Stage("Test", "process", hours=0.8, cv=.1, window=(8, 17), workdays=5), Stage("Pack", "process", hours=2.0, cv=.1)],
                 products=["A", "B", "A"], release_every=4.0, horizon=24 * 7 * 14, warmup=24 * 14, seed=4)


class LotLogTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dir = tempfile.TemporaryDirectory()
        cls.addClassCleanup(cls.dir.cleanup)
        cls.path = os.path.join(cls.dir.name, "log.csv")
        cls.plant = known()
        lotlog.write_log(cls.plant, simulate(cls.plant), cls.path)
        cls.rows = lotlog.read_log(cls.path)
        cls.cfg = lotlog.fit(cls.rows)
        cls.by = {s["name"]: s for s in cls.cfg["stages"]}

    def text(self, body, name="x.csv"):
        p = os.path.join(self.dir.name, name)
        with open(p, "w", encoding="utf-8") as f:
            f.write(body)
        return p

    def test_gives_back_the_known_plant(self):
        self.assertEqual([s["name"] for s in self.cfg["stages"]], ["Receive", "Wait before Mix", "Mix", "Deviation", "Test", "Pack"])
        for name, hours in (("Receive", 1), ("Wait before Mix", 9), ("Mix", 3), ("Test", .8), ("Pack", 2)):
            self.assertAlmostEqual(self.by[name]["hours"], hours, delta=.07 * hours, msg=name)
        self.assertEqual(self.by["Mix"]["servers"], 2)
        self.assertAlmostEqual(self.by["Mix"]["changeover"], 1.0, delta=.1)
        self.assertNotIn("changeover", self.by["Test"])                    # a closed night is not a changeover
        self.assertEqual((self.by["Test"]["window"], self.by["Test"]["workdays"]), ([8.0, 17.0], 5))
        self.assertEqual(self.by["Deviation"]["kind"], "hold")
        self.assertAlmostEqual(self.by["Deviation"]["p"], .1, delta=.05)
        self.assertAlmostEqual(self.cfg["release_every"], 4.0, delta=.05)
        self.assertEqual(sorted(self.cfg["products"]), ["A", "A", "B"])

    def test_the_estimated_plant_behaves_like_the_log(self):
        c = lotlog.compare(self.rows, self.cfg, 5)
        self.assertAlmostEqual(c["lead"][0] / c["real"]["lead"], 1, delta=.12)
        self.assertAlmostEqual(c["thr"][0] / c["real"]["thr"], 1, delta=.05)

    def test_tuning_resembles_lots_that_it_has_not_seen(self):
        from plantsim import logtune
        from plantsim.cli import load

        def gap(rows, cfg):
            k = logtune.check(rows, cfg)
            return abs(sum(k["sim"]) / len(k["sim"]) / k["lead"] - 1)

        def log(name, **more):
            p = dataclasses.replace(load(f"examples/{name}.json"), **more)
            path = os.path.join(self.dir.name, name + ".csv")
            lotlog.write_log(p, simulate(p), path)
            return lotlog.read_log(path)
        rows = log("automotive", dispatch="same_product_first", seed=21)
        raw = lotlog.fit(rows)
        cfg = logtune.tune(rows, raw)
        self.assertEqual(cfg["dispatch"], "same_product_first")
        self.assertLess(gap(rows, cfg), min(.2, gap(rows, raw) / 2))
        rows = log("assembly", seed=33)
        cfg = logtune.tune(rows, lotlog.fit(rows))
        self.assertGreater(sum(s.get("crew") == logtune.SHARED for s in cfg["stages"]), 2)   # assemblers are shared
        self.assertLess(gap(rows, cfg), .3)

    def test_command_writes_a_config_that_plantsim_accepts(self):
        from plantsim import cli
        out, page, view = (os.path.join(self.dir.name, n) for n in ("p.json", "check.html", "v.html"))
        err = io.StringIO()
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(err):
            self.assertEqual(lotlog.main([self.path, "--out", out, "--check", page]), 0)
            cli.main([out, "--levers-view", view, "--seeds", "2"])
        self.assertEqual(err.getvalue(), "")
        self.assertTrue(json.load(open(out, encoding="utf-8"))["stages"] and os.path.getsize(page) and os.path.getsize(view))

    def test_reads_spanish_columns_dates_and_plain_hours(self):
        rows = "".join(f"L{i};A;Mezcla;M1;01/03/2026 {i:02}:00;01/03/2026 {i:02}:45\n" for i in range(12))
        r = lotlog.read_log(self.text(HEAD + rows))
        self.assertEqual((r[1]["stage"], r[1]["resource"], r[1]["start"] - r[0]["start"], r[1]["end"] - r[1]["start"]), ("Mezcla", "M1", 1.0, .75))
        r = lotlog.read_log(self.text("lot,stage,start,end\n" + "".join(f"L{i},Mix,{i},{i + .5}\n" for i in range(12))))
        self.assertEqual((r[2]["start"], r[2]["product"]), (2.0, "A"))

    def test_the_factories_give_back_their_changeovers_and_machines(self):
        from plantsim.cli import load
        for name in ("automotive", "home_care", "pharma_flow"):
            p = load(f"examples/{name}.json")
            path = os.path.join(self.dir.name, name + ".csv")
            lotlog.write_log(p, simulate(p), path)
            true = {s.name: s for s in p.stages if s.kind == "process" and not s.rack}
            got = [s for s in lotlog.fit(lotlog.read_log(path))["stages"] if s["name"] in true]
            self.assertEqual(len(got), len(true), name)
            for s in got:
                self.assertEqual(s["servers"], true[s["name"]].servers, s["name"])
                self.assertAlmostEqual(s.get("changeover", 0), true[s["name"]].changeover, delta=.1 * max(1, true[s["name"]].changeover), msg=s["name"])

    def test_repeated_rows_count_once_and_a_log_without_resources_says_so(self):
        with open(self.path, encoding="utf-8") as f:
            lines = f.read().splitlines()
        self.assertEqual(len(lotlog.read_log(self.text("\n".join(lines + lines[1:40])))), len(self.rows))
        bare = "\n".join(",".join(x for i, x in enumerate(r.split(",")) if i != 3) for r in lines)
        c = lotlog.fit(lotlog.read_log(self.text(bare)))
        self.assertTrue(any("names no resources" in x for x in c["_estimates"]))

    def test_bad_logs_say_what_is_wrong(self):
        for body, words in ((HEAD.replace("fin", "x"), "missing column 'end'"), (HEAD + "L1;A;Mix;M1;ayer;2\n", "row 2: 'ayer' is not a time"), (HEAD + "L1;A;Mix;M1;5;2\n", "row 2: it ends before it starts"),
                            (HEAD + "L1;A;Mix\n", "row 2: too few columns"), (HEAD + "L1;A;Mix;M1;1;2\n", "at least 10 lots"), ("", "missing column 'lot'")):
            err = io.StringIO()
            with contextlib.redirect_stderr(err):
                self.assertEqual(lotlog.main([self.text(body)]), 2)
            self.assertIn(words, err.getvalue())


if __name__ == "__main__":
    unittest.main()
