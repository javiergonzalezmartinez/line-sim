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
    "everything at once": dict(dispatch="same_product_first", dispatch_max_wait_h=100, conwip=9, pm=(80, 4), buffer=(1, 2), hours_factor={"A": 1.1, "B": 0.9, "C": 1.0}),
}


def feature_plant(o):
    import dataclasses
    o = dict(o)
    p = load("examples/dispatch_fifo.json")
    pm, buf = o.pop("pm", None), o.pop("buffer", None)
    stages = []
    for k, s in enumerate(p.stages):
        c = dict(cv=0, breakdown_p=0, retest_p=0, **({"p": 0} if s.kind == "hold" else {}))
        if pm and s.kind == "process":
            c.update(pm_every_h=pm[0], pm_hours=pm[1])
        if buf and s.kind in ("process", "move"):
            c.update(buffer=buf[k % 2])
        stages.append(dataclasses.replace(s, **c))
    return dataclasses.replace(p, stages=stages, horizon=1200, **o)


def features():
    out = []
    for name, o in FEATURES.items():
        p = feature_plant(o); r = simulate(p)
        out.append({"name": name, "config": to_config(p), "done": [b.done for b in r.batches], "bottleneck": r.bottleneck, "lt": r.mean_lead_time_days,
                    "setup": [s.setup for s in r.stats], "pm": [s.pm for s in r.stats], "blocked": [s.blocked for s in r.stats], "wait": [s.wait for s in r.stats]})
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


if __name__ == "__main__":
    json.dump({"zero": ref("examples/pharma_flow.json", True), "stat": ref("examples/pharma_flow.json", False, tuple(range(1, 21))), "bufzero": ref("examples/pharma_buffers.json", True), "features": features(), "noisy": noisy("examples/pm_b.json"), "bufstat": ref("examples/pharma_buffers.json", False, tuple(range(1, 21)))}, open(sys.argv[1], "w"))
