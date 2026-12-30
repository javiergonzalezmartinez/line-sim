"""Rules every feature relies on: configs that can be reused, one trace format, one definition of the busiest resource, checked inputs."""
import dataclasses, unittest

from plantsim.cli import load
from plantsim.model import Plant, Stage, simulate

EX = "examples/"


def plant(stages, **k):
    return Plant(stages, k.pop("products", ["A"]), k.pop("rel", 10), k.pop("horizon", 24 * 7 * 8), k.pop("warmup", 24 * 7), **k)


class ReuseTests(unittest.TestCase):
    def test_a_plant_with_a_wait_capacity_can_be_copied_for_another_seed(self):
        p = load(EX + "pharma_capacity.json")
        q = dataclasses.replace(dataclasses.replace(p, seed=8), seed=p.seed)
        self.assertEqual([b.done for b in simulate(p).batches], [b.done for b in simulate(q).batches])

    def test_capacity_is_still_refused_on_other_stages(self):
        with self.assertRaises(ValueError):
            plant([Stage("x", "process", hours=1, servers=2, capacity=2)])


class TraceTests(unittest.TestCase):
    def test_both_engines_write_the_same_five_fields(self):
        for name in ("pharma_flow", "pharma_buffers"):
            for b in simulate(load(EX + name + ".json")).batches:
                for rec in b.trace:
                    k, arrive, start, end, leave = rec
                    self.assertTrue(arrive <= start <= end <= leave, (name, b.id, rec))


class RuleTests(unittest.TestCase):
    def two_products(self, **k):
        return plant([Stage("S", "process", hours=8, cv=0, changeover=6)], products=["A", "B"], rel=9, **k)

    def test_same_product_first_works_without_declaring_buffers(self):
        fifo, rule = simulate(self.two_products()), simulate(self.two_products(dispatch="same_product_first"))
        self.assertLess(rule.stats[0].setup, fifo.stats[0].setup / 2)

    def test_hours_factor_scales_machines_but_not_moves_or_racks(self):
        lay = [{"id": i, "name": i, "x": 0, "y": 0, "w": 1, "h": 1} for i in "xy"]
        st = [Stage("rack", "wait", hours=4, cv=0, capacity=3, loc="x"), Stage("m", "move", hours=2, cv=0, pool="F"), Stage("S", "process", hours=1, cv=0, loc="y")]
        r = simulate(plant(st, rel=50, layout=lay, hours_factor={"A": 3.0}))
        self.assertAlmostEqual(r.mean_lead_time_days * 24, 4 + 2 + 1 * 3, places=6)


class BusiestTests(unittest.TestCase):
    def test_a_long_hold_is_a_delay_not_a_resource(self):
        r = simulate(plant([Stage("S", "process", hours=5, cv=0), Stage("QA", "hold", p=1.0, hours=100, cv=0)]))
        self.assertGreater(sum(r.utilisation(r.stats[1]).values()), 1)
        self.assertEqual(r.bottleneck, "S")

    def test_a_shared_pool_counts_as_one_resource(self):
        lay = [{"id": i, "name": i, "x": 0, "y": 0, "w": 1, "h": 1} for i in "xyz"]
        st = [Stage("a", "process", hours=6, cv=0, loc="x"), Stage("m1", "move", hours=4, cv=0, pool="F"), Stage("b", "process", hours=1, cv=0, loc="y"),
              Stage("m2", "move", hours=4, cv=0, pool="F"), Stage("c", "process", hours=1, cv=0, loc="z")]
        r = simulate(plant(st, layout=lay))
        self.assertEqual(r.bottleneck, "F")                          # 8 h of forklift per lot against 6 h of the busiest machine
        self.assertAlmostEqual(r.resource_loads()["F"], 0.8, delta=0.02)

    def test_saturated_stages_tie_and_the_first_one_wins(self):
        self.assertEqual(simulate(load(EX + "whatif_a.json")).bottleneck, "Granulation + drying")


class InputTests(unittest.TestCase):
    def test_values_that_make_no_sense_are_refused(self):
        S = lambda **k: [Stage("S", "process", **{"hours": 1, **k})]
        for bad in (S(retest_p=1), S(breakdown_p=1.2), S(hours=-1), S(cv=-0.1), S(window=(16, 8)), S(workdays=0), S(repair=-2), S() + S()):
            with self.assertRaises(ValueError):
                plant(bad)
        for k in (dict(warmup=-1), dict(horizon=100, warmup=100)):
            with self.assertRaises(ValueError):
                plant(S(), **k)


if __name__ == "__main__":
    unittest.main()
