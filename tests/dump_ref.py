"""Writes Python reference results for the JS engine cross-check (used by tests/engine.test.js)."""
import json, os, sys
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
os.chdir(ROOT)
from plantsim.cli import load
from plantsim.model import simulate
from plantsim.view import to_config
def ref(path, zero=False, seeds=(1,)):   # (buffered configs go through the same function)
    out = []
    for sd in seeds:
        p = load(path); p.seed = sd
        if zero:
            for s in p.stages:
                s.cv = 0; s.breakdown_p = 0; s.retest_p = 0
                if s.kind == 'hold': s.p = 0
        r = simulate(p)
        out.append({"seed": sd, "tp": r.throughput_per_week, "lt": r.mean_lead_time_days, "done": [b.done for b in r.batches][:30], "blocked": [st.blocked for st in r.stats], "maxq": [st.max_queue for st in r.stats]})
    return out

# Plant features that need the event-driven engine. Nothing is random here, so JS and Python must agree lot by lot.
FEATURES = {
    "same product first": dict(dispatch="same_product_first"),
    "same product first, with a wait guard": dict(dispatch="same_product_first", dispatch_max_wait_h=72),
    "earliest due date": dict(dispatch="edd", due_h={"A": 200, "B": 500, "C": 300}),
    "shortest time first, times per product": dict(dispatch="spt", hours_factor={"A": 1.3, "B": 0.8, "C": 1.0}),
    "critical ratio": dict(dispatch="cr", due_h=400, hours_factor={"A": 1.3, "B": 0.8, "C": 1.0}),
    "CONWIP with 5 cards": dict(conwip=5),
    "preventive maintenance": dict(pm=(100, 6)),
    "buffers of 0 and 1": dict(buffer=(0, 1)),
    "a one-off stop": dict(stop=(400.25, 50)),
    "a one-off stop with buffers, maintenance and cards": dict(stop=(300.5, 30), buffer=(1, 2), pm=(80, 4), conwip=9),
    "lots enter in shifts, with a lunch break": dict(release={"window": [6, 22], "workdays": 5, "breaks": [[13, 14.5]]}, release_every=9.25),
    "a list of orders, earliest due date first": dict(dispatch="edd", arrivals=[[5 * i % 400, "ABC"[i * 7 % 3], 900 - 11 * i % 300] for i in range(60)]),
    "a list of orders, first in first out": dict(arrivals=[[5 * i % 400, "ABC"[i * 7 % 3]] for i in range(60)]),
    "people in shifts": dict(crew=(2, {"shifts": [[6, 14, 4], [14, 22, 3], [22, 6, 2]], "workdays": 6})),
    "half a person per machine, with buffers and cards": dict(crew=(.5, {"shifts": [[7, 19, 1]], "workdays": 5}), buffer=(1, 2), conwip=8, dispatch="same_product_first"),
    "people in shifts, with a one-off stop and maintenance": dict(crew=(1, {"shifts": [[6, 14, 3], [14, 22, 2]], "workdays": 5}), stop=(300.5, 30), pm=(100, 6)),
    "everything at once": dict(dispatch="same_product_first", dispatch_max_wait_h=100, conwip=9, pm=(80, 4), buffer=(1, 2), hours_factor={"A": 1.1, "B": 0.9, "C": 1.0}),
}


def feature_plant(o):
    import dataclasses
    o = dict(o)
    p = load("examples/dispatch_fifo.json")
    pm, buf, stop, crew = o.pop("pm", None), o.pop("buffer", None), o.pop("stop", None), o.pop("crew", None)
    if crew:
        o["crews"] = {"People": crew[1]}
    stages = []
    for k, s in enumerate(p.stages):
        c = dict(cv=0, breakdown_p=0, retest_p=0, **({"p": 0} if s.kind == "hold" else {}))
        if pm and s.kind == "process":
            c.update(pm_every_h=pm[0], pm_hours=pm[1])
        if buf and s.kind in ("process", "move"):
            c.update(buffer=buf[k % 2])
        if stop and s.kind == "process":
            c.update(stop=stop)
        if crew and s.kind == "process":
            c.update(crew="People", crew_n=crew[0])
        stages.append(dataclasses.replace(s, **c))
    return dataclasses.replace(p, stages=stages, horizon=1200, **o)


def features():
    from plantsim.levers import nominal_loads
    out = []
    for name, o in FEATURES.items():
        p = feature_plant(o); r = simulate(p)
        out.append({"name": name, "config": to_config(p), "done": [b.done for b in r.batches], "bottleneck": r.bottleneck, "lt": r.mean_lead_time_days,
                    "setup": [s.setup for s in r.stats], "pm": [s.pm for s in r.stats], "blocked": [s.blocked for s in r.stats], "wait": [s.wait for s in r.stats], "crews": r.crews, "loads": nominal_loads(p)})
    return out


PLANTS = ("pharma_flow", "pharma_capacity", "pharma_buffers", "automotive", "food", "home_care", "assembly", "pm_b", "rules")


def plants():
    """The shipped plants without randomness (lot by lot) and as they are (averages), and their list of improvements."""
    import dataclasses
    from plantsim.levers import levers, nominal_loads
    out = []
    for name in PLANTS:
        p = load(f"examples/{name}.json")
        calm = dataclasses.replace(p, stages=[dataclasses.replace(s, cv=0, breakdown_p=0, retest_p=0, shortage_p=0, **({"reject_p": 0} if s.kind == "hold" and s.p == 1 else {"p": 0} if s.kind == "hold" else {})) for s in p.stages])
        rs = [simulate(dataclasses.replace(p, seed=k)) for k in range(1, 21)]
        out.append({"name": name, "calm": to_config(calm), "done": [b.done for b in simulate(calm).batches], "config": to_config(p), "tp": sum(r.throughput_per_week for r in rs) / 20,
                    "lt": sum(r.mean_lead_time_days for r in rs) / 20, "levers": [[x["kind"], x["at"], x["label"]] for x in levers(p)], "loads": nominal_loads(p)})
    return out


def noisy(path, seeds=range(1, 31)):
    """Means of a random config (wear, yield): JS draws other numbers, so only the averages can agree."""
    rs = []
    for sd in seeds:
        p = load(path); p.seed = sd
        for s in p.stages:
            if s.name == "Coating":
                s.yield_mean, s.yield_cv, s.yield_min = 0.95, 0.03, 0.93
        rs.append(simulate(p))
    n = len(rs)
    return {"config": to_config(p), "n": n, "tp": sum(r.throughput_per_week for r in rs) / n, "repair": sum(s.repair for r in rs for s in r.stats) / n,
            "low": sum(s.low_yield for r in rs for s in r.stats) / n, "pm": sum(s.pm for r in rs for s in r.stats) / n}


def logs():
    """Lot logs of three plants, with what plantsim.lotlog makes of them."""
    import os
    import tempfile
    from plantsim import lotlog
    out = {}
    with tempfile.TemporaryDirectory() as d:
        for name in ("automotive", "pharma_flow", "dispatch_fifo"):
            p, path = load(f"examples/{name}.json"), os.path.join(d, name + ".csv")
            lotlog.write_log(p, simulate(p), path)
            rows = lotlog.read_log(path)
            cfg = lotlog.fit(rows)
            with open(path, encoding="utf-8", newline="") as f:
                out[name] = {"csv": f.read(), "cfg": cfg, "real": lotlog.compare(rows, cfg, 2)["real"]}
    return out


def calm(name):
    import dataclasses
    p = load(f"examples/{name}.json")
    return dataclasses.replace(p, seed=1, stages=[dataclasses.replace(s, cv=0, breakdown_p=0, retest_p=0, **({"p": 0} if s.kind == "hold" else {})) for s in p.stages])


def split():
    from plantsim import report
    out = {}
    for name in ("pharma_flow", "assembly"):
        p = calm(name)
        out[name] = {"config": to_config(p), **report.split(p, [simulate(p)])}
    return out


def usage():
    """OEE and energy of two plants without randomness."""
    from plantsim.energy import energy
    from plantsim.oee import oee
    out = {}
    for name in ("automotive", "energy_demo"):
        with open(f"examples/{name}.json", encoding="utf-8") as f:
            cfg = json.load(f).get("energy") or {"default": {"process": 40, "setup": 10, "repair": 5, "idle": 8}}
        p = calm(name); r = simulate(p)
        out[name] = {"config": to_config(p), "energy": cfg, "oee": oee(p, r), "kwh": energy(p, r, cfg)}
    return out


def orders():
    """A list of orders through a plant without randomness: what plantsim.orders says of each plan."""
    from plantsim.orders import forecast, read_orders
    path = "tests/data/orders.csv"
    p, rows = calm("automotive"), read_orders(path)
    with open(path, encoding="utf-8") as f:
        text = f.read()
    start = 26502.0                                            # Monday 11 January 2027 at 6:00
    return {"text": text, "rows": rows, "start": start, "config": to_config(p), "full": forecast(p, rows, start, 2, True), "empty": forecast(p, rows, start, 2, False)}


def books():
    """Workbooks as base64, with what plantsim.xlsx reads in them."""
    import base64
    sys.path.insert(0, "tests")
    from test_limits import ONE, TWO, workbook
    from plantsim.xlsx import read_sheets
    return [{"raw": base64.b64encode(b).decode(), "sheets": read_sheets(b)} for b in (workbook(ONE), workbook(TWO, title=False))]


if __name__ == "__main__":
    json.dump({"logs": logs(), "split": split(), "usage": usage(), "orders": orders(), "books": books(), "zero": ref("examples/pharma_flow.json", True), "stat": ref("examples/pharma_flow.json", False, tuple(range(1, 21))), "bufzero": ref("examples/pharma_buffers.json", True), "features": features(), "plants": plants(), "noisy": noisy("examples/pm_b.json"), "bufstat": ref("examples/pharma_buffers.json", False, tuple(range(1, 21)))}, open(sys.argv[1], "w"))
