"""Which orders will be late (orders.py)."""
import dataclasses
import os
import tempfile
import unittest

from plantsim.cli import load
from plantsim.lotlog import LogError
from plantsim.model import Plant, Stage
from plantsim.orders import forecast, lots_of, plan, read_orders, render_html

START = 24 * 14.0                                                  # a Monday at 0:00


def shop(**k):
    return Plant([Stage("S", "process", hours=4, cv=0, changeover=k.pop("changeover", 0))], ["A", "B"], 4, 24 * 7 * 4, 24 * 7, 1, **k)


def order(name, due, **k):
    return {"order": name, "product": "A", "lots": 1, "units": None, "due": START + due, "release": None, **k}


class Reading(unittest.TestCase):
    def text(self, t):
        d = tempfile.mkdtemp(); self.addCleanup(lambda: [os.remove(os.path.join(d, f)) for f in os.listdir(d)] and os.rmdir(d))
        path = os.path.join(d, "o.csv")
        with open(path, "w", encoding="utf-8") as f:
            f.write(t)
        return path

    def test_spanish_and_english_columns_and_a_due_date_without_a_time(self):
        a = read_orders(self.text("Lista de enero;;;\nNº de pedido;Producto;Cantidad;Fecha de entrega\nP1;A;30;08/01/2024\nP2;;;09/01/2024 14:30\n"))
        self.assertEqual([(x["order"], x["product"], x["units"], x["due"]) for x in a], [("P1", "A", 30, 24 * 8), ("P2", None, None, 24 * 8 + 14.5)])      # the end of that day
        b = read_orders(self.text("due date,order,lots,release\n2024-01-09,X,2,2024-01-08 10:00\n"))[0]
        self.assertEqual((b["due"], b["lots"], b["release"]), (24 * 9, 2, 24 * 7 + 10))

    def test_errors_in_words(self):
        for t, words in (("a;b\n1;2\n", "needs the columns order"), ("order;due\n", "no orders"), ("order;due\nP1;soon\n", "row 2"), ("order;due;lots\nP1;09/01/2024;0\n", "over 0"), ("order;due;lots\nP1;09/01/2024;many\n", "row 2")):
            with self.assertRaisesRegex(LogError, words):
                read_orders(self.text(t))

    def test_units_become_lots(self):
        p = load("examples/automotive.json")                                       # 60 parts a lot
        self.assertEqual([lots_of(order("x", 1, lots=n, units=u), p) for n, u in ((3, None), (None, 60), (None, 61), (None, None))], [3, 1, 2, 1])


class Forecast(unittest.TestCase):
    def test_an_empty_plant_without_randomness_is_plain_arithmetic(self):
        orders = [order("late", 3), order("early", 100, lots=3), order("exact", 20)]
        r = forecast(shop(), orders, START, 3, full=False)
        rows = {x["order"]: x for x in r["plans"][0]["rows"]}
        self.assertEqual({k: x["p50"] - START for k, x in rows.items()}, {"late": 4, "early": 16, "exact": 20})
        self.assertEqual({k: x["state"] for k, x in rows.items()}, {"late": "late", "early": "on time", "exact": "on time"})
        self.assertEqual((r["plans"][0]["late"], r["plans"][0]["worst"]), (1, 1))

    def test_urgent_orders_first_when_asked(self):
        orders = [order(f"n{i}", 200) for i in range(5)] + [order("urgent", 6)]
        plans = {p["how"]: {x["order"]: x["state"] for x in p["rows"]} for p in forecast(shop(), orders, START, 3, full=False)["plans"]}
        self.assertEqual((plans["list"]["urgent"], plans["due"]["urgent"]), ("late", "on time"))

    def test_the_plant_is_already_full_when_the_orders_enter(self):
        q, owner, shift = plan(shop(), [order("x", 50)], START + 33, True)
        first = owner.index(0)
        self.assertGreater(first, 20); self.assertTrue(all(a[0] < q.arrivals[first][0] for a in q.arrivals[:first]))
        self.assertEqual((START + 33 + shift) % 168, 33)                            # the same day of the week and hour
        self.assertAlmostEqual(q.arrivals[first][0] - shift, START + 33)

    def test_an_order_waits_for_its_release_date(self):
        q, owner, shift = plan(shop(), [order("x", 90, release=START + 40), order("y", 90)], START, False)
        self.assertEqual([(t - shift - START, i) for (t, *_), i in zip(q.arrivals, owner)], [(0, 1), (40, 0)])

    def test_grouping_products_only_where_there_are_changeovers(self):
        mixed = [order(f"o{i}", 300, product="AB"[i % 2]) for i in range(6)]
        self.assertEqual([p["how"] for p in forecast(shop(), mixed, START, 2)["plans"]], ["list", "due"])
        r = forecast(shop(changeover=2), mixed, START, 2)
        self.assertEqual([p["how"] for p in r["plans"]], ["list", "due", "group"])
        self.assertIn("o3", render_html(r)); self.assertIn("The best of them", render_html(r))

    def test_unknown_products_with_times_per_product(self):
        p = dataclasses.replace(shop(), hours_factor={"A": 1, "B": 2})
        with self.assertRaisesRegex(ValueError, "hours_factor"):
            forecast(p, [order("x", 9, product="C")], START, 1)


if __name__ == "__main__":
    unittest.main()
