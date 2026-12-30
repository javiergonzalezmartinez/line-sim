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

Road map (`roadmap`, the same rules as lab.js in the 3D page): apply the best clear improvement, look again, up to `steps` times. What helps at least
85% as much as the best one without buying a machine goes first. It is greedy: a pair that only helps together is not found.
Money (`euros`) only with the numbers of the config key `economics`: margin_per_lot, holding_per_lot_day and, if wanted, costs {"setup|Stamping": 8000}.
Yearly value = extra lots x 52 x margin + fewer lots in the plant x 365 x holding cost, where lots in the plant = throughput x lead time (Little's law).
Effects that are not clear count as zero. It assumes that every extra lot is sold.
"""
from __future__ import annotations

import dataclasses
import html as H
import math
from typing import Dict, List, Optional

from .model import crew_hours, release_rate, simulate
from .whatif import mean_ci, metrics

THR, LEAD = "Throughput (batches/week)", "Mean lead time (days)"


def _open_share(s) -> float:
    o, c = s.window if s.window else (0.0, 24.0)
    return (c - o) / 24.0 * s.workdays / 7.0


def nominal_loads(plant) -> Dict[str, Dict[str, float]]:
    """{resource: {process, setup, repair, total}} from the config alone. A shared pool is one resource."""
    out: Dict[str, Dict[str, float]] = {}
    people: Dict[str, Dict[str, float]] = {}
    rate = release_rate(plant)
    for s in plant.stages:
        if s.kind not in ("process", "move"):
            continue
        cap = s.servers / rate * _open_share(s)
        row = out.setdefault(s.pool or s.name, {"process": 0.0, "setup": 0.0, "repair": 0.0, "total": 0.0})
        mean = sum(plant.mean_hours(s, p) for p in plant.products) / len(plant.products)
        parts = {"process": mean / cap, "setup": (s.changeover if len(set(plant.products)) > 1 else 0.0) / cap, "repair": s.breakdown_p * s.repair / cap}
        for k, v in parts.items():
            row[k] += v
        row["total"] += sum(parts.values())
        if s.crew:                                             # hours of people per hour of the week against the people there are on average
            who, f = people.setdefault(s.crew, {"process": 0.0, "setup": 0.0, "repair": 0.0, "total": 0.0}), cap * rate * s.crew_n / (crew_hours(plant.crews[s.crew], 0, 168) / 168)
            for k, v in parts.items():
                who[k] += v * f
            who["total"] += sum(parts.values()) * f
    return {**out, **people}


def levers(plant) -> List[dict]:
    """[{kind, at, label, plant}]: the plant with one thing improved."""
    S, out, loads = plant.stages, [], nominal_loads(plant)

    def add(kind, at, label, change, **k):
        out.append({"kind": kind, "at": at, "label": label, "plant": dataclasses.replace(plant, stages=[change(s) for s in S], **k)})

    only = lambda name, **k: (lambda s: dataclasses.replace(s, **k) if s.name == name else s)
    for name, c in (plant.crews or {}).items():
        if loads.get(name, {"total": 0})["total"] >= 0.5:
            add("add", name, f"One more person in every shift: {name}", lambda s: s, crews={**plant.crews, name: {**c, "shifts": [[a, b, k + 1] for a, b, k in c["shifts"]]}})
    for name, ld in loads.items():
        if ld["total"] >= 0.5 and name not in (plant.crews or {}):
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


def _sims(plant, n: int) -> List[dict]:
    out = []
    for i in range(n):
        q = dataclasses.replace(plant, seed=plant.seed + i)
        r = simulate(q)
        out.append({**metrics(q, r), "busiest": r.bottleneck})
    return out


def _rank(plant, n: int, base: List[dict], skip=()) -> List[dict]:
    """Every candidate not in `skip` ({(kind, at)} or {kind}), best lead time first, with its simulations and the changed plant."""
    rows = []
    for lv in levers(plant):
        if (lv["kind"], lv["at"]) in skip or lv["kind"] in skip:
            continue
        rs, row = _sims(lv["plant"], n), {"kind": lv["kind"], "at": lv["at"], "label": lv["label"], "plant": lv["plant"]}
        row["sims"] = rs
        for key, short in ((LEAD, "lead"), (THR, "thr")):
            m, lo, hi, _ = mean_ci([b[key] - a[key] for a, b in zip(base, rs)])
            row[short] = {"diff": m, "lo": lo, "hi": hi, "clear": abs(m) > 1e-12 and not lo <= 0 <= hi}
        rows.append(row)
    rows.sort(key=lambda r: r["lead"]["diff"])
    return rows


def _mean(sims: List[dict], key: str) -> float:
    return sum(b[key] for b in sims) / len(sims)


def run(plant, n: int = 10) -> Dict:
    base = _sims(plant, n)
    rows = [{k: v for k, v in r.items() if k not in ("plant", "sims")} for r in _rank(plant, n, base)]
    return {"n": n, "lead": _mean(base, LEAD), "thr": _mean(base, THR), "rows": rows, "loads": nominal_loads(plant)}


def useful(row: dict) -> bool:
    """Clearly shorter lead time, or clearly more lots without a longer one."""
    ld, th = row["lead"], row["thr"]
    return ld["clear"] and ld["diff"] <= -0.05 or th["clear"] and th["diff"] > 0 and ld["diff"] < 0.05


def check_economics(e) -> dict:
    """The config key `economics`, checked. {} when there is none: then nothing is said about money."""
    if not e:
        return {}
    ok = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool) and v >= 0
    known = {"margin_per_lot", "holding_per_lot_day", "costs", "currency"}
    if not isinstance(e, dict) or set(e) - known:
        raise ValueError(f"economics accepts only {', '.join(sorted(known))}")
    if not all(ok(e.get(k, 0)) for k in ("margin_per_lot", "holding_per_lot_day")) or not all(ok(v) for v in e.get("costs", {}).values()):
        raise ValueError("economics: amounts must be numbers >= 0")
    return e


def euros(before: List[dict], row: dict, e: dict) -> float:
    """Yearly value of an improvement (a row of `_rank`) over the plant simulated in `before`. Effects that are not clear count as zero."""
    lead, thr = _mean(before, LEAD), _mean(before, THR)
    dl, dt = (row[k]["diff"] if row[k]["clear"] else 0.0 for k in ("lead", "thr"))
    return dt * 52 * e.get("margin_per_lot", 0) + (lead * thr - (lead + dl) * (thr + dt)) / 7 * 365 * e.get("holding_per_lot_day", 0)


def two_figures(x: float) -> float:
    """123990 -> 120000: a simulated amount does not deserve more digits."""
    return 0.0 if x == 0 else round(x, 1 - math.floor(math.log10(abs(x))))


def roadmap(plant, n: int = 10, steps: int = 5, skip=(), economics: Optional[dict] = None) -> Dict:
    """{n, steps: [{label, kind, at, lead, thr, busiest, d_lead, d_thr, value, cost}], stopped}. steps[0] is the plant as it is."""
    e = check_economics(economics)
    base, done, skip = _sims(plant, n), [], set(skip)
    mode = lambda sims: max(sorted({b["busiest"] for b in sims}), key=[b["busiest"] for b in sims].count)
    state = lambda sims, **k: {"lead": _mean(sims, LEAD), "thr": _mean(sims, THR), "busiest": mode(sims), **k}
    first = state(base, label="As it is", kind="", at="")
    while len(done) < steps:
        good = [r for r in _rank(plant, n, base, skip) if useful(r)]
        if not good:
            break
        best = next((r for r in good if r["kind"] != "add" and r["lead"]["diff"] <= 0.85 * good[0]["lead"]["diff"]), good[0])
        money = {"value": euros(base, best, e), "cost": e.get("costs", {}).get(f"{best['kind']}|{best['at']}")} if e else {}
        done.append(state(best["sims"], label=best["label"], kind=best["kind"], at=best["at"], d_lead=best["lead"], d_thr=best["thr"], **money))
        plant, base = best["plant"], best["sims"]
        if best["kind"] in ("setup", "repair", "wait"):            # a half is applied once
            skip.add((best["kind"], best["at"]))
    return {"n": n, "steps": [first] + done, "stopped": len(done) < steps, "economics": e}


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


def render_roadmap(r: Dict, title: str = "Road map of improvements (synthetic)") -> str:
    top, e = max(s["lead"] for s in r["steps"]), r["economics"]
    cur = H.escape(e.get("currency", "EUR"))

    def money(s):
        if not e:
            return ""
        if "value" not in s:
            return "<td></td><td></td>"
        pay = f"{s['cost'] / s['value'] * 12:.1f} months" if s["cost"] and s["value"] > 0 else "does not pay" if s["cost"] else "no cost given"
        return f"<td>{two_figures(s['value']):,.0f} {cur}</td><td>{pay}</td>"
    ci = lambda v, unit: f"{v['diff']:+.2f} [{v['lo']:+.2f}, {v['hi']:+.2f}] {unit}" + ("" if v["clear"] else " (not clear)")
    body = "".join(f"<tr><td>{i or ''}</td><td><b>{H.escape(s['label'])}</b><br><small>{ci(s['d_lead'], 'days') + ', ' + ci(s['d_thr'], 'lots/week') if i else ''}</small></td><td><div class=t title='{s['lead']:.2f} days'><i style='width:{100 * s['lead'] / top:.1f}%'></i></div></td>"
                   f"<td>{s['lead']:.2f}</td><td>{s['thr']:.1f}</td><td>{H.escape(s['busiest'])}</td>{money(s)}</tr>" for i, s in enumerate(r["steps"]))
    first, last = r["steps"][0], r["steps"][-1]
    end = (f"Lead time from {first['lead']:.1f} to {last['lead']:.1f} days ({100 * (last['lead'] / first['lead'] - 1):+.0f}%)." if len(r["steps"]) > 1 else "") + (" After this, no other single improvement is clear." if r["stopped"] else "")
    return f"""<!doctype html><html><head><meta charset=utf-8><title>{H.escape(title)}</title><style>body{{font:14px system-ui,sans-serif;margin:16px;max-width:1000px}}table{{border-collapse:collapse;width:100%}}th{{background:#0b1226;color:#fff;text-align:left;padding:5px 8px}}td{{padding:6px 8px;border-bottom:1px solid #dde3ea}}small{{color:#52514e}}.n{{background:#fff4d6;border-left:4px solid #c98a00;padding:6px 10px;margin:8px 0}}.t{{width:160px;height:12px;background:#eef1f5}}.t i{{display:block;height:12px;background:#2a78d6;border-radius:0 4px 4px 0}}</style></head><body><h2>{H.escape(title)}</h2>
<div class=n>Synthetic and illustrative. Each step keeps the ones before it and is chosen among all the single improvements over the same {r['n']} seeds. Greedy: a pair that only helps together is not found. {'Money uses the amounts of the config and assumes that every extra lot is sold; effects that are not clear count as zero.' if e else 'No costs: add economics to the config to see the value and the payback.'}</div>
<table><tr><th></th><th>Improvement</th><th>Lead time</th><th>Days</th><th>Lots/week</th><th>Busiest</th>{'<th>Value per year</th><th>Payback</th>' if e else ''}</tr>{body}</table><p>{end}</p></body></html>"""
