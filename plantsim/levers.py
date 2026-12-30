"""What to improve first: every single improvement tried on its own, over the same seeds, ranked by its effect (synthetic, illustrative).

The candidates come from the plant itself, not from a fixed list (`levers`, the same rules as `levers` in engine.js):
  add      one more machine, rack position or vehicle, where the nominal load is 50% or more;
  setup    half the changeover time, where changeovers take 5% or more of the resource;
  repair   half the breakdowns, where repairs take 2% or more of the resource;
  hours24  the stages with a calendar open day and night, all of them at once;
  rule     same product first in the queues, if the plant works first come first served and has changeovers;
  buffer   one more place in every limited buffer;
  wait     half of a planned wait or hold of 8 hours or more.
Nominal load = (process + changeover + breakdown_p x repair) / (servers x release interval x share of the week the stage is open). It is
arithmetic on the config, not a simulation, and it counts a changeover for every lot (products arrive in rotation): over 100% the resource cannot
keep up unless lots of the same product happen to follow each other, or are made to.
Each candidate is simulated over the same seeds as the plant as it is; the page shows the paired difference per seed with a 95% interval
(whatif.mean_ci). "Clear" means that the interval does not contain 0. With 15 or 20 candidates, one can look clear by chance: check the
winner again with --whatif and more seeds.
Not modelled: what each improvement costs, whether it is feasible (a cooling time may be physics), two improvements at the same time.
"""
from __future__ import annotations

import dataclasses
import html as H
from typing import Dict, List

from .model import simulate
from .whatif import mean_ci, metrics

THR, LEAD = "Throughput (batches/week)", "Mean lead time (days)"


def _open_share(s) -> float:
    o, c = s.window if s.window else (0.0, 24.0)
    return (c - o) / 24.0 * s.workdays / 7.0


def nominal_loads(plant) -> Dict[str, Dict[str, float]]:
    """{resource: {process, setup, repair, total}} from the config alone. A shared pool is one resource."""
    out: Dict[str, Dict[str, float]] = {}
    for s in plant.stages:
        if s.kind not in ("process", "move"):
            continue
        cap = s.servers * plant.release_every * _open_share(s)
        row = out.setdefault(s.pool or s.name, {"process": 0.0, "setup": 0.0, "repair": 0.0, "total": 0.0})
        mean = sum(plant.mean_hours(s, p) for p in plant.products) / len(plant.products)
        parts = {"process": mean / cap, "setup": (s.changeover if len(set(plant.products)) > 1 else 0.0) / cap, "repair": s.breakdown_p * s.repair / cap}
        for k, v in parts.items():
            row[k] += v
        row["total"] += sum(parts.values())
    return out


def levers(plant) -> List[dict]:
    """[{kind, at, label, plant}]: the plant with one thing improved."""
    S, out, loads = plant.stages, [], nominal_loads(plant)

    def add(kind, at, label, change, **k):
        out.append({"kind": kind, "at": at, "label": label, "plant": dataclasses.replace(plant, stages=[change(s) for s in S], **k)})

    only = lambda name, **k: (lambda s: dataclasses.replace(s, **k) if s.name == name else s)
    for name, ld in loads.items():
        if ld["total"] >= 0.5:
            n = next(s.servers for s in S if (s.pool or s.name) == name) + 1
            add("add", name, f"One more: {name} ({n - 1} to {n})",
                lambda s, name=name, n=n: s if (s.pool or s.name) != name else dataclasses.replace(s, servers=n, **({"capacity": n} if s.rack else {})))
    for s in S:
        ld = loads.get(s.name)
        if ld and ld["setup"] >= 0.05:
            add("setup", s.name, f"Half the changeover time: {s.name}", only(s.name, changeover=s.changeover / 2))
        if ld and ld["repair"] >= 0.02:
            add("repair", s.name, f"Half the breakdowns: {s.name}", only(s.name, breakdown_p=s.breakdown_p / 2))
    shut = [s.name for s in S if s.window is not None or s.workdays < 7]
    if shut:
        add("hours24", "", "Open day and night: " + ", ".join(shut), lambda s: dataclasses.replace(s, window=None, workdays=7) if s.name in shut else s)
    if plant.dispatch == "fifo" and len(set(plant.products)) > 1 and any(s.changeover > 0 for s in S):
        add("rule", "", "Queues: same product first", lambda s: s, dispatch="same_product_first")
    if any(s.buffer is not None for s in S):
        add("buffer", "", "One more place in every limited buffer", lambda s: s if s.buffer is None else dataclasses.replace(s, buffer=s.buffer + 1))
    for s in S:
        if s.kind in ("wait", "hold") and s.hours * (s.p if s.kind == "hold" else 1.0) >= 8:
            add("wait", s.name, f"Half the time: {s.name}", only(s.name, hours=s.hours / 2))
    return out


def run(plant, n: int = 10) -> Dict:
    def sims(p):
        return [metrics(q, simulate(q)) for q in (dataclasses.replace(p, seed=p.seed + i) for i in range(n))]
    base, rows = sims(plant), []
    for lv in levers(plant):
        rs, row = sims(lv["plant"]), {"kind": lv["kind"], "at": lv["at"], "label": lv["label"]}
        for key, short in ((LEAD, "lead"), (THR, "thr")):
            m, lo, hi, _ = mean_ci([b[key] - a[key] for a, b in zip(base, rs)])
            row[short] = {"diff": m, "lo": lo, "hi": hi, "clear": abs(m) > 1e-12 and not lo <= 0 <= hi}
        rows.append(row)
    rows.sort(key=lambda r: r["lead"]["diff"])
    mean = lambda key: sum(b[key] for b in base) / n
    return {"n": n, "lead": mean(LEAD), "thr": mean(THR), "rows": rows, "loads": nominal_loads(plant)}


def render_html(r: Dict, title: str = "What to improve first (synthetic)") -> str:
    rows = r["rows"]
    top = max([abs(x["lead"]["diff"]) for x in rows] + [1e-9])
    num = lambda v: f"<b>{v['diff']:+.2f}</b> [{v['lo']:+.2f}, {v['hi']:+.2f}]" + ("" if v["clear"] else " <span class=q>not clear</span>")
    body = "".join(
        f"<tr><td>{H.escape(x['label'])}</td><td><div class=t><i style='width:{100 * abs(x['lead']['diff']) / top:.1f}%;background:"
        f"{'#adb5bd' if not x['lead']['clear'] else '#00857c' if x['lead']['diff'] < 0 else '#c0392b'}'></i></div></td><td>{num(x['lead'])}</td><td>{num(x['thr'])}</td></tr>" for x in rows)
    loads = "".join(f"<tr><td>{H.escape(k)}</td><td>{v['process']:.0%}</td><td>{v['setup']:.0%}</td><td>{v['repair']:.0%}</td><td>{'<b class=o>' if v['total'] > 1 else '<b>'}{v['total']:.0%}</b></td></tr>"
                    for k, v in sorted(r["loads"].items(), key=lambda x: -x[1]["total"]))
    return f"""<!doctype html><html><head><meta charset=utf-8><title>{H.escape(title)}</title><style>body{{font:13px system-ui,sans-serif;margin:16px;max-width:1000px}}table{{border-collapse:collapse;width:100%}}th{{background:#0b1226;color:#fff;text-align:left;padding:5px 8px}}td{{padding:5px 8px;border-bottom:1px solid #dde3ea}}.n{{background:#fff4d6;border-left:4px solid #c98a00;padding:6px 10px;margin:8px 0}}.t{{width:180px;height:12px;background:#eef1f5}}.t i{{display:block;height:12px}}.q{{color:#868e96}}.o{{color:#c0392b}}</style></head><body><h2>{H.escape(title)}</h2>
<div class=n>Synthetic and illustrative. Each row changes one thing and runs the same {r['n']} seeds; differences against the plant as it is, with 95% intervals. Grey = the interval contains 0. Costs and feasibility are not modelled, and with this many candidates one can look clear by chance: check the winner with --whatif.</div>
<p>As it is: <b>{r['lead']:.1f} days</b> of lead time and <b>{r['thr']:.1f} lots a week</b>.</p>
<table><tr><th>One change</th><th>Effect on lead time</th><th>Lead time (days)</th><th>Throughput (lots/week)</th></tr>{body}</table>
<h3>Nominal load of each resource (arithmetic on the config, no simulation)</h3><table><tr><th>Resource</th><th>Process</th><th>Changeover</th><th>Repair</th><th>Total</th></tr>{loads}</table>
<p>Shares of the time each resource is open, with a changeover for every lot. Over 100% it cannot keep up with the releases unless some lots of the same product follow each other.</p></body></html>"""
