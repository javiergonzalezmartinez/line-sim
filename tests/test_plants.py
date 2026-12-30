"""The example plants: each one runs, teaches what its text says, and stays fictitious. And the ranking of improvements (levers.py)."""
import dataclasses, json, re, unittest

from plantsim.cli import load
from plantsim.levers import levers, nominal_loads, render_html, run
from plantsim.model import Plant, Stage, simulate

NEW = ("automotive", "food", "home_care", "assembly")


def lead(p, n=8):
    return sum(simulate(dataclasses.replace(p, seed=p.seed + i)).mean_lead_time_days for i in range(n)) / n


def with_stage(p, name, **k):
    hit = [s for s in p.stages if s.name == name]
    assert len(hit) == 1, name
    return dataclasses.replace(p, stages=[dataclasses.replace(s, **k) if s is hit[0] else s for s in p.stages])


class Lessons(unittest.TestCase):
    """Each plant has a sentence about what limits it (about.lesson). These are the numbers behind it."""

    def test_automotive_grouping_parts_does_as_much_as_a_second_press(self):
        p = load("examples/automotive.json"); base = lead(p)
        self.assertEqual(simulate(p).bottleneck, "Stamping")
        rule, press, smed = lead(dataclasses.replace(p, dispatch="same_product_first")), lead(with_stage(p, "Stamping", servers=2)), lead(with_stage(p, "Stamping", changeover=.375))
        for x in (rule, press, smed):
            self.assertLess(x, base - .5)
        self.assertLess(rule - press, .3)

    def test_food_one_more_tank_helps_more_than_one_more_filler(self):
        p = load("examples/food.json"); base = lead(p)
        tank, filler = lead(with_stage(p, "Fermentation tanks", servers=4, capacity=4)), lead(with_stage(p, "Cup filling", servers=3))
        self.assertLess(tank, base - .2); self.assertLess(tank, filler - .1)

    def test_home_care_faster_changes_help_and_another_mixer_hardly_does(self):
        p = load("examples/home_care.json"); base = lead(p)
        change, mixer = lead(with_stage(p, "Bottling lines", changeover=.8)), lead(with_stage(p, "Mixers", servers=3))
        self.assertLess(change, base - .4); self.assertLess(change, mixer - .3)
        self.assertGreater(next(s.blocked for s in simulate(p).stats if s.name == "Tank farm"), 50)      # the tanks do wait for the lines

    def test_assembly_a_person_helps_and_another_bench_hardly_does(self):
        p = load("examples/assembly.json"); base = lead(p, 12)
        self.assertEqual(simulate(p).bottleneck, "Assemblers")
        team = p.crews["Assemblers"]
        person = lead(dataclasses.replace(p, crews={**p.crews, "Assemblers": {**team, "shifts": [[a, b, n + 1] for a, b, n in team["shifts"]]}}), 12)
        bench, change = lead(with_stage(p, "Bicycle assembly", servers=6), 12), lead(with_stage(p, "Bicycle assembly", changeover=.4), 12)
        self.assertLess(person, base - .7); self.assertLess(change, base - .3); self.assertGreater(bench, base - .4)

    def test_pharma_opening_the_labs_cuts_a_third_of_the_lead_time(self):
        p = load("examples/pharma_flow.json")
        day = dataclasses.replace(p, stages=[dataclasses.replace(s, window=None, workdays=7) for s in p.stages])
        self.assertAlmostEqual(lead(day) / lead(p), 2 / 3, delta=.05)


class Honest(unittest.TestCase):
    def test_new_plants_are_labelled_complete_and_use_only_the_allowed_movement_types(self):
        for name in NEW:
            with open(f"examples/{name}.json", encoding="utf-8") as f:
                text = f.read()
            d = json.loads(text); es = d["about"]["es"]
            self.assertTrue(d["note"].startswith("FICTITIOUS")); self.assertIn("not any real site" if name != "home_care" else "Not any real company", d["note"])
            self.assertLessEqual(set(re.findall(r"MvT (\d+)", text)), {"101", "261", "321"})
            for what in [s["name"] for s in d["stages"]] + [r["name"] for r in d["layout"]] + d["products"] + [s["pool"] for s in d["stages"] if "pool" in s] + list(d.get("crews", {})):
                self.assertIn(what, es["names"], name)                  # every visible name has its translation
            for s in d["stages"]:
                self.assertTrue(s.get("events"), s["name"])

    def test_every_lot_leaves_and_the_plants_are_loaded_but_not_absurd(self):
        for name in NEW:
            p = load(f"examples/{name}.json"); r = simulate(p)
            self.assertTrue(all(b.done is not None for b in r.batches))
            self.assertTrue(.85 < max(v["total"] for v in nominal_loads(p).values()) < 1.2, name)


class Levers(unittest.TestCase):
    def line(self, **k):
        return Plant([Stage("A", "process", hours=1, cv=0), Stage("B", "process", hours=6, cv=.2, changeover=3, breakdown_p=.1, repair=4), Stage("rest", "wait", hours=10, cv=0)],
                     ["X", "Y"], 8, 24 * 7 * 6, 24 * 7, 3, **k)

    def test_loads_are_plain_arithmetic(self):
        v = nominal_loads(self.line())["B"]
        self.assertAlmostEqual(v["process"], 6 / 8); self.assertAlmostEqual(v["setup"], 3 / 8); self.assertAlmostEqual(v["repair"], .1 * 4 / 8); self.assertAlmostEqual(v["total"], 9.4 / 8)

    def test_candidates_come_from_the_plant_and_change_one_thing(self):
        p = self.line(); ls = levers(p)
        self.assertEqual([(x["kind"], x["at"]) for x in ls], [("add", "B"), ("setup", "B"), ("repair", "B"), ("rule", ""), ("wait", "rest")])
        for x in ls:
            a, b = dataclasses.asdict(p), dataclasses.asdict(x["plant"])
            changed = sum(1 for s, t in zip(a.pop("stages"), b.pop("stages")) for k in s if s[k] != t[k]) + sum(1 for k in a if a[k] != b[k])
            self.assertEqual(changed, 1, x["label"])
        self.assertEqual(p.stages[1].servers, 1)

    def test_the_overloaded_machine_wins_and_a_planned_wait_saves_its_half(self):
        r = run(self.line(), 6); by = {(x["kind"], x["at"]): x for x in r["rows"]}
        self.assertEqual(r["rows"][0]["at"] or r["rows"][0]["kind"], "B")
        self.assertTrue(by["add", "B"]["thr"]["clear"] and by["add", "B"]["thr"]["diff"] > 0)
        self.assertAlmostEqual(by["wait", "rest"]["lead"]["diff"], -5 / 24, delta=.05)
        self.assertIn("One change", render_html(r))


class Vehicles(unittest.TestCase):
    def test_pipes_and_belts_keep_their_time_and_vehicles_take_it_from_the_layout(self):
        lay = [{"id": i, "name": i, "x": x, "y": 0, "w": 10, "h": 10} for i, x in (("x", 0), ("y", 1000))]
        mk = lambda v: Plant([Stage("a", "process", hours=1, loc="x"), Stage("m", "move", hours=.2, vehicle=v), Stage("b", "process", hours=1, loc="y")], ["A"], 5, layout=lay, m_per_px=1).stages[1].hours
        self.assertEqual((mk("pipe"), mk("conveyor")), (.2, .2)); self.assertAlmostEqual(mk("agv"), (1000 / 100 + 6) / 60); self.assertEqual(mk("agv"), mk(None))
        with self.assertRaises(ValueError):
            mk("camel")


if __name__ == "__main__":
    unittest.main()
