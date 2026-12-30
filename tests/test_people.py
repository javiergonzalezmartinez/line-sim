"""People: groups with shifts that machines need. The work waits off shift, and a plant can be limited by its people and not by its benches."""
import dataclasses
import unittest

from plantsim.levers import combine, levers, nominal_loads, roadmap
from plantsim.model import Plant, Stage, crew_hours, crew_size, releases, simulate

DAY = {"shifts": [[6, 22, 1]]}


def plant(stages, every=24, **k):
    return Plant(stages, k.pop("products", ["A"]), every, 24 * 7 * 6, 24 * 7, 1, **k)


class People(unittest.TestCase):
    def test_one_person_for_two_machines_makes_what_one_machine_makes(self):
        one = plant([Stage("S", "process", hours=2, cv=0, servers=2, crew="P")], 1, crews={"P": {"shifts": [[0, 24, 1]]}})
        self.assertAlmostEqual(simulate(one).throughput_per_week, 84, delta=1)
        half = dataclasses.replace(one, stages=[dataclasses.replace(one.stages[0], crew_n=.5)])
        self.assertAlmostEqual(simulate(half).throughput_per_week, 168, delta=1)

    def test_the_work_waits_for_the_next_shift_and_goes_on(self):
        p = plant([Stage("before", "process", hours=20, cv=0), Stage("S", "process", hours=6, cv=0, crew="P")], crews={"P": DAY})
        b = simulate(p).batches[3]
        k, arrive, start, end, _ = b.trace[1]
        self.assertEqual((arrive % 24, start % 24, end - start), (20, 20, 14))      # 2 h until 22:00, and 4 more from 6:00
        self.assertAlmostEqual(b.away[1], 8)

    def test_people_never_work_more_hours_than_they_are_there(self):
        p = plant([Stage("S", "process", hours=5, cv=.3, servers=4, changeover=1, breakdown_p=.1, repair=2, crew="P", crew_n=2)], 4, products=["A", "B"], crews={"P": {"shifts": [[6, 14, 4], [14, 22, 4]], "workdays": 5}})
        r = simulate(p); c = r.crews["P"]
        self.assertLessEqual(c["used"], c["there"] + 1e-6); self.assertGreater(c["used"], .95 * c["there"])
        self.assertEqual(r.bottleneck, "P"); self.assertAlmostEqual(c["there"], crew_hours(p.crews["P"], p.warmup, p.horizon))

    def test_a_stop_of_the_machine_adds_its_hours_once(self):
        run = lambda stop: simulate(plant([Stage("S", "process", hours=10, cv=0, crew="P", stop=stop)], crews={"P": {"shifts": [[0, 24, 1]]}})).batches[10]
        self.assertAlmostEqual(run((243.0, 7)).done - run(None).done, 7)

    def test_a_shift_over_midnight_belongs_to_the_day_it_starts(self):
        c = {"shifts": [[22, 6, 3]], "workdays": 5}
        self.assertEqual([crew_size(c, t) for t in (5, 23, 24 * 5 + 5, 24 * 5 + 23)], [0, 3, 3, 0])      # Monday 5:00, Monday 23:00, Saturday 5:00, Saturday 23:00
        self.assertAlmostEqual(crew_hours(c, 0, 168), 3 * 8 * 5)

    def test_wrong_groups_are_refused_in_words(self):
        s = lambda **k: [Stage("S", "process", hours=1, **k)]
        for stages, crews, words in ((s(crew="X"), {"P": DAY}, "not in crews"), (s(crew="P", crew_n=2), {"P": DAY}, "more than there are"), (s(crew="P"), {"P": {"shifts": []}}, "needs shifts"), (s(), {"S": DAY}, "already has that name"),
                                     ([Stage("S", "wait", hours=1, crew="P")], {"P": DAY}, "only applies to")):
            with self.assertRaisesRegex(ValueError, words):
                plant(stages, crews=crews)

    def test_changeovers_count_by_what_they_take_from_the_people(self):
        p = plant([Stage("S", "process", hours=6, cv=0, servers=8, changeover=1, crew="P", crew_n=2)], 4, products=["A", "B"], crews={"P": {"shifts": [[0, 24, 4]]}})
        load = nominal_loads(p)
        self.assertLess(load["S"]["setup"], .05); self.assertGreater(load["P"]["setup"], .1)
        self.assertIn(("setup", "S"), [(x["kind"], x["at"]) for x in levers(p)]); self.assertIn(("add", "P"), [(x["kind"], x["at"]) for x in levers(p)])


class Entry(unittest.TestCase):
    def test_lots_enter_only_in_the_open_hours(self):
        p = plant([Stage("S", "process", hours=.1)], 1.5, release={"window": [8, 18], "workdays": 5, "breaks": [[12, 13]]})
        ts = [t for t, *_ in releases(p)]
        self.assertTrue(all(8 <= t % 24 < 18 and not 12 <= t % 24 < 13 and t // 24 % 7 < 5 for t in ts))
        self.assertAlmostEqual(len(ts), 6 * 5 * 9 / 1.5, delta=1)

    def test_a_list_of_arrivals_replaces_the_rhythm(self):
        p = plant([Stage("S", "process", hours=1, cv=0)], arrivals=[[30, "B"], [5, "A", 9]], products=["A", "B"])
        self.assertEqual([(b.released, b.product, b.due) for b in simulate(p).batches], [(5, "A", 9), (30, "B", None)])


class Combination(unittest.TestCase):
    def twins(self, **k):
        """Two equal machines in a row, each short of capacity: helping only one moves the queue to the other."""
        return Plant([Stage("A", "process", hours=6, cv=0), Stage("B", "process", hours=6, cv=0)], ["X"], 5.5, 24 * 7 * 12, 24 * 7 * 2, 1, **k)

    def test_it_finds_the_pair_that_the_road_map_misses(self):
        self.assertEqual(len(roadmap(self.twins(), 3)["steps"]), 1)                 # one at a time, nothing helps
        r = combine(self.twins(), 3, 4)
        pair = r["best"][-1]
        self.assertEqual({(x["kind"], x["at"]) for x in pair["items"]}, {("add", "A"), ("add", "B")})
        self.assertTrue(pair["together"]); self.assertLess(pair["lead"], .6)

    def test_the_budget_keeps_only_what_has_a_cost_and_fits(self):
        e = {"margin_per_lot": 100, "costs": {"add|A": 700, "add|B": 400}}
        self.assertTrue(all(x["cost"] <= 1000 for x in combine(self.twins(), 3, 3, (), e, 1000)["best"]))
        self.assertEqual(combine(self.twins(), 3, 3, (), e, 1100)["best"][-1]["cost"], 1100)
        with self.assertRaisesRegex(ValueError, "costs"):
            combine(self.twins(), 2, 3, budget=5)


if __name__ == "__main__":
    unittest.main()
