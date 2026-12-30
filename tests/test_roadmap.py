"""Road map, money and the Spanish report."""
import contextlib
import io
import json
import os
import re
import tempfile
import unittest

from plantsim import cli, levers, report
from plantsim.model import Plant, Stage

PLANT = Plant(stages=[Stage("Cut", "process", hours=1.0, cv=.2), Stage("Rest", "wait", hours=20.0, cv=.1), Stage("Press", "process", hours=3.0, cv=.2, changeover=.8)],
              products=["A", "B"], release_every=4.0, horizon=24 * 7 * 6, warmup=24 * 7, seed=2)


class RoadmapTests(unittest.TestCase):
    def test_each_step_keeps_the_ones_before_and_shortens_the_lead_time(self):
        r = levers.roadmap(PLANT, 5, 5)
        leads = [s["lead"] for s in r["steps"]]
        self.assertGreater(len(leads), 2)
        self.assertEqual(leads, sorted(leads, reverse=True))
        halves = [(s["kind"], s["at"]) for s in r["steps"] if s["kind"] in ("setup", "repair", "wait")]
        self.assertEqual(len(halves), len(set(halves)))                    # a half is applied once
        self.assertEqual(r["steps"][0]["label"], "As it is")

    def test_no_buy_and_number_of_steps(self):
        r = levers.roadmap(PLANT, 4, 1, {"add"})
        self.assertEqual(len(r["steps"]), 2)
        self.assertNotEqual(r["steps"][1]["kind"], "add")
        self.assertFalse(r["stopped"])

    def test_money_is_little_s_law_and_ignores_what_is_not_clear(self):
        before = [{levers.LEAD: 7.0, levers.THR: 10.0}] * 2                # 10 lots inside
        row = {"lead": {"diff": -3.5, "clear": True}, "thr": {"diff": 1.0, "clear": False}}
        e = {"margin_per_lot": 100, "holding_per_lot_day": 2}
        self.assertAlmostEqual(levers.euros(before, row, e), 5 * 365 * 2)
        row["thr"]["clear"] = True
        self.assertAlmostEqual(levers.euros(before, row, e), 52 * 100 + (10 - 3.5 * 11 / 7) * 365 * 2)
        self.assertEqual([levers.two_figures(x) for x in (123990, -4567, 0, .0123)], [120000, -4600, 0, .012])

    def test_economics_is_checked(self):
        self.assertEqual(levers.check_economics(None), {})
        for bad in ({"margin": 3}, {"margin_per_lot": -1}, {"margin_per_lot": "9"}, {"costs": {"rule|": -4}}, [1]):
            with self.assertRaises(ValueError):
                levers.check_economics(bad)

    def test_report_parts_add_up_to_the_lead_time(self):
        from plantsim.model import simulate
        s = report.split(PLANT, [simulate(PLANT)])
        self.assertGreater(s["lots"], 100)
        self.assertAlmostEqual(sum(s["parts"].values()), s["total"], places=6)
        self.assertAlmostEqual(s["parts"]["trabajo"], 4.0, delta=.2)
        self.assertAlmostEqual(s["parts"]["espera"], 20.0, delta=.5)

    def test_report_is_in_spanish_with_escaped_names_and_money_only_if_given(self):
        with open("examples/automotive.json", encoding="utf-8") as f:
            d = json.load(f)
        with tempfile.TemporaryDirectory() as tmp:
            def make(name, *more):
                src, out = os.path.join(tmp, name + ".json"), os.path.join(tmp, name + ".html")
                with open(src, "w", encoding="utf-8") as f:
                    json.dump(d, f)
                with contextlib.redirect_stdout(io.StringIO()):
                    code = cli.main([src, "--report", out, "--seeds", "2", "--roadmap-steps", "1", "--no-buy", *more])
                if code:
                    return code
                with open(out, encoding="utf-8") as f:
                    return f.read()
            h = make("a", "--roadmap-view", os.path.join(tmp, "road.html"))
            self.assertIn("lang=es", h)
            for words in ("Hoja de ruta", "Estampación", "Dónde se va el plazo", "datos inventados", "no se habla de dinero"):
                self.assertIn(words, h)
            self.assertNotIn("Stamping", re.sub(r"<style>.*?</style>", "", h, flags=re.S))
            self.assertNotIn("€", h)
            d["economics"] = {"margin_per_lot": 900, "holding_per_lot_day": 5}
            d["about"]["es"]["names"]["Stamping"] = "<b>x</b>"
            h = make("b")
            self.assertIn("€", h)
            self.assertNotIn("<b>x</b>", h)
            d["economics"] = {"margin_per_lot": -1}
            err = io.StringIO()
            with contextlib.redirect_stderr(err):
                self.assertEqual(make("c"), 2)
            self.assertIn("amounts must be numbers >= 0", err.getvalue())


if __name__ == "__main__":
    unittest.main()
