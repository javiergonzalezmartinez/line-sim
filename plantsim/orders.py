"""Which orders will be late: a list of orders goes through the plant many times, with the variability of the plant.

    python3 -m plantsim examples/automotive.json --orders orders.csv --orders-view orders.html --orders-start "2027-01-11 06:00"

The list is a CSV or an .xlsx with one row per order. Columns, in any order (English or Spanish names):
    order (pedido), due (entrega, vencimiento)                                    required
    product (producto), lots (lotes) or units (cantidad, unidades), release (lanzamiento, disponible)       optional
Units become lots with about.units_per_lot; without lots or units, an order is one lot. Dates as in plantsim.lotlog.

How it runs:
  start    the hour from which the orders enter (now, if not given). The day of the week is kept, so shifts and weekends fall where they should.
  full     before that the plant has been working at its usual rhythm, so the orders find it full. With --orders-empty it starts empty.
  entry    a lot enters on its release date, or else one after another at the usual rhythm of the plant (release_every and its entry hours).
  finish   an order is ready when its last lot leaves. Rejected lots are not made again: they are counted apart.
Up to three plans over the same seeds:
  list     the orders enter as they are listed.
  due      earliest due date first, to enter and in every queue. It keeps the worst delay small, but it can make more orders a little late.
  group    earliest due date first to enter, and in the queues the same product first: fewer changeovers. Only for plants that have them.
An order is "on time" when it is late in fewer than 10% of the runs, "late" over 50%, "at risk" in between. It is a simulation: what the plant does not know
(a missing part, somebody ill) is not in it. view3d/orders.js does the same on the 3D page.
"""
from __future__ import annotations

import dataclasses
import datetime as dt
import html as H
import math
import re
import statistics as st
from typing import Dict, List

from .lotlog import CLOCK, LogError, _plain, _tables, _time
from .model import releases, rhythm, simulate

COLUMNS = {"order": ("order", "pedido", "orden", "of", "referencia", "id"), "product": ("product", "producto", "material", "sku", "articulo"), "lots": ("lots", "lotes"),
           "units": ("units", "unidades", "cantidad", "quantity", "qty", "uds"), "due": ("due", "entrega", "vencimiento", "vence", "compromiso", "deadline", "delivery"),
           "release": ("release", "lanzamiento", "disponible", "entrada", "start", "inicio")}
EPOCH = dt.datetime(2024, 1, 1)                                    # a Monday: hour 0 of the simulator


def _columns(header: List[str]) -> dict:
    words = [re.split(r"[\W_]+", _plain(h)) for h in header]
    out, taken = {}, set()
    for k, alts in COLUMNS.items():
        found = next((i for a in alts for i, w in enumerate(words) if i not in taken and a in w and not set(w) & CLOCK), None)
        out[k] = found
        if found is not None:
            taken.add(found)
    return out


def _day_end(text: str) -> float:
    """A due date without a time means the end of that day."""
    try:
        return _time(text)
    except LogError:
        return _time(text + " 00:00") + 24


def read_orders(path: str) -> List[dict]:
    """[{order, product or None, lots or None, units or None, due, release or None}] in the order of the list; hours from Monday 1 January 2024."""
    for rows in _tables(path):
        for n, r in enumerate(rows[:15]):
            at = _columns(r)
            if at["order"] is None or at["due"] is None:
                continue
            out = []
            for i, row in enumerate(rows[n + 1:], n + 2):
                if not any(c.strip() for c in row):
                    continue
                get = lambda k: row[at[k]].strip() if at[k] is not None and at[k] < len(row) else ""
                try:
                    amount = {k: float(get(k).replace(",", ".")) if get(k) else None for k in ("lots", "units")}
                    due, release = get("due"), get("release")
                    e = {"order": get("order"), "product": get("product") or None, **amount, "due": _day_end(due) if not re.fullmatch(r"\d{4}-\d\d-\d\d", due) else _time(due) + 24, "release": None if not release else _time(release) if ":" in release or re.fullmatch(r"\d{4}-\d\d-\d\d", release) else _time(release + " 00:00")}
                except ValueError as err:
                    raise LogError(f"row {i}: {err}") from None
                if not e["order"] or any(v is not None and v <= 0 for v in amount.values()):
                    raise LogError(f"row {i}: the order needs a name, and lots and units over 0")
                out.append(e)
            if not out:
                raise LogError("the list has no orders")
            return out
    raise LogError(f"the list needs the columns order ({', '.join(COLUMNS['order'])}) and due ({', '.join(COLUMNS['due'])})")


def lots_of(e: dict, plant) -> int:
    per = (plant.about or {}).get("units_per_lot")
    return max(1, math.ceil(e["lots"] if e["lots"] is not None else e["units"] / per if e["units"] is not None and per else e["units"] or 1))


PLANS = {"list": "In the order of the list", "due": "Earliest due date first", "group": "Same product together"}


def plan(plant, orders: List[dict], start: float, full: bool = True, how: str = "list"):
    """(plant with the arrivals, [order index of each lot or -1], shift): simulated hour = hour of the calendar + shift."""
    t0 = math.ceil(plant.warmup / 168) * 168 + start % 168 if full else start % 168
    shift = t0 - start
    lots = [(t, p, t, -1) for t, p, _ in releases(dataclasses.replace(plant, arrivals=None, horizon=t0 + plant.release_every)) if t < t0] if full else []
    queue = sorted(range(len(orders)), key=lambda i: orders[i]["due"]) if how != "list" else range(len(orders))
    waiting = [(i, orders[i]) for i in queue for _ in range(lots_of(orders[i], plant))]
    pace = rhythm(plant, t0)
    for n, (i, e) in enumerate(waiting):
        t = max(t0, e["release"] + shift) if e["release"] is not None else next(pace)
        lots.append((t, e["product"] or plant.products[n % len(plant.products)], e["due"] + shift, i))
    lots.sort(key=lambda x: x[0])
    q = dataclasses.replace(plant, arrivals=[[t, p, d] for t, p, d, _ in lots], horizon=max(lots[-1][0], plant.warmup) + 168, conwip=plant.conwip, **({"dispatch": {"due": "edd", "group": "same_product_first"}[how]} if how != "list" else {}))
    return q, [i for *_, i in lots], shift


def forecast(plant, orders: List[dict], start: float, n: int = 20, full: bool = True) -> Dict:
    """{start, n, best, plans: [{how, name, late (expected number of late orders), worst (hours, half of the runs), rows: [{order, product, lots, due, p50, p90, late, rejected, state}]}]}; hours of the calendar."""
    if plant.hours_factor is not None and any(e["product"] and e["product"] not in plant.hours_factor for e in orders):
        raise ValueError("hours_factor does not have every product of the orders")
    out = []
    turns = len(set(plant.products) | {e["product"] for e in orders if e["product"]}) > 1 and any(s.changeover > 0 for s in plant.stages)
    for how in ("list", "due", "group") if turns else ("list", "due"):
        q, owner, shift = plan(plant, orders, start, full, how)
        ready = [[] for _ in orders]
        bad = [0] * len(orders)
        for s in range(n):
            last = [0.0] * len(orders)
            lost = set()
            for b, i in zip(simulate(dataclasses.replace(q, seed=plant.seed + s)).batches, owner):
                if i >= 0:
                    last[i] = max(last[i], b.done - shift)
                    if b.rejected:
                        lost.add(i)
            for i, t in enumerate(last):
                ready[i].append(t)
            for i in lost:
                bad[i] += 1
        rows = []
        for i, e in enumerate(orders):
            xs = sorted(ready[i])
            late = sum(1 for x in xs if x > e["due"] + 1e-9) / n
            rows.append({"order": e["order"], "product": e["product"] or "", "lots": lots_of(e, plant), "due": e["due"], "p50": st.median(xs), "p90": xs[min(n - 1, int(.9 * n))], "late": late, "rejected": bad[i] / n,
                         "state": "on time" if late < .1 else "late" if late > .5 else "at risk"})
        out.append({"how": how, "name": PLANS[how], "late": sum(r["late"] for r in rows), "worst": max(0.0, max(r["p50"] - r["due"] for r in rows)), "rows": rows})
    few = min(p["late"] for p in out) + .5                         # the fewest late orders; among plans within half an order of that, the smallest worst delay
    best = min((k for k in range(len(out)) if out[k]["late"] <= few), key=lambda k: out[k]["worst"])
    return {"start": start, "n": n, "full": full, "plans": out, "best": best}


def when(h: float) -> str:
    return (EPOCH + dt.timedelta(hours=h)).strftime("%a %d %b %H:%M")


def render_html(r: Dict, title: str = "Which orders will be late (simulated)") -> str:
    a = r["plans"][0]
    color = {"on time": "#1b7a43", "at risk": "#8a6100", "late": "#b3261e"}
    cell = lambda x: f"<td style='color:{color[x['state']]}'><b>{x['state']}</b> ({x['late']:.0%})</td>"
    body = "".join(f"<tr><td>{H.escape(x['order'])}</td><td>{H.escape(x['product'])}</td><td>{x['lots']}</td><td>{when(x['due'])}</td><td>{when(x['p50'])}</td><td>{when(x['p90'])}</td>{''.join(cell(p['rows'][i]) for p in r['plans'])}</tr>" for i, x in enumerate(a["rows"]))
    count = lambda p, s: sum(1 for x in p["rows"] if x["state"] == s)
    say = lambda p: f"<li><b>{H.escape(p['name'])}</b>: {count(p, 'on time')} on time, {count(p, 'at risk')} at risk, {count(p, 'late')} late; the worst, {p['worst'] / 24:.1f} days late.{' <b>The best of them.</b>' if p is r['plans'][r['best']] else ''}</li>"
    lost = [x for x in a["rows"] if x["rejected"] >= .05]
    more = f"<p>Orders with a chance over 5% of a rejected lot, which would have to be made again: {H.escape(', '.join(x['order'] for x in lost))}.</p>" if lost else ""
    return f"""<!doctype html><html><head><meta charset=utf-8><title>{H.escape(title)}</title><style>body{{font:14px system-ui,sans-serif;margin:16px;max-width:1100px}}table{{border-collapse:collapse;width:100%}}th{{background:#0b1226;color:#fff;text-align:left;padding:5px 8px}}td{{padding:5px 8px;border-bottom:1px solid #dde3ea}}.n{{background:#fff4d6;border-left:4px solid #c98a00;padding:6px 10px;margin:8px 0}}</style></head><body><h2>{H.escape(title)}</h2>
<div class=n>From {when(r['start'])}, {r['n']} runs of each plan, with the plant {'already working at its usual rhythm' if r['full'] else 'empty at the start'}. A missing part or somebody ill is not in the simulation.</div>
<ul>{''.join(map(say, r['plans']))}</ul><table><tr><th>Order</th><th>Product</th><th>Lots</th><th>Due</th><th>Ready as listed (half of the runs)</th><th>9 of 10 runs</th>{''.join('<th>' + H.escape(p['name']) + '</th>' for p in r['plans'])}</tr>{body}</table>{more}</body></html>"""
