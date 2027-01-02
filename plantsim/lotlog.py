"""From a lot log to a plant: estimates the stages of a config from what a MES or a spreadsheet recorded, and says how well it fits.

    python3 -m plantsim.lotlog log.csv --out my_plant.json --check fit.html

`view3d/lotlog.js` is the same method for the 3D page; tests/engine.test.js compares them.
The log is a CSV or an .xlsx workbook with one row per lot and step. Columns (any order; `;`, `,` or tabs; English or Spanish names):
    lot (lote), stage (etapa, paso, operacion), start (inicio), end (fin)           required
    product (producto), resource (recurso, maquina)                                  optional
Times are ISO dates (2026-03-01T08:30), Spanish dates (01/03/2026 08:30), date and time in two columns, or plain hours. `start` and `end` are the start and end of
the work itself, after any changeover. `--log-csv` writes such a file from any plant, to try it with a known truth.

Consecutive rows of a lot in the same stage and resource are joined, so a log with the small operations of each station also works.

What it estimates, per stage:
  order        by the typical position in the route of the lots that visit it; stages that few lots visit become a hold with that share.
  hours, cv    mean and coefficient of variation of end - start. Breakdowns inside the recorded time cannot be told apart: they stay in it.
  servers      the number of resources named, or else the largest number of lots in work at the same time. Names that relieve each other (people in
               shifts: any stretch of consecutive lots has fewer names than the whole log) count as the lots that are in work at the same time.
  changeover   needs `resource`: the median gap between two lots of the same resource, after a change of product minus without it, counted from the
               moment both the resource and the lot were there. If every lot changes product, a fixed wait looks the same as a changeover.
  window       hours and days of the week with no start at all, if the log covers 3 weeks, the stage has at least 40 starts and there were lots
               waiting in those hours (otherwise it is only that nothing arrived then).
  entry        the hours when lots enter the plant, if there are daily spells much longer than the usual gap between two lots with none.
  wait         the time between steps is not turned into stages: the simulation has to produce it with its queues. Only when lots wait over 1 h
               although their resource had long been free is there a planned wait (quarantine, cooling), added as a stage. If there is always a
               queue, the sign is that lots do not start in the order they arrived. Needs `resource`.
  people       when lots stay half done while the plant is closed, the work needs people: their shifts go to `crews` and the hours count open time only.
  runs         lots of the same product that enter one after another.
Then plantsim.logtune runs the plant on the very lots of the log, tunes what the log does not show (queue rule, shared people, planned waits) on the first two
thirds of the lots, and compares the last third with the log (10 seeds). A gap means that something matters that the log
does not show: priorities, people, material, transport. It is a starting point to discuss with the plant, not a validated model.
"""
from __future__ import annotations

import argparse
import csv
import dataclasses
import datetime as dt
import html as H
import io
import json
import re
import statistics as st
import sys
import unicodedata
from collections import Counter, defaultdict
from typing import Dict, List, Optional

# Without accents, the best word first. A header counts if it is one of these words or contains one: "Fecha de inicio" is the start.
COLUMNS = {"lot": ("lot", "lote", "batch", "order", "orden", "case", "trace", "serie", "serial"), "stage": ("stage", "etapa", "paso", "operation", "operacion", "step", "fase", "station", "estacion", "activity", "actividad", "process", "proceso"),
           "start": ("start", "inicio", "comienzo"), "end": ("end", "fin", "final", "complete", "finish"), "product": ("product", "producto", "material", "sku", "articulo"),
           "resource": ("resource", "recurso", "maquina", "machine", "line", "linea", "equipo", "puesto", "worker", "operario", "operator", "operador")}
CLOCK = {"hora", "time"}                                           # "Hora de inicio" next to "Fecha de inicio": the date and the time are in two columns
NEEDED = ("lot", "stage", "start", "end")
POOR = "Poor fit: over 30% away from the log. Do not use this plant before finding out what is missing (rows, priorities, closed hours)."


class LogError(ValueError):
    """The log cannot be used; the text says which row or column."""


def _time(text: str) -> float:
    """Hours. Dates count from Monday 1 January 2024 at 0:00, so that hour 0 is a Monday as in the simulator."""
    t = text.strip()
    try:
        return float(t.replace(",", "."))
    except ValueError:
        pass
    m = re.match(r"(\d\d?)[/.-](\d\d?)[/.-](\d{4}|\d\d)(?= )", t)
    if m:                                                          # 01/03/2026, 1.3.26
        d, mo, y = m.groups()
        t = f"{int(y) + (2000 if len(y) == 2 else 0):04}-{int(mo):02}-{int(d):02}" + t[m.end():]
    for f in (None, "%Y-%m-%d %H:%M:%S", "%Y-%m-%d %H:%M"):       # strptime also takes 8:30
        try:
            d = dt.datetime.fromisoformat(t.replace("Z", "")) if f is None else dt.datetime.strptime(t, f)
            return (d.replace(tzinfo=None) - dt.datetime(2024, 1, 1)).total_seconds() / 3600.0
        except ValueError:
            continue
    raise LogError(f"{text!r} is not a time")


def _plain(text: str) -> str:
    """Lower case, no accents."""
    return "".join(c for c in unicodedata.normalize("NFD", text.strip().lower()) if not unicodedata.combining(c))


def _columns(header: List[str]) -> dict:
    """{field: column or None}; start and end may be a pair of columns (date, time)."""
    names = [_plain(h) for h in header]
    words = [set(re.split(r"[\W_]+", h)) for h in names]
    where = {}
    for k, alts in COLUMNS.items():
        found = next((names.index(a) for a in alts if a in names), None)
        if found is None:
            cols = [i for a in alts for i, w in enumerate(words) if a in w]
            found = cols[0] if cols else None
            if k in ("start", "end"):
                day, clock = [i for i in cols if not words[i] & CLOCK], [i for i in cols if words[i] & CLOCK]
                if day and clock:
                    found = (day[0], clock[0])
        where[k] = found
    return where


def _tables(path: str) -> List[List[List[str]]]:
    """The rows of a CSV, or of every sheet of an .xlsx workbook."""
    with open(path, "rb") as f:
        raw = f.read()
    if raw[:2] == b"PK":
        from .xlsx import read_sheets
        return read_sheets(raw)
    if raw[:4] == b"\xd0\xcf\x11\xe0":
        raise LogError("this is an old .xls workbook: save it as .xlsx or CSV")
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError:                                     # what Excel saves as plain CSV in Spanish Windows
        text = raw.decode("cp1252", errors="replace")
    head = "".join(text.split("\n", 15)[:15])                       # there may be a title above the header
    return [list(csv.reader(io.StringIO(text, newline=""), delimiter=max(",;\t", key=head.count)))]


def read_log(path: str, columns: Optional[dict] = None) -> List[dict]:
    """[{lot, stage, start, end, product, resource}] with times in hours. The header may be in any of the first 15 rows of any sheet.
    columns: {field: header} for headers that are not recognised, e.g. {"lot": "Trace_ID"}; the rest are found as usual."""
    tables = _tables(path)
    if columns:
        if set(columns) - set(COLUMNS):
            raise LogError(f"--columns accepts {', '.join(COLUMNS)}")
        named = {k: _plain(v) for k, v in columns.items()}
        for rows in tables:
            for n, r in enumerate(rows[:15]):
                heads = [_plain(h) for h in r]
                if all(v in heads for v in named.values()):
                    where = {**_columns(r), **{k: heads.index(v) for k, v in named.items()}}
                    if all(where[k] is not None for k in NEEDED):
                        return _events(rows[n + 1:], where, n + 2)
        raise LogError("no row has those column names and the rest of the needed ones: " + ", ".join(columns.values()))
    first = None
    for rows in tables:
        for n, r in enumerate(rows[:15]):
            where = _columns(r)
            first = first or where
            if all(where[k] is not None for k in NEEDED):
                return _events(rows[n + 1:], where, n + 2)
    k = next((k for k in NEEDED if (first or {}).get(k) is None), "lot")
    raise LogError(f"missing column {k!r} (accepted names: {', '.join(COLUMNS[k])})")


def _events(rows: List[List[str]], where: dict, line: int) -> List[dict]:
    out, seen = [], set()

    def get(r, k):
        c = where[k]
        if isinstance(c, tuple):                                   # date and time apart; some exports already put both in the first one
            day = r[c[0]].strip()
            return day if ":" in day else f"{day} {r[c[1]].strip()}"
        return r[c].strip() if c is not None else ""
    for n, r in enumerate(rows, line):
        if not any(c.strip() for c in r) or tuple(r) in seen:             # empty or repeated row
            continue
        seen.add(tuple(r))
        try:
            e = {"lot": get(r, "lot"), "stage": get(r, "stage"), "start": _time(get(r, "start")), "end": _time(get(r, "end")), "product": get(r, "product") or "A", "resource": get(r, "resource")}
        except (IndexError, LogError) as err:
            raise LogError(f"row {n}: {err if isinstance(err, LogError) else 'too few columns'}") from None
        if not e["lot"] or not e["stage"]:
            raise LogError(f"row {n}: lot and stage cannot be empty")
        if e["end"] < e["start"]:
            raise LogError(f"row {n}: it ends before it starts")
        out.append(e)
    if len({e["lot"] for e in out}) < 10:
        raise LogError("at least 10 lots are needed")
    return _joined(out)


def _joined(rows: List[dict]) -> List[dict]:
    """Consecutive rows of a lot in the same stage and resource (the small operations of one station) become one, from the first start to the last end."""
    last: Dict[str, dict] = {}
    out = []
    for e in sorted(rows, key=lambda e: (e["start"], e["end"])):
        p = last.get(e["lot"])
        if p is not None and p["stage"] == e["stage"] and p["resource"] == e["resource"]:
            p["end"] = max(p["end"], e["end"])
        else:
            last[e["lot"]] = e
            out.append(e)
    return out


def _q(xs, p):
    xs = sorted(xs)
    return xs[min(len(xs) - 1, int(p * len(xs)))]


def _planned(rows: List[dict], arrive: Dict[tuple, float], change: float) -> List[float]:
    """Waits of the lots whose resource had been free for over an hour, changeover aside: nobody was in front of them, so if they waited it was on
    purpose. In a plain queue these lots have just arrived and their wait is about zero."""
    out = []
    for a, b in _pairs(rows):
        t, c = arrive.get((b["lot"], b["stage"])), change if a["product"] != b["product"] else 0.0
        if t is not None and b["start"] - a["end"] > c + 1:
            out.append(max(0.0, b["start"] - t - c))
    return out


def _shuffled(rows: List[dict], arrive: Dict[tuple, float]) -> Optional[tuple]:
    """(mean, standard deviation) of a wait in front of a queue that never empties, or None. If lots do not start in the order they arrived, each one
    waited a different time before joining the queue. The queue changes slowly from one lot to the next; what is left around the moving median is that wait."""
    xs = sorted((e["start"], arrive[e["lot"], e["stage"]]) for e in rows if arrive.get((e["lot"], e["stage"]), float("inf")) <= e["start"])
    if len(xs) < 40 or sum(1 for a, b in zip(xs, xs[1:]) if b[1] < a[1] - .25) < .15 * len(xs):
        return None
    w = [s - a for s, a in xs]
    mid = [st.median(w[max(0, i - 4):i + 5]) for i in range(len(w))]
    return _q(mid, .05), st.pstdev([x - m for x, m in zip(w, mid)])


def _pairs(rows: List[dict]) -> List[tuple]:
    """Consecutive lots of the same named resource."""
    by = defaultdict(list)
    for e in rows:
        if e["resource"]:
            by[e["resource"]].append(e)
    return [p for xs in by.values() for xs in [sorted(xs, key=lambda e: e["start"])] for p in zip(xs, xs[1:])]


def _window(starts: List[float], waits: List[tuple]) -> tuple:
    """((open, close) or None, workdays). Only what no start contradicts and some waiting lot confirms. waits: (arrival, start) of each lot."""
    if len(starts) < 40 or max(starts) - min(starts) < 24 * 21:
        return None, 7
    days = Counter(int(t // 24) % 7 for t in starts)
    work = 7
    while work > 1 and not days.get(work - 1):
        work -= 1
    hours = {int(t % 24) for t in starts}
    a, b = min(hours), max(hours) + 1
    night = sum(1 for x, y in waits if int(y // 24) > int(x // 24) or y % 24 < a + 1 and x % 24 < a)
    weekend = sum(1 for x, y in waits if int(y // 168) > int(x // 168) or work <= int(x // 24) % 7)
    return ((float(a), float(b)) if b - a <= 20 and night >= 5 else None), work if weekend >= 2 else 7


def _open_hours(a: float, b: float, cal) -> float:
    from .model import _next_open, _open_until
    t, out = _next_open(a, cal), 0.0
    while t < b:
        end = min(_open_until(t, cal), b)
        out += end - t
        t = _next_open(max(end, t + 1e-6), cal)
    return out


def _paused(rows: List[dict]) -> Optional[tuple]:
    """((from, to), workdays, open hours of each row) when the work stops with the people: nothing starts or ends in the closed hours, some lots are left
    half done until the next shift, and without those hours the times are much more alike. None for a machine that goes on alone."""
    if len(rows) < 40 or max(e["end"] for e in rows) - min(e["start"] for e in rows) < 24 * 14:
        return None
    marks = [t for e in rows for t in (e["start"] + 1e-6, e["end"] - 1e-6)]
    days = {int(t // 24) % 7 for t in marks}
    work = 7
    while work > 1 and work - 1 not in days:
        work -= 1
    hours = [t % 24 for t in marks]
    a, b = int(min(hours)), int(max(hours)) + 1
    if b - a > 20:
        a, b = 0, 24
    if b - a == 24 and work == 7:
        return None
    from .model import _release_calendar
    cal = _release_calendar(argparse.Namespace(release={"window": [a, b], "workdays": work}))
    net = [_open_hours(e["start"], e["end"], cal) for e in rows]
    raw = [e["end"] - e["start"] for e in rows]
    if sum(1 for x, y in zip(raw, net) if x - y > 1) < 5 or st.pstdev(net) / max(st.mean(net), 1e-9) > .67 * st.pstdev(raw) / max(st.mean(raw), 1e-9):
        return None
    return (a, b), work, net


def _turns(rows: List[dict], names: int) -> int:
    """How many of the named resources take part in any stretch of consecutive lots. Machines side by side: all of them. People who relieve each other: fewer."""
    xs, k = [e["resource"] for e in sorted(rows, key=lambda e: e["start"])], 3 * names
    if names < 2 or len(xs) < 4 * k:
        return names
    return _q([len(set(xs[i:i + k])) for i in range(0, len(xs) - k + 1, k)], .5)


def _together(rows: List[dict]) -> int:
    """Lots in work at the same time, leaving out levels that hold for less than 2% of the working time (a few seconds of overlap at the hand-over)."""
    marks = sorted([(e["start"], 1) for e in rows] + [(e["end"], -1) for e in rows])
    at: Dict[int, float] = defaultdict(float)
    now, last = 0, marks[0][0]
    for t, d in marks:
        for level in range(1, now + 1):
            at[level] += t - last
        now, last = now + d, t
    return max([level for level, h in at.items() if h >= .02 * at[1]] or [1])


def _entry(starts: List[float]) -> Optional[dict]:
    """The hours when lots enter, as Plant.release, or None when they enter at any time. Only spells that are much longer than the usual gap between two
    lots, empty every day and where at least 8 lots were to be expected."""
    n = len(starts)
    if n < 60 or starts[-1] - starts[0] < 24 * 4:
        return None
    usual = st.median(b - a for a, b in zip(starts, starts[1:]))
    bins = Counter(int(t % 24 * 4) for t in starts)
    used = sorted(bins)
    gaps = [(a + 1, b) for a, b in zip(used, used[1:]) if b - a > 1] + [(used[-1] + 1, 96 + used[0])]      # quarters of an hour without any lot; the last one is the night
    shut = [(a, b) for a, b in gaps if (b - a) / 4 >= max(.5, 3 * usual) and n * (b - a) / 96 >= 8]
    if not shut:
        return None
    out: dict = {}
    night = next(((a, b) for a, b in shut if b >= 96), None)
    if night:
        out["window"] = [(night[1] - 96) / 4, night[0] / 4]
    breaks = [[a / 4, b / 4] for a, b in shut if b < 96]
    if breaks:
        out["breaks"] = breaks
    days = Counter(int(t // 24) % 7 for t in starts)
    work = 7
    while work > 1 and not days.get(work - 1):
        work -= 1
    if work < 7 and starts[-1] - starts[0] >= 24 * 13:
        out["workdays"] = work
    return out


def _changeover(rows: List[dict], arrive: Dict[tuple, float], window: bool) -> float:
    """Extra gap between two lots of a resource when the product changes. The gap counts from the moment both the resource and the lot were there.
    It cannot be longer than the quickest gaps with a change: what goes over that is waiting for something else."""
    quick = [b["start"] - a["end"] for a, b in _pairs(rows) if a["product"] != b["product"]]
    top = _q(quick, .1) if len(quick) >= 20 else float("inf")
    queued, rest, waits = ([], []), ([], []), ([], [])             # (same product, change)
    for a, b in _pairs(rows):
        t = arrive.get((b["lot"], b["stage"]))
        if t is None or window and a["end"] // 24 != b["start"] // 24:         # across a night: the gap is not a changeover
            continue
        k = a["product"] != b["product"]
        (queued if t <= a["end"] else rest)[k].append(b["start"] - max(t, a["end"]))
        if b["start"] - a["end"] > 1:
            waits[k].append(b["start"] - t)
    order = (queued, rest)                                         # better the lots that were already waiting...
    if len(queued[0]) >= 5 and _q(queued[0], .5) > .5:             # not even the same product follows on at once: a planned wait, so compare whole waits
        order = (waits, rest, queued)
    elif min(map(len, queued)) < 5 <= min(map(len, rest)):
        order = (rest, queued)
    for same, change in order:
        if len(change) >= 5 and (len(same) >= 5 or not window):
            return max(0.0, min(top, _q(change, .5) - (_q(same, .5) if len(same) >= 5 else 0.0)))
    return 0.0


PEOPLE = "People of "


def fit(rows: List[dict]) -> dict:
    """A plant config (dict) from the log."""
    lots = defaultdict(list)
    for e in rows:
        lots[e["lot"]].append(e)
    for xs in lots.values():
        xs.sort(key=lambda e: (e["start"], e["end"]))
    position, arrive = defaultdict(list), {}
    ends = Counter(xs[-1]["stage"] for xs in lots.values()).most_common(1)[0][0]
    begins = Counter(xs[0]["stage"] for xs in lots.values()).most_common(1)[0][0]
    whole = {k for k, xs in lots.items() if xs[0]["stage"] == begins and xs[-1]["stage"] == ends}      # the extract cuts lots at both ends
    if len(whole) < 10:
        raise LogError(f"fewer than 10 lots go from {begins!r} to {ends!r}: use a longer extract")
    for lot, xs in lots.items():
        for i, e in enumerate(xs):
            if lot in whole:
                position[e["stage"]].append(i / max(1, len(xs) - 1))
            if i:
                arrive[lot, e["stage"]] = xs[i - 1]["end"]
    order = sorted(position, key=lambda s: (st.mean(position[s]), s))
    first = sorted(xs[0]["start"] for xs in lots.values() if xs[0]["stage"] == begins)
    span = first[-1] - first[0]
    stages, notes, crews = [], [], {}
    for name in order:
        es = [e for e in rows if e["stage"] == name]
        stops = _paused(es)
        dur = stops[2] if stops else [e["end"] - e["start"] for e in es]
        mean, share = st.mean(dur), len({e["lot"] for e in es} & whole) / len(whole)
        cv = round(st.pstdev(dur) / mean, 3) if mean > 0 else 0.0
        window, days = _window([e["start"] for e in es], [(arrive[e["lot"], name], e["start"]) for e in es if (e["lot"], name) in arrive])
        if stops:
            window, days = None, 7
        res = {e["resource"] for e in es if e["resource"]}
        peak = now = 0
        for _, d in sorted([(e["start"], 1) for e in es] + [(e["end"], -1) for e in es]):
            now += d
            peak = max(peak, now)
        servers = max(1, len(res) or peak)
        turns = _turns(es, len(res)) if res else 0
        if res and turns < len(res):
            servers = max(1, turns, _together(es))
            notes.append(f"{name}: {len(res)} names that take turns, {servers} at a time. Counted as {servers}, not {len(res)}")
        change = _changeover(es, arrive, bool(window or stops))
        idle = _planned(es, arrive, change)
        if share >= .5 and not window and days == 7 and not stops:
            mixed = _shuffled(es, arrive)
            if len(idle) >= 15:
                if _q(idle, .1) > 1:
                    low, sd = st.median(idle), (_q(idle, .75) - _q(idle, .25)) / 1.35
                    stages.append({"name": f"Wait before {name}", "kind": "wait", "hours": round(low, 2), "cv": round(min(1.0, sd / low), 3), "_before": name})
                    notes.append(f"{name}: lots wait about {low:.1f} h even with a free resource, taken as a planned wait")
            elif mixed and mixed[0] > 1:
                stages.append({"name": f"Wait before {name}", "kind": "wait", "hours": round(mixed[0], 2), "cv": round(min(1.0, mixed[1] / mixed[0]), 3), "_before": name})
                notes.append(f"{name}: always with a queue, but lots do not start in the order they arrive. Taken as a wait of about {mixed[0]:.1f} h that changes from lot to lot; it could also be a priority rule")
        s = {"name": name, "kind": "process", "hours": round(mean, 5), "cv": cv}
        if share < .5:
            s.update(kind="hold", p=round(share, 3))
            notes.append(f"{name}: only {share:.0%} of the lots visit it, modelled as a hold")
        else:
            s["servers"] = servers
            if not res and servers > 12 and servers == peak:       # many lots at once and no resource named: time passes, nothing works on them
                s.update(kind="wait")
                s.pop("servers")
                notes.append(f"{name}: up to {servers} lots at the same time and no resource named, modelled as a wait")
            if change > .05:
                s["changeover"] = round(change, 2)
            visits = len(es) / len({e["lot"] for e in es})
            if visits > 1.02:
                s["retest_p"] = round(min(.5, 1 - 1 / visits), 3)
                notes.append(f"{name}: some lots repeat it, modelled as a retest chance")
        if stops and s["kind"] == "process":
            (a, b), work, _ = stops
            s["crew"] = PEOPLE + name
            crews[s["crew"]] = {"shifts": [[a, b, _together(es)]], "workdays": work}
            notes.append(f"{name}: lots stay half done while it is closed, so the work needs people. Hours counted from {a} to {b} h, {work} days a week, {_together(es)} at a time")
        if window:
            s["window"] = list(window)
        if days < 7:
            s["workdays"] = days
        stages.append(s)
    if not any(e["resource"] for e in rows):
        notes.append("The log names no resources: changeovers and planned waits cannot be told apart from queues, so there are none in the plant")
    count = Counter(xs[0]["product"] for xs in lots.values())
    low = min(count.values())
    products = [p for p, n in sorted(count.items(), key=lambda x: -x[1]) for _ in range(max(1, min(6, round(n / low))))]      # a product with twice the lots appears twice in the rotation
    begun = [xs[0]["product"] for xs in sorted((xs for xs in lots.values() if xs[0]["stage"] == begins), key=lambda xs: xs[0]["start"])]
    seen, usual = (sum(1 for a, b in zip(xs, xs[1:]) if a != b) / max(1, len(xs) - 1) for xs in (begun, products * 2))
    run = min(20, 60 // len(products), int(usual / seen + .5)) if seen else 1
    if run > 1:                                                    # lots of one product come one after another
        products = [p for p in products for _ in range(run)]
        notes.append(f"Lots of the same product enter one after another, about {run} times more than in a plain rotation")
    every = span / max(1, len(first) - 1)
    entry, pace = _entry(first), every
    if entry:                                                      # the pace counts open hours only
        from .model import _next_open, _open_until, _release_calendar
        cal, t, hours = _release_calendar(argparse.Namespace(release=entry)), first[0], 0.0
        while t < first[-1]:
            end = min(_open_until(t, cal), first[-1])
            hours += end - t
            t = _next_open(max(end, t + 1e-6), cal)
        pace = hours / max(1, len(first) - 1)
        spells = " and ".join(f"{a:g} to {b:g} h" for a, b in entry.get("breaks", []))
        notes.append("Lots only enter " + "; ".join(x for x in (f"from {entry['window'][0]:g} to {entry['window'][1]:g} h" if "window" in entry else "", f"not from {spells}" if spells else "", f"{entry['workdays']} days a week" if "workdays" in entry else "") if x))
        if "window" in entry:                                      # nobody starts anything outside those hours either: the machines close too, an hour later so that the last lots get through
            a, b, shut = *entry["window"], []
            for s in stages:
                hours = [e["start"] % 24 for e in rows if e["stage"] == s["name"]]
                if s["kind"] != "wait" and "window" not in s and "crew" not in s and hours and min(hours) >= a and max(hours) <= b + 1:
                    s["window"] = [a, min(24.0, b + 1)]
                    if "workdays" in entry and all(e["start"] // 24 % 7 < entry["workdays"] for e in rows if e["stage"] == s["name"]):
                        s["workdays"] = entry["workdays"]
                    shut.append(s["name"])
            if shut:
                notes.append(f"No work starts outside those hours in {'any stage' if len(shut) == len(stages) else ', '.join(shut)}: taken as closed from {min(24.0, b + 1):g} to {a:g} h")
    leads = [xs[-1]["end"] - xs[0]["start"] for xs in sorted((lots[k] for k in whole), key=lambda xs: xs[0]["start"])]
    third = len(leads) // 3
    if st.mean(leads[-third:]) > 1.5 * st.mean(leads[:third]):
        notes.append("The lead time grows along the log: the plant received more than it could make, so the comparison of lead times is not fair")
    return {"note": "Estimated from a lot log with plantsim.lotlog. A starting point, not a validated model.", "about": {"title": "Plant from a log", "es": {"title": "Planta desde un histórico"}},
            "stages": stages, "products": products, "release_every": round(max(pace, 1e-4), 5), **({"release": entry} if entry else {}), **({"crews": crews} if crews else {}), "_route": [begins, ends],
            "horizon": 336 if every < .2 else 1680 if every < 12 else 3360, "warmup": 168 if every < .2 else 336, "seed": 1, "_estimates": notes}      # a fast line needs fewer weeks


def compare(rows: List[dict], cfg: dict, n: int = 10) -> dict:
    """Throughput and lead time of the log against the simulated plant. Lead time: lots with the whole route that were not used to tune it."""
    from .logtune import check, plant_of
    from .model import simulate
    from .whatif import mean_ci
    lots = defaultdict(list)
    for e in rows:
        lots[e["lot"]].append(e)
    a, b = cfg["_route"]
    runs = sorted((min(e["start"] for e in xs), max(e["end"] for e in xs)) for xs in lots.values() if {a, b} <= {e["stage"] for e in xs})
    done = sorted({e["lot"]: e["end"] for e in sorted(rows, key=lambda e: e["end"]) if e["stage"] == b}.values())
    real = {"thr": (len(done) - 1) / max(done[-1] - done[0], 1e-9) * 168, "lots": len(lots), "whole": len(runs)}
    p = plant_of(cfg)
    rs = [simulate(dataclasses.replace(p, seed=i + 1)) for i in range(n)]
    last = check(rows, cfg, n)                                     # lead time: the last third of the lots, each one entering when it did
    real.update(lead=last["lead"], checked=last["lots"])
    lead, thr = last["sim"], [r.throughput_per_week for r in rs]
    gap = max(abs(st.mean(lead) / real["lead"] - 1) if real["lead"] else 0.0, abs(st.mean(thr) / real["thr"] - 1))
    return {"poor": gap > .3, "real": real, "lead": mean_ci(lead)[:3], "thr": mean_ci(thr)[:3], "n": n, "waits": last["waits"], "busiest": Counter(r.bottleneck for r in rs).most_common(1)[0][0]}


def unit(days: float) -> tuple:
    """(factor from days, name) to write a lead time of this size: days, hours or minutes."""
    return (1440, "minutes") if days < .1 else (24, "hours") if days < 1 else (1, "days")


def render_html(cfg: dict, c: dict) -> str:
    f, word = unit(c["real"]["lead"])
    cell = lambda real, sim: f"<td>{real:.2f}</td><td>{sim[0]:.2f} [{sim[1]:.2f}, {sim[2]:.2f}]</td><td>{100 * (sim[0] / real - 1):+.0f}%</td>" if real else "<td>-</td><td>-</td><td>-</td>"
    cols = ("kind", "servers", "hours", "cv", "changeover", "crew", "window", "workdays", "p", "retest_p")
    body = "".join(f"<tr><td>{H.escape(s['name'])}</td>" + "".join(f"<td>{H.escape(str(s.get(k, '')))}</td>" for k in cols) + "</tr>" for s in cfg["stages"])
    notes = "".join(f"<li>{H.escape(x)}</li>" for x in cfg.get("_estimates", []) + cfg.get("_tuned", [])) or "<li>None.</li>"
    poor = f"<div class='n bad'><b>{POOR}</b></div>" if c["poor"] else ""
    return f"""<!doctype html><html><head><meta charset=utf-8><title>Plant estimated from a log</title><style>body{{font:14px system-ui,sans-serif;margin:16px;max-width:1000px}}table{{border-collapse:collapse;width:100%}}th{{background:#0b1226;color:#fff;text-align:left;padding:5px 8px}}td{{padding:5px 8px;border-bottom:1px solid #dde3ea}}.n{{background:#fff4d6;border-left:4px solid #c98a00;padding:6px 10px;margin:8px 0}}.bad{{background:#fbe3e1;border-color:#b3261e}}</style></head><body><h2>Plant estimated from a log</h2>
<div class=n>Estimated from {c['real']['lots']} lots, {c['real']['whole']} of them with the whole route. A starting point to discuss, not a validated model: the log does not show priorities, people, material or transport.</div>{poor}
<table><tr><th></th><th>Log</th><th>Simulated ({c['n']} seeds, 95% interval; lead time of the {c['real']['checked']} lots that were not used to tune)</th><th>Gap</th></tr><tr><td>Lead time ({word})</td>{cell(f * c['real']['lead'], [f * x for x in c['lead']])}</tr><tr><td>Throughput (lots/week)</td>{cell(c['real']['thr'], c['thr'])}</tr></table>
<h3>Waits before each step (hours)</h3><table><tr><th>Step</th><th>Log</th><th>Simulated</th></tr>{''.join(f"<tr><td>{H.escape(k)}</td><td>{x:.1f}</td><td>{y:.1f}</td></tr>" for k, (x, y) in sorted(c['waits'].items(), key=lambda q: -q[1][0]))}</table>
<p>Busiest in the simulation: <b>{H.escape(c['busiest'])}</b>. One lot enters every {cfg['release_every']:g} h.</p>
<h3>Estimated stages</h3><table><tr><th>Stage</th>{''.join(f'<th>{k}</th>' for k in cols)}</tr>{body}</table><h3>Decisions taken</h3><ul>{notes}</ul></body></html>"""


def write_log(plant, res, path: str) -> int:
    """The other way round: the log that a MES would have kept of a simulated run (process stages and holds, after the warm-up)."""
    n = 0
    with open(path, "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(["lot", "product", "stage", "resource", "start", "end"])
        busy: Dict[int, list] = {}
        recs = sorted((s, e, b.id, k) for b in res.batches for (k, _a, s, e, _l) in b.trace if plant.stages[k].kind == "process" and not plant.stages[k].rack or plant.stages[k].kind == "hold" and e > s)
        product = {b.id: b.product for b in res.batches}
        base = dt.datetime(2024, 1, 1)
        for s, e, i, k in recs:
            sg, unit = plant.stages[k], ""
            if sg.kind == "process":
                free = busy.setdefault(k, [(-1.0, "")] * sg.servers)
                since = [t + (sg.changeover if p and p != product[i] else 0.0) for t, p in free]
                ready = [j for j, t in enumerate(since) if t <= s + 1e-6]
                j = min(ready or range(len(free)), key=lambda q: free[q][0])      # the trace has no unit: the one idle the longest, as both engines choose
                free[j] = (e, product[i])
                unit = f"{sg.name} {j + 1}"
            if s < plant.warmup or s > plant.horizon:
                continue
            w.writerow([f"L{i:05d}", product[i], sg.name, unit, (base + dt.timedelta(hours=s)).isoformat(timespec="seconds"), (base + dt.timedelta(hours=e)).isoformat(timespec="seconds")])
            n += 1
    return n


def main(argv: Optional[list] = None) -> int:
    ap = argparse.ArgumentParser(prog="plantsim.lotlog", description="Estimates a plant config from a lot log (CSV) and checks how well it fits.")
    ap.add_argument("log", help="CSV with lot, stage, start, end and, if possible, product and resource")
    ap.add_argument("--out", metavar="FILE", default="plant_from_log.json", help="config to write (default %(default)s)")
    ap.add_argument("--columns", metavar="LIST", help='names of your columns when they are not recognised, e.g. "lot=Trace_ID,stage=Station_number"')
    ap.add_argument("--check", metavar="FILE", help="HTML page that compares the simulated plant with the log")
    a = ap.parse_args(argv)
    from .logtune import tune
    try:
        pairs = [x.split("=", 1) for x in (a.columns or "").split(",") if x.strip()]
        if any(len(x) != 2 for x in pairs):
            raise LogError("--columns looks like lot=Trace_ID,stage=Station_number")
        rows = read_log(a.log, {k.strip(): v.strip() for k, v in pairs} or None)
        cfg = tune(rows, fit(rows))
        c = compare(rows, cfg)
    except (OSError, ValueError) as e:
        print(f"plantsim.lotlog: error: {e}", file=sys.stderr)
        return 2
    with open(a.out, "w", encoding="utf-8") as f:
        json.dump(cfg, f, indent=1, ensure_ascii=False)
    r = c["real"]
    print(f"{r['lots']} lots, {len(cfg['stages'])} stages written to {a.out}")
    k, word = unit(r["lead"])
    print(f"  lead time: log {k * r['lead']:.2f} {word}, simulated {k * c['lead'][0]:.2f} [{k * c['lead'][1]:.2f}, {k * c['lead'][2]:.2f}]")
    print(f"  throughput: log {r['thr']:.1f} lots/week, simulated {c['thr'][0]:.1f} [{c['thr'][1]:.1f}, {c['thr'][2]:.1f}]")
    for x in cfg["_estimates"] + cfg["_tuned"] + ([POOR] if c["poor"] else []):
        print("  " + x)
    if a.check:
        from .page import write
        write(a.check, render_html(cfg, c))
        print(f"check page written to {a.check}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
