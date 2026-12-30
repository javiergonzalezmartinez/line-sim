"""How much the plant can take, and what a stopped resource costs (synthetic, illustrative). view3d/limits.js does the same on the 3D page.

    python3 -m plantsim examples/automotive.json --capacity-view capacity.html --stop-view stops.html --stop-hours 24

Capacity: the good lots per week that leave when there is always a lot waiting to enter (the entry rate is doubled until the output no longer follows).
Then the lead time at several shares of it. Above 100% the lead time has no ceiling: it grows with the length of the run.
Stops: the stage field `stop` [from_hour, hours] takes a whole resource (all its machines) out once. No lot starts; a lot inside waits until it is over.
Each resource is stopped in turn on a Tuesday at 8:00, over the same seeds as the plant without a stop, and the lots in the plant are compared.
  delay     the largest excess of lots divided by the lots that leave per day.
  recovery  from the restart until the excess stays under 15% of its peak. A plant at its limit never recovers: it has no slack to catch up.
"""
from __future__ import annotations

import bisect
import dataclasses
import html as H
import math
import statistics as st
from collections import Counter
from typing import Dict, List

from .levers import nominal_loads
from .model import simulate

SHARES = (.5, .6, .7, .8, .85, .9, .95, 1.0, 1.05, 1.1)


def _runs(plant, n: int) -> list:
    return [simulate(dataclasses.replace(plant, seed=plant.seed + i)) for i in range(n)]


def capacity(plant, n: int = 8) -> Dict:
    """{max, now, lead, busiest, rows: [(share, lots per week, lead time in days)]}; lots per week are good lots."""
    base = _runs(plant, n)
    out, bad = st.mean(r.throughput_per_week for r in base), st.mean(r.rejected / (r.window / 168) for r in base)
    good = out / max(1e-9, out + bad)
    at = lambda every: dataclasses.replace(plant, release_every=every)
    now, feed = 168 / plant.release_every * good, 2
    while True:
        top = st.mean(r.throughput_per_week for r in _runs(at(plant.release_every / feed), n))
        if top < .9 * now * feed or feed >= 8:
            break
        feed *= 2
    if top <= 0:
        raise ValueError("no lot leaves this plant: nothing to measure")
    rows, busiest = [], ""
    for f in SHARES:
        rs = _runs(at(168 * good / (f * top)), n)
        rows.append((f, f * top, st.mean(r.mean_lead_time_days for r in rs)))
        if f == .95:
            busiest = Counter(r.bottleneck for r in rs).most_common(1)[0][0]
    return {"n": n, "max": top, "now": now, "lead": st.mean(r.mean_lead_time_days for r in base), "busiest": busiest, "rows": rows, "weeks": (plant.horizon - plant.warmup) / 168}


def _wip(res, times: List[float]) -> List[int]:
    came, left = sorted(b.released for b in res.batches), sorted(b.done for b in res.batches if b.done is not None)
    return [bisect.bisect_right(came, t) - bisect.bisect_right(left, t) for t in times]


def stops(plant, hours: float = 24.0, n: int = 8, step: float = 6.0) -> Dict:
    """{hours, n, times (days since the stop), base, rows: [{name, wip, peak, delay_h, back_h}]}, worst first."""
    week = math.ceil(plant.warmup / 168) * 168
    at = week + 200 if week + 200 + 336 < plant.horizon else week + 32
    times = [at - 24 + step * i for i in range(max(8, int((plant.horizon - at + 24) // step)))]
    key = lambda s: s.pool or s.name
    skip = {key(s) for s in plant.stages if s.rack or s.vehicle in ("pipe", "conveyor")}
    names = [k for k, v in sorted(nominal_loads(plant).items(), key=lambda x: -x[1]["total"]) if v["total"] >= .05 and k not in skip][:10]
    runs = _runs(plant, n)
    base = [_wip(r, times) for r in runs]
    mean = lambda ws: [st.mean(x) for x in zip(*ws)]
    calm, per_day, end, rows = mean(base), st.mean(r.throughput_per_week for r in runs) / 7, math.ceil((24 + hours) / step), []
    for k in names:
        p = dataclasses.replace(plant, stages=[dataclasses.replace(s, stop=(at, hours)) if key(s) == k and s.kind in ("process", "move", "hold") else s for s in plant.stages])
        ws = [_wip(r, times) for r in _runs(p, n)]
        wip = mean(ws)
        d = [a - b for a, b in zip(wip, calm)]
        smooth = [st.mean(d[max(0, i - 2):i + 3]) for i in range(len(d))]
        top = max(range(len(d)), key=lambda i: smooth[i])
        peak = smooth[top]
        err = 2.2 * st.pstdev([w[top] - b[top] for w, b in zip(ws, base)]) / math.sqrt(max(1, n - 1))
        clear = peak > max(1.0, err)
        back = next((i for i in range(max(end, top), len(d)) if all(x <= max(.5, .15 * peak) for x in smooth[i:i + 5])), None)
        rows.append({"name": k, "wip": wip, "peak": peak if clear else 0.0, "delay_h": peak / max(per_day, 1e-9) * 24 if clear else 0.0,
                     "back_h": 0.0 if not clear else None if back is None else max(0.0, times[back] - at - hours), "area": sum(max(0.0, x) for x in smooth) if clear else 0.0})
    rows.sort(key=lambda r: -r["area"])
    return {"hours": hours, "n": n, "times": [(t - at) / 24 for t in times], "base": calm, "rows": rows}


CSS = """body{font:14px system-ui,sans-serif;margin:16px;max-width:1000px}table{border-collapse:collapse;width:100%}th{background:#0b1226;color:#fff;text-align:left;padding:5px 8px}td{padding:6px 8px;border-bottom:1px solid #dde3ea}.n{background:#fff4d6;border-left:4px solid #c98a00;padding:6px 10px;margin:8px 0}.t{width:160px;height:12px;background:#eef1f5}.t i{display:block;height:12px;background:#2a78d6;border-radius:0 4px 4px 0}svg text{font-size:12px;fill:#52514e}svg{max-width:100%;height:auto}.k i{display:inline-block;width:12px;height:12px;border-radius:3px;margin:0 6px 0 14px}"""


def _chart(series: list, xl: str, yl: str, marks=(), dots: bool = False) -> str:
    """Lines [(colour, [(x, y)])] over one axis, as SVG. marks: [(x, text)]."""
    xs, ys = [p[0] for _, ps in series for p in ps], [p[1] for _, ps in series for p in ps]
    x0, x1, top = min(xs), max(xs), max(ys) * 1.06 or 1
    X, Y = lambda x: 44 + (x - x0) / ((x1 - x0) or 1) * 700, lambda y: 230 - y / top * 200
    step = next((s for s in (.1, .2, .5, 1, 2, 5, 10, 20, 50, 100, 200, 500) if top / s <= 5), top)
    grid = "".join(f"<path d='M44 {Y(i * step):.1f}H744' stroke='#dde3ea'/><text x=38 y={Y(i * step) + 4:.1f} text-anchor=end>{i * step:g}</text>" for i in range(int(top / step) + 1))
    ticks = "".join(f"<text x={X(x0 + (x1 - x0) * i / 5):.1f} y=248 text-anchor=middle>{x0 + (x1 - x0) * i / 5:.{0 if x1 - x0 > 9 else 1}f}</text>" for i in range(6))
    lines = "".join(f"<path d='{''.join(('L' if i else 'M') + f'{X(x):.1f} {Y(y):.1f}' for i, (x, y) in enumerate(ps))}' fill=none stroke='{c}' stroke-width=2 />" + ("".join(f"<circle cx={X(x):.1f} cy={Y(y):.1f} r=4 fill='{c}'><title>{x:.1f}: {y:.2f}</title></circle>" for x, y in ps) if dots else "") for c, ps in series)
    ms = "".join(f"<path d='M{X(x):.1f} 30V230' stroke='#0b0b0b' stroke-dasharray='3 3'/><text x={X(x) + (5 if x > min(m[0] for m in marks) else -5):.1f} y={42 + 15 * i} text-anchor={'start' if x > min(m[0] for m in marks) else 'end'}>{H.escape(t)}</text>" for i, (x, t) in enumerate(marks))
    return f"<svg viewBox='0 0 760 270' width=760 role=img aria-label='{H.escape(yl)} by {H.escape(xl)}'><text x=44 y=14>{H.escape(yl)}</text>{grid}{ticks}<text x=744 y=266 text-anchor=end>{H.escape(xl)}</text>{lines}{ms}</svg>"


def render_capacity(r: Dict, title: str = "How much the plant can take (synthetic)") -> str:
    use = r["now"] / r["max"]
    pts = [(x, d) for _, x, d in r["rows"]]
    marks = [(r["max"], "limit")] + ([(r["now"], "now")] if pts[0][0] <= r["now"] <= pts[-1][0] else [])
    body = "".join(f"<tr><td>{f:.0%}</td><td>{x:.1f}</td><td>{d:.2f}</td></tr>" for f, x, d in r["rows"])
    say = "It is at its limit, so the queue does not empty." if use > .985 else f"That is {use:.0%} of what it can take."
    return f"""<!doctype html><html><head><meta charset=utf-8><title>{H.escape(title)}</title><style>{CSS}</style></head><body><h2>{H.escape(title)}</h2>
<div class=n>Synthetic and illustrative; averages of {r['n']} seeds. Above the limit the lead time has no ceiling: what is drawn there is what happens in {r['weeks']:.0f} weeks.</div>
<p><b>It takes about {r['max']:.1f} good lots a week.</b> Now {r['now']:.1f} enter. {say} Busiest just below the limit: <b>{H.escape(r['busiest'])}</b>. Lead time now: {r['lead']:.2f} days.</p>
{_chart([('#2a78d6', pts)], 'good lots entering per week', 'lead time (days)', marks, True)}
<table><tr><th>Share of the limit</th><th>Lots per week</th><th>Lead time (days)</th></tr>{body}</table></body></html>"""


def render_stops(r: Dict, title: str = "What if a resource stops (synthetic)") -> str:
    if not r["rows"]:
        raise ValueError("no resource of this plant has a load worth stopping")
    most = max(x["delay_h"] for x in r["rows"]) or 1
    back = lambda x: "hardly noticeable" if not x["peak"] else "not within the run" if x["back_h"] is None else f"{x['back_h'] / 24:.1f} days"
    body = "".join(f"<tr><td>{H.escape(x['name'])}</td><td><div class=t title='{x['delay_h']:.0f} h'><i style='width:{100 * x['delay_h'] / most:.1f}%'></i></div></td><td>{x['delay_h']:.0f} h</td><td>+{x['peak']:.1f}</td><td>{back(x)}</td></tr>" for x in r["rows"])
    w = r["rows"][0]
    keep = [i for i, t in enumerate(r["times"]) if t <= 28]
    line = lambda ys: [(r["times"][i], ys[i]) for i in keep]
    return f"""<!doctype html><html><head><meta charset=utf-8><title>{H.escape(title)}</title><style>{CSS}</style></head><body><h2>{H.escape(title)}</h2>
<div class=n>Synthetic and illustrative. Each resource (all its machines) is stopped once for {r['hours']:g} hours on a Tuesday at 8:00, over the same {r['n']} seeds as the plant without the stop.</div>
<table><tr><th>Resource</th><th>Delay</th><th>Hours late</th><th>Extra lots inside</th><th>Back to normal after the restart</th></tr>{body}</table>
<h3>{H.escape(w['name'])}</h3><p class=k><i style='background:#8a8f99'></i>without the stop<i style='background:#2a78d6'></i>with the stop</p>
{_chart([('#8a8f99', line(r['base'])), ('#2a78d6', line(w['wip']))], 'days since the stop', 'lots in the plant')}</body></html>"""
