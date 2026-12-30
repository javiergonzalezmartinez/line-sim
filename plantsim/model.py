"""Batch-flow simulation of a whole (fictitious) plant, from receipt to dispatch: pharma, automotive, food, home care or any other.

Generic public process knowledge only. Time is in hours from Monday 00:00.
Each batch visits the stages in order. A stage has N parallel resources. A resource can have a
working calendar (days/hours), changeover+cleaning time when the product changes, a chance of a
breakdown per batch, and a QC-style retest chance.

Two engines share the same stage semantics:
  * `simulate_fifo`: unlimited first-come first-served queues in front of every stage.
  * `simulate_des`: event-driven, needed for finite buffers with blocking, queue rules, CONWIP, preventive maintenance,
    per-product process times and synchronised random streams.
`simulate` picks the second one only when the plant uses one of those features.
"""
from __future__ import annotations

import heapq
import itertools
import math
import random
from dataclasses import dataclass, field
from typing import Dict, List, Optional


VEHICLES = ("forklift", "agv", "pipe", "conveyor")


@dataclass
class Stage:
    name: str
    kind: str                       # "process" | "move" | "wait" | "wave" | "hold"
    servers: int = 1
    hours: float = 0.0              # mean process time per batch (process/wait)
    cv: float = 0.1                 # variability of the process time (lognormal-ish via gamma)
    changeover: float = 0.0         # cleaning + changeover when product differs from the last one
    breakdown_p: float = 0.0        # probability of a breakdown during a batch
    repair: float = 0.0             # mean repair time (h)
    pm_every_h: Optional[float] = None   # preventive maintenance after this many run-hours (event-driven engine only)
    pm_hours: float = 0.0           # duration of one preventive maintenance (h)
    wear_per_100h: float = 0.0      # relative rise of breakdown_p per 100 run-hours since the last preventive maintenance (0 = constant, as before)
    window: Optional[tuple] = None  # (open_hour, close_hour) on working days, None = 24/7
    workdays: int = 7               # 5 = Monday-Friday only
    retest_p: float = 0.0           # probability that the step has to be repeated (e.g. OOS investigation)
    yield_mean: float = 0.0         # FME-022: mean yield per run (0 = yield not modelled); a run is drawn from a Beta distribution with this mean
    yield_cv: float = 0.02          # coefficient of variation of the yield draw
    yield_min: float = 0.0          # a run with yield below this threshold is repeated (rework) and counted in `low_yield`
    waves: Optional[List[float]] = None  # for kind "wave": hours of the day when a dispatch leaves
    loc: Optional[str] = None       # location id on the layout where the batch sits during this stage
    pool: Optional[str] = None      # shared resource pool (e.g. forklifts); stages with the same pool share servers
    p: float = 1.0                  # kind "hold": probability that a lot is held (e.g. a deviation investigation)
    reject_p: float = 0.0           # kind "hold": probability that a held lot is rejected (leaves the plant)
    buffer: Optional[int] = None    # max lots waiting in front of a process/move stage (None = unlimited). With a limit, a finished lot stays in its resource (blocked) until there is room
    capacity: Optional[int] = None  # kind "wait": max lots resting at once (e.g. quarantine rack positions). None = unlimited. A wait with a capacity is modelled as a process stage with that many resources (no changeover, no breakdowns)
    breaks: Optional[list] = None   # daily gaps [[from_hour, to_hour], ...] (lunch, shift handover): no NEW lot starts inside a gap; a lot already running is not interrupted
    stop: Optional[tuple] = None    # one-off stoppage (from_hour, hours) of the whole resource: no lot starts, and a lot inside waits until it is over (counted as repair)
    shortage_p: float = 0.0         # process stages: chance that the material for a lot is not there when its turn comes (the resource then waits, idle, not counted as working)
    shortage_hours: float = 0.0     # mean wait for the missing material (h)
    crew: Optional[str] = None      # name of the group of people that the step needs (see Plant.crews). They stay with the lot from start to end, changeover and repair included; off shift, the work waits
    crew_n: float = 1.0             # how many of them; 0.5 = one person looks after two machines
    events: Optional[list] = None   # signal/transaction templates for the event layer (used by the browser view)
    vehicle: Optional[str] = None   # kind "move": "forklift" (default), "agv", "pipe" or "conveyor". Pipes and conveyors keep their `hours`; the others take the time from the layout if `m_per_px` is set
    machine: Optional[str] = None   # drawing only: which machine the 3D view shows (press, weld, silo, mixer, filler...); None = guessed from the name
    load: Optional[str] = None      # drawing only: what a lot looks like from this stage on (pallet, cases, coil, rack, ibc, tank)
    rack: bool = field(default=False, repr=False)   # set by Plant: a "wait" stage with a `capacity`, simulated as a process stage. Not for configs


@dataclass
class Plant:
    stages: List[Stage]
    products: List[str]
    release_every: float            # hours between batch releases to the floor
    horizon: float = 24 * 7 * 12    # simulated hours
    warmup: float = 24 * 7 * 2
    seed: int = 1
    layout: Optional[list] = None   # [{id, name, x, y, w, h}] floor plan for the animated view
    m_per_px: float = 0.0           # >0: transport time of move stages = Manhattan distance on the layout / speed + handling
    speed_kmh: float = 6.0
    handling_min: float = 6.0
    dispatch: str = "fifo"            # queue rule of the event-driven engine: "fifo" or "same_product_first" (avoid changeovers)
    hours_factor: object = None       # {product: factor} multiplies the process time of process stages in the event-driven engine (placeholder values; lets SPT and CR differ from FIFO/EDD)
    sync_streams: bool = False        # one random stream per (lot, stage, purpose) so scenarios share draws (event-driven engine only)
    conwip: Optional[int] = None      # release control: at most this many lots in the plant at once; a new lot is admitted when one finishes (event-driven engine only)
    due_h: object = None              # due date = release + due_h (hours); a number for all products or {product: hours}. Placeholder values only
    about: Optional[dict] = None      # texts for the pages: title, lot (what one lot is), unit and units_per_lot, and the same in other languages, e.g. {"es": {..., "names": {...}}}
    fefo: Optional[dict] = None       # stock picking shown in the browser view: {"release": stage, "pick": stage, "shelf_days": [min, max], "item": text}
    release: Optional[dict] = None    # when lots may enter: {"window": [open, close], "workdays": 5, "breaks": [[from, to]]}. `release_every` then counts open hours only
    arrivals: Optional[list] = None   # an explicit list of lots instead of a fixed rhythm: [[hour, product], ...] or [[hour, product, due_hour], ...]
    crews: Optional[dict] = None      # people: {name: {"shifts": [[from, to, how many], ...], "workdays": 5}}. A shift may cross midnight ([22, 6, 2]). Event-driven engine only
    dispatch_max_wait_h: Optional[float] = None   # same_product_first: a lot that has waited longer than this goes first (guard against starvation)

    def __post_init__(self):
        if not self.stages or not self.products:
            raise ValueError("need stages and products")
        if self.warmup < 0 or self.horizon <= self.warmup:
            raise ValueError("horizon must be longer than warmup, and warmup must be >= 0")
        seen = set()
        for s in self.stages:
            if s.name in seen:                             # results, events and pages identify a stage by its name
                raise ValueError(f"stage names must be unique: {s.name!r} appears twice")
            seen.add(s.name)
        if self.dispatch not in ("fifo", "same_product_first", "edd", "spt", "cr"):
            raise ValueError("dispatch must be fifo, same_product_first, edd, spt or cr")
        if self.dispatch in ("edd", "cr") and self.due_h is None and not (self.arrivals and all(len(a) > 2 and a[2] is not None for a in self.arrivals)):
            raise ValueError("dispatch edd and cr need due_h, or a due hour in every arrival")
        if self.arrivals is not None:
            if not self.arrivals or any(a[0] < 0 for a in self.arrivals):
                raise ValueError("arrivals needs at least one lot, and hours >= 0")
            self.arrivals = sorted(([float(a[0]), str(a[1]), a[2] if len(a) > 2 else None] for a in self.arrivals), key=lambda a: a[0])
            self.products = list(dict.fromkeys([*self.products, *(a[1] for a in self.arrivals)]))
        if self.release is not None:
            if set(self.release) - {"window", "workdays", "breaks"}:
                raise ValueError("release accepts only window, workdays and breaks")
            cal = _release_calendar(self)
            if (cal.window and not 0 <= cal.window[0] < cal.window[1] <= 24) or not 1 <= cal.workdays <= 7 or any(not 0 <= a < b <= 24 for a, b in cal.breaks or []):
                raise ValueError("release: window and breaks must satisfy 0 <= from < to <= 24, and workdays 1..7")
        for name, c in (self.crews or {}).items():
            if not isinstance(c, dict) or not c.get("shifts") or any(len(x) != 3 or not (0 <= x[0] < 24 and 0 < x[1] <= 24 and x[0] != x[1] and x[2] >= 0) for x in c["shifts"]) or not 1 <= c.get("workdays", 7) <= 7:
                raise ValueError(f"crew {name}: needs shifts [[from, to, how many], ...] and workdays 1..7")
            if any(name in (s.name, s.pool) for s in self.stages):
                raise ValueError(f"crew {name}: a stage or pool already has that name")
        for s in self.stages:
            if s.crew is not None:
                if s.crew not in (self.crews or {}):
                    raise ValueError(f"{s.name}: crew {s.crew!r} is not in crews")
                if s.kind not in ("process", "move") or s.crew_n <= 0:
                    raise ValueError(f"{s.name}: a crew only applies to process and move stages, and crew_n must be > 0")
                if max(crew_size(self.crews[s.crew], 24 * d + x[0]) for d in range(7) for x in self.crews[s.crew]["shifts"]) < s.crew_n:
                    raise ValueError(f"{s.name}: it needs {s.crew_n:g} of {s.crew!r}, more than there are in any shift")
        for _s in self.stages:
            if _s.yield_min and not (0 < _s.yield_mean < 1 and 0 < _s.yield_min < 1):
                raise ValueError("yield_min needs 0 < yield_mean < 1 and 0 < yield_min < 1 (stage %s)" % _s.name)
        if self.conwip is not None and self.conwip < 1:
            raise ValueError("conwip must be >= 1")
        if self.hours_factor is not None and (any(p not in self.hours_factor for p in self.products) or any(v <= 0 for v in self.hours_factor.values())):
            raise ValueError("hours_factor must be > 0 and cover every product")
        if self.due_h is not None:
            dv = self.due_h.values() if isinstance(self.due_h, dict) else [self.due_h]
            if any(v <= 0 for v in dv) or (isinstance(self.due_h, dict) and any(p not in self.due_h for p in self.products)):
                raise ValueError("due_h must be > 0 (and cover every product when a dict)")
        if self.dispatch_max_wait_h is not None and self.dispatch_max_wait_h <= 0:
            raise ValueError("dispatch_max_wait_h must be > 0")
        if self.release_every <= 0:
            raise ValueError("release_every must be > 0")
        for s in self.stages:
            if s.capacity is not None and not s.rack:      # a stage already converted (dataclasses.replace, another seed) stays as it is
                if s.kind != "wait" or s.capacity < 1:
                    raise ValueError(f"{s.name}: capacity must be >= 1 and only applies to wait stages")
                s.kind, s.servers, s.rack = "process", s.capacity, True
            for f in ("breakdown_p", "p", "reject_p"):
                if not 0 <= getattr(s, f) <= 1:
                    raise ValueError(f"{s.name}: {f} must be 0..1")
            if not 0 <= s.retest_p < 1:
                raise ValueError(f"{s.name}: retest_p must be >= 0 and < 1 (at 1 the step would repeat forever)")
            for f in ("hours", "cv", "changeover", "repair", "pm_hours", "wear_per_100h"):
                if getattr(s, f) < 0:
                    raise ValueError(f"{s.name}: {f} must be >= 0")
            if not 1 <= s.workdays <= 7:
                raise ValueError(f"{s.name}: workdays must be 1..7")
            if s.window is not None and not 0 <= s.window[0] < s.window[1] <= 24:
                raise ValueError(f"{s.name}: window must satisfy 0 <= open < close <= 24")
            if not 0 <= s.shortage_p <= 1 or s.shortage_hours < 0 or (s.shortage_p > 0 and s.kind != "process"):
                raise ValueError(f"{s.name}: shortage_p must be 0..1, shortage_hours >= 0, and only applies to process stages")
            if s.servers < 1:
                raise ValueError(f"{s.name}: servers must be >= 1")
            if s.buffer is not None and (s.buffer < 0 or s.kind not in ("process", "move")):
                raise ValueError(f"{s.name}: buffer must be >= 0 and only applies to process/move stages")
            for a, b in (s.breaks or []):
                if not 0 <= a < b <= 24:
                    raise ValueError(f"{s.name}: each break must satisfy 0 <= from < to <= 24")
            if s.stop is not None and not (len(s.stop) == 2 and s.stop[0] >= 0 and s.stop[1] > 0 and s.kind in ("process", "move", "hold")):
                raise ValueError(f"{s.name}: stop must be [from_hour >= 0, hours > 0] and only applies to process, move and hold stages")
            if s.kind not in ("process", "move", "wait", "wave", "hold"):
                raise ValueError(f"{s.name}: unknown kind {s.kind}")
            if s.vehicle is not None and (s.kind != "move" or s.vehicle not in VEHICLES):
                raise ValueError(f"{s.name}: vehicle must be one of {', '.join(VEHICLES)} and only applies to move stages")
            if s.kind == "wave" and not s.waves:
                raise ValueError(f"{s.name}: wave stage needs waves")
        if self.fefo is not None and not {self.fefo.get("release"), self.fefo.get("pick")} <= seen:
            raise ValueError("fefo needs the names of two stages: release and pick")
        pools = {}
        for s in self.stages:
            if s.pool:
                if pools.setdefault(s.pool, s.servers) != s.servers:
                    raise ValueError(f"pool {s.pool}: all stages of a pool must declare the same servers")
        if self.layout is not None:
            ids = {l["id"] for l in self.layout}
            for i, s in enumerate(self.stages):
                if s.kind == "move":
                    if i == 0 or i == len(self.stages) - 1:
                        raise ValueError(f"{s.name}: a move cannot be the first or last stage")
                elif s.kind != "move" and s.loc not in ids:
                    raise ValueError(f"{s.name}: loc {s.loc!r} is not in the layout")
        self.resolve_moves()

    def factor(self, product) -> float:
        return 1.0 if self.hours_factor is None else self.hours_factor[product]

    def mean_hours(self, s: Stage, product) -> float:
        """Mean time of one lot of `product` at a stage: `hours_factor` scales process stages only, not moves or rack positions."""
        return s.hours * self.factor(product) if s.kind == "process" and not s.rack else s.hours

    def remaining_work(self, k, product) -> float:
        """Nominal process hours still to do from stage k on (process stages only; no queues, changeovers, moves or waits)."""
        return sum(self.mean_hours(s, product) for s in self.stages[k:] if s.kind == "process" and not s.rack)

    def due_date(self, b) -> float:
        if b.due is not None:
            return b.due
        d = self.due_h[b.product] if isinstance(self.due_h, dict) else self.due_h
        return b.released + d

    def resolve_moves(self):
        if not (self.layout and self.m_per_px > 0):
            return
        pos = {l['id']: (l['x'] + l['w'] / 2, l['y'] + l['h'] / 2) for l in self.layout}
        for i, s in enumerate(self.stages):
            if s.kind == 'move' and s.vehicle not in ("pipe", "conveyor"):
                a, b = pos[self.stages[i - 1].loc], pos[self.stages[i + 1].loc]
                metres = (abs(a[0] - b[0]) + abs(a[1] - b[1])) * self.m_per_px
                s.hours = (metres / (self.speed_kmh * 1000 / 60) + self.handling_min) / 60.0


@dataclass
class Batch:
    id: int
    product: str
    released: float
    done: Optional[float] = None
    entered: Optional[float] = None   # time the lot entered the plant (differs from `released` only with conwip)
    rejected: bool = False
    due: Optional[float] = None       # hour when it is due, for lots that come from `arrivals`
    waits: Dict[str, float] = field(default_factory=dict)
    away: Dict[int, float] = field(default_factory=dict)      # hours that a service waited because its people were off shift: {stage index: hours}
    # One record per visited stage: (stage index, arrive, start, end, leave). Both engines write the five fields.
    # `start` is after any changeover, maintenance or material wait; `leave` is later than `end` only when the next buffer was full.
    trace: list = field(default_factory=list)


@dataclass
class StageStat:
    name: str
    servers: int
    kind: str = "process"
    pool: Optional[str] = None
    busy: float = 0.0
    setup: float = 0.0
    repair: float = 0.0
    pm: float = 0.0
    wait: float = 0.0
    batches: int = 0
    max_queue_wait: float = 0.0
    blocked: float = 0.0           # resource-hours spent holding a finished lot because the next stage's buffer was full
    short_lots: int = 0            # lots that had to wait for material (inside the window)
    short_hours: float = 0.0       # resource-hours spent waiting for material (inside the window)
    max_queue: int = 0             # largest number of lots waiting in front of the stage (event-driven engine only)
    low_yield: int = 0             # runs below `yield_min` that started inside the window (FME-022)
    reruns: int = 0                # repeats of the step (retest_p) that started inside the window
    rerun_hours: float = 0.0       # resource-hours of those repeats inside the window


@dataclass
class Result:
    batches: List[Batch]
    stats: List[StageStat]
    window: float
    horizon: float
    crews: Dict[str, dict] = field(default_factory=dict)   # {name: {"used": person-hours, "there": person-hours}} inside the window

    @property
    def rejected(self) -> int:
        return sum(1 for b in self.batches if b.rejected and self.horizon - self.window <= b.done <= self.horizon)

    @property
    def finished(self) -> List[Batch]:
        return [b for b in self.batches if b.done is not None and not b.rejected]

    @property
    def throughput_per_week(self) -> float:
        n = sum(1 for b in self.finished if self.horizon - self.window <= b.done <= self.horizon)
        return n / (self.window / 168.0)

    @property
    def lead_times(self) -> List[float]:
        return [b.done - b.released for b in self.finished if self.horizon - self.window <= b.done <= self.horizon]

    @property
    def mean_lead_time_days(self) -> float:
        lt = self.lead_times
        return sum(lt) / len(lt) / 24.0 if lt else 0.0

    def utilisation(self, st: StageStat) -> dict:
        cap = st.servers * self.window
        return {"process": st.busy / cap, "setup": st.setup / cap, "repair": st.repair / cap}

    def pool_utilisation(self, plant: "Plant") -> dict:
        """Busy share of each shared pool (e.g. forklifts) over the window."""
        out = {}
        for name in {s.pool for s in plant.stages if s.pool}:
            sts = [(s, st) for s, st in zip(plant.stages, self.stats) if s.pool == name]
            n = sts[0][0].servers
            out[name] = sum(st.busy + st.repair for _, st in sts) / (n * self.window)
        return out

    def resource_loads(self) -> Dict[str, float]:
        """Occupied share (process + setup + repair) of every real resource: each process stage, each shared pool, each move stage of its own, each group of people.
        Holds, waits and waves only delay a lot and have no resource that could run out, so they are not listed."""
        out: Dict[str, float] = {}
        for st in self.stats:
            if st.kind in ("process", "move"):
                key = st.pool or st.name
                out[key] = out.get(key, 0.0) + sum(self.utilisation(st).values())
        for name, c in self.crews.items():
            out[name] = c["used"] / c["there"] if c["there"] else 0.0
        return out

    @property
    def bottleneck(self) -> str:
        """The resource with the highest occupied share. On a tie (e.g. two saturated stages at 100%) the first one in the flow."""
        loads = self.resource_loads()
        top = max(loads.values(), default=0.0)
        return next((name for name, v in loads.items() if v >= top - 1e-9), "")


def _yield_low(rng, s) -> bool:
    """FME-022: draw a yield from Beta(mean, cv) and say whether it is below the threshold. Needs 0 < yield_mean < 1 and a small enough cv."""
    if not s.yield_min or not s.yield_mean:
        return False
    m, cv = s.yield_mean, max(s.yield_cv, 1e-6)
    k = m * (1 - m) / (cv * m) ** 2 - 1.0
    if k <= 0:
        raise ValueError("yield_cv too large for this yield_mean")
    return rng.betavariate(m * k, (1 - m) * k) < s.yield_min


def _gamma(rng: random.Random, mean: float, cv: float) -> float:
    if mean <= 0:
        return 0.0
    if cv <= 0:
        return mean
    k = 1.0 / (cv * cv)
    return rng.gammavariate(k, mean / k)


def _next_open(t: float, s: Stage) -> float:
    """Earliest time >= t at which the stage may start a batch (calendar window, then daily break gaps)."""
    for _ in range(50):
        t = _next_window(t, s)
        moved = False
        for a, b in (s.breaks or []):
            h = t - int(t // 24) * 24
            if a <= h < b:
                t += b - h
                moved = True
        if s.stop and s.stop[0] <= t < s.stop[0] + s.stop[1]:
            t = s.stop[0] + s.stop[1]
            moved = True
        if not moved:
            return t
    return t


def _release_calendar(plant) -> Stage:
    """The hours when lots may enter, as a stage, to use the same calendar functions."""
    r = plant.release or {}
    return Stage("release", "process", window=tuple(r["window"]) if r.get("window") else None, workdays=r.get("workdays", 7), breaks=r.get("breaks"))


def _open_until(t: float, s: Stage) -> float:
    """End of the open spell that contains t."""
    if s.window is None and s.workdays >= 7 and not s.breaks:
        return float("inf")
    day = int(t // 24)
    h = t - day * 24
    return day * 24 + min([s.window[1] if s.window else 24.0] + [a for a, _ in s.breaks or [] if a > h])


def rhythm(plant, t: float = 0.0):
    """Hours when lots enter from hour t on, one every `release_every` open hours (endless)."""
    cal = _release_calendar(plant) if plant.release else None
    if cal:
        t = _next_open(t, cal)
    while True:
        yield t
        if cal is None:
            t += plant.release_every
            continue
        left = plant.release_every
        while True:
            end = _open_until(t, cal)
            if t + left < end:
                t += left
                break
            left -= end - t
            t = _next_open(end, cal)


def releases(plant) -> list:
    """[(hour, product, due hour or None)] of every lot that enters: the list in `arrivals`, or one lot every `release_every` open hours."""
    if plant.arrivals is not None:
        return [tuple(a) for a in plant.arrivals]
    return [(t, plant.products[i % len(plant.products)], None) for i, t in enumerate(itertools.takewhile(lambda t: t < plant.horizon, rhythm(plant)))]


def release_rate(plant) -> float:
    """Lots per hour that enter, on average over the week (or over the whole list, with `arrivals`)."""
    if plant.arrivals is not None:
        ts = [a[0] for a in plant.arrivals]
        return len(ts) / max(max(ts) - min(ts), 1.0)
    share = 1.0
    if plant.release:
        c = _release_calendar(plant)
        a, b = c.window or (0.0, 24.0)
        share = max(1e-9, b - a - sum(max(0.0, min(b, y) - max(a, x)) for x, y in c.breaks or [])) / 24 * c.workdays / 7
    return share / plant.release_every


def crew_size(c: dict, t: float) -> float:
    """People of a crew at work at hour t."""
    day = int(t // 24)
    h, days, n = t - day * 24, c.get("workdays", 7), 0
    for a, b, k in c["shifts"]:
        if a < b:
            n += k if a <= h < b and day % 7 < days else 0
        else:                                                      # over midnight: the early hours belong to the day before
            n += k if h >= a and day % 7 < days or h < b and (day - 1) % 7 < days else 0
    return n


def _next_shift(c: dict, t: float) -> float:
    """The next hour after t when a shift of the crew starts or ends."""
    day = int(t // 24)
    return min(x for d in range(day, day + 3) for a, b, _ in c["shifts"] for x in (d * 24 + a, d * 24 + b) if x > t + 1e-9)


def crew_hours(c: dict, w0: float, w1: float) -> float:
    """Person-hours that the crew is there between w0 and w1."""
    out = 0.0
    for d in range(int(w0 // 24) - 1, int(w1 // 24) + 1):
        if d % 7 < c.get("workdays", 7):
            for a, b, k in c["shifts"]:
                out += k * max(0.0, min(w1, d * 24 + b + (24 if b <= a else 0)) - max(w0, d * 24 + a))
    return out


def _crew_change(c: dict, need: float, t: float, there: bool) -> float:
    """The next hour from t on when there are (or stop being) `need` people of the crew at work; infinity when that does not change in two weeks."""
    end = t + 336
    while t < end:
        if (crew_size(c, t) >= need - 1e-9) == there:
            return t
        t = _next_shift(c, t)
    return math.inf


def _spans(s: Stage, kind: str, a: float, d: float, crew: Optional[dict] = None) -> list:
    """[(kind, from, to)] of d hours of work from a. A one-off stop that falls inside splits it and adds its hours, as repair.
    With people, the work waits while there are not enough of them on shift, and goes on where it was."""
    if crew:
        out, left, stop = [], d, s.stop
        while left > 1e-9:
            a = _crew_change(crew, s.crew_n, a, True)
            cut = stop[0] if stop and a <= stop[0] < a + left else math.inf
            b = min(a + left, _crew_change(crew, s.crew_n, a, False), cut)
            if b > a:
                out.append((kind, a, b))
                left -= b - a
                a = b
            if b == cut:
                out.append(("repair", cut, cut + stop[1]))
                a, stop = cut + stop[1], None
        return out
    if s.stop and a <= s.stop[0] < a + d:
        cut, h = s.stop
        return [(kind, a, cut), ("repair", cut, cut + h), (kind, cut + h, a + d + h)]
    return [(kind, a, a + d)]


def _next_window(t: float, s: Stage) -> float:
    if s.window is None and s.workdays >= 7:
        return t
    o, c = s.window if s.window else (0.0, 24.0)
    for _ in range(14):
        day = int(t // 24)
        h = t - day * 24
        if (day % 7) < s.workdays:
            if h < o:
                return day * 24 + o
            if h < c:
                return t
        t = (day + 1) * 24
    return t


def _next_wave(t: float, waves: List[float]) -> float:
    day = int(t // 24)
    for d in range(day, day + 8):
        for w in sorted(waves):
            if d * 24 + w >= t:
                return d * 24 + w
    return t


def simulate(plant: Plant) -> Result:
    """Run the plant with the engine its features need (see the module docstring)."""
    needs_des = (plant.dispatch != "fifo" or any(s.crew for s in plant.stages) or plant.hours_factor is not None or plant.conwip is not None or plant.sync_streams
                 or any(s.buffer is not None or s.pm_every_h for s in plant.stages))
    return simulate_des(plant) if needs_des else simulate_fifo(plant)


def simulate_fifo(plant: Plant) -> Result:
    rng = random.Random(plant.seed)
    keys = [s.pool or k for k, s in enumerate(plant.stages)]
    free = {key: [0.0] * plant.stages[keys.index(key)].servers for key in keys}
    last = {key: [None] * plant.stages[keys.index(key)].servers for key in keys}
    stats = [StageStat(s.name, s.servers, s.kind, s.pool) for s in plant.stages]
    w0, w1 = plant.warmup, plant.horizon
    batches: List[Batch] = []
    heap: list = []
    for t, product, due in releases(plant):
        batches.append(Batch(len(batches), product, t, due=due))
        heapq.heappush(heap, (t, len(batches) - 1, 0))

    def credit(kind: str, st: StageStat, a: float, b: float):
        a, b = max(a, w0), min(b, w1)
        if b > a:
            setattr(st, kind, getattr(st, kind) + (b - a))

    while heap:
        at, i, k = heapq.heappop(heap)
        b = batches[i]
        s, st = plant.stages[k], stats[k]
        if s.kind == "hold":
            if rng.random() >= s.p:                      # no deviation: the lot passes straight through
                if k + 1 < len(plant.stages):
                    heapq.heappush(heap, (at, i, k + 1))
                else:
                    b.done = at
                continue
            start = _next_open(at, s)
            wait = start - at
            end = start + _gamma(rng, s.hours, s.cv)
            pstart = start
            if rng.random() < s.reject_p:
                b.rejected = True
            b.waits[s.name] = wait
            b.trace.append((k, at, pstart, end, end))
            if w0 <= at < w1:
                st.wait += wait
                st.batches += 1
                st.max_queue_wait = max(st.max_queue_wait, wait)
                credit("busy", st, start, end)
            if b.rejected or k + 1 >= len(plant.stages):
                b.done = end
            else:
                heapq.heappush(heap, (end, i, k + 1))
            continue
        if s.kind == "wave":
            end = _next_wave(at, s.waves)
            wait = end - at
            pstart = at
        elif s.kind == "wait":
            end = at + _gamma(rng, s.hours, s.cv)
            wait = 0.0
            pstart = at
        else:
            key = keys[k]
            j = min(range(s.servers), key=lambda x: free[key][x])
            start = _next_open(max(at, free[key][j]), s)
            wait = start - at
            cur = start
            if last[key][j] is not None and last[key][j] != b.product and s.changeover > 0:
                for kind, x, y in _spans(s, "setup", cur, s.changeover):
                    credit(kind, st, x, y)
                    cur = y
            last[key][j] = b.product
            if s.shortage_p and rng.random() < s.shortage_p:
                m = _gamma(rng, s.shortage_hours, 0.5)
                if w0 <= cur < w1:
                    st.short_lots += 1
                    st.short_hours += m
                for kind, x, y in _spans(s, "short", cur, m):
                    if kind == "repair":
                        credit(kind, st, x, y)
                    cur = y
            pstart = cur
            dur = _gamma(rng, s.hours, s.cv)
            while True:
                for kind, x, y in _spans(s, "busy", cur, dur):
                    credit(kind, st, x, y)
                    cur = y
                if s.breakdown_p and rng.random() < s.breakdown_p:
                    r = _gamma(rng, s.repair, 0.5)
                    for kind, x, y in _spans(s, "repair", cur, r):
                        credit(kind, st, x, y)
                        cur = y
                low = _yield_low(rng, s)
                if low and w0 <= cur < w1:
                    st.low_yield += 1
                if low or (s.retest_p and rng.random() < s.retest_p):
                    dur = _gamma(rng, s.hours, s.cv)
                    if w0 <= cur < w1:
                        st.reruns += 1
                    st.rerun_hours += max(0.0, min(cur + dur, w1) - max(cur, w0))
                    continue
                break
            end = cur
            free[key][j] = end
        b.waits[s.name] = wait
        b.trace.append((k, at, pstart, end, end))
        if w0 <= at < w1:
            st.wait += wait
            st.batches += 1
            st.max_queue_wait = max(st.max_queue_wait, wait)
        if k + 1 < len(plant.stages):
            heapq.heappush(heap, (end, i, k + 1))
        else:
            b.done = end
    return Result(batches, stats, w1 - w0, w1)


def simulate_des(plant: Plant) -> Result:
    """Event-driven engine with finite buffers and blocking-after-service.

    `buffer` on a process/move stage = how many lots may wait in front of it (lots in service do not count).
    When the next stage is full, a finished lot stays in its resource (the resource is blocked) until a slot opens;
    blocked lots are released first-come first-served. Delay-only stages (wait without `capacity`, wave, hold) have no capacity.
    Same stage semantics as simulate_fifo (calendars, changeovers, breakdowns, retests, holds, shared pools)."""
    rng = random.Random(plant.seed)
    streams: Dict[tuple, random.Random] = {}

    def rs(i, k, tag):
        """Random stream for one purpose. With `sync_streams` each (lot, stage, purpose) has its own stream derived from the seed, so two scenarios
        that differ in something else still draw the same numbers for the same lot, stage and purpose (common random numbers)."""
        if not plant.sync_streams:
            return rng
        key = (i, k, tag)
        r = streams.get(key)
        if r is None:
            r = streams[key] = random.Random(f"{plant.seed}|{i}|{k}|{tag}")
        return r

    S, n = plant.stages, len(plant.stages)
    keys = [s.pool or str(k) for k, s in enumerate(S)]
    units: Dict[str, list] = {}
    for k, key in enumerate(keys):
        if S[k].kind in ("process", "move") and key not in units:
            units[key] = [{"state": "idle", "last": None, "batch": None, "free_at": 0.0, "k": None} for _ in range(S[k].servers)]
    served = {key: [k for k in range(n) if keys[k] == key and S[k].kind in ("process", "move")] for key in units}
    stats = [StageStat(s.name, s.servers, s.kind, s.pool) for s in S]
    w0, w1 = plant.warmup, plant.horizon
    batches: List[Batch] = []
    queue = [[] for _ in S]            # (enqueue time, batch id)
    blocked = [[] for _ in S]          # lots waiting to enter stage k: (since, batch id, unit or None, from stage or -1)
    heap: list = []
    seq = [0]
    cur_trace: Dict[int, list] = {}    # batch id -> open trace record [k, arrive, start, end, leave]

    def push(t, kind, *a):
        seq[0] += 1
        heapq.heappush(heap, (t, seq[0], kind, a))

    def credit(kind, k, a, b):
        a, b = max(a, w0), min(b, w1)
        if b > a:
            setattr(stats[k], kind, getattr(stats[k], kind) + (b - a))

    for t, product, due in releases(plant):
        batches.append(Batch(len(batches), product, t, due=due))
        push(t, "release", len(batches) - 1)
    # people: how many of each crew are busy, person-hours used in the window, and the next shift change already in the calendar
    crews = plant.crews or {}
    at_work, used, called = {c: 0.0 for c in crews}, {c: 0.0 for c in crews}, {}
    needs = {c: [key for key in units if any(S[k].crew == c for k in served[key])] for c in crews}

    def crew_ready(s, now):
        """Are there enough free people for this stage now? If not, look again at the next shift change."""
        if s.crew is None or crew_size(crews[s.crew], now) - at_work[s.crew] >= s.crew_n - 1e-9:
            return True
        if called.get(s.crew, -1.0) <= now:
            called[s.crew] = _next_shift(crews[s.crew], now)
            push(called[s.crew], "crew", s.crew)
        return False

    def call_crew(c, now):
        """People of crew c are free: they go to the lot that has waited longest, one at a time."""
        while True:
            best = None
            for key in needs[c]:
                if any(u["state"] == "idle" for u in units[key]):
                    for k in served[key]:
                        if queue[k] and S[k].crew == c and (best is None or (queue[k][0][0], k) < best[:2]) and _next_open(now, S[k]) <= now and crew_ready(S[k], now):
                            best = (queue[k][0][0], k, key)
            if best is None or not start_one(best[2], now):
                return

    def has_room(k, now):
        s = S[k]
        if s.buffer is None or s.kind not in ("process", "move"):
            return True
        if len(queue[k]) < s.buffer:
            return True
        return not queue[k] and any(u["state"] == "idle" for u in units[keys[k]]) and _next_open(now, s) <= now

    def enter(i, k, now):
        """Lot i arrives at stage k at `now` (room already checked)."""
        b, s = batches[i], S[k]
        rec = [k, now, now, now, now]
        b.trace.append(rec)
        cur_trace[i] = rec
        if s.kind in ("process", "move"):
            queue[k].append((now, i))
            stats[k].max_queue = max(stats[k].max_queue, len(queue[k]))
            dispatch(keys[k], now)
            return
        if s.kind == "hold":
            if rs(i, k, "hold_p").random() >= s.p:
                rec[2] = rec[3] = now
                push(now, "leave", i, k, None)
                return
            start = _next_open(now, s)
            end = start + _gamma(rs(i, k, "hold_h"), s.hours, s.cv)
            if rs(i, k, "reject").random() < s.reject_p:
                b.rejected = True
            b.waits[s.name] = start - now
            rec[2], rec[3] = start, end
            if w0 <= now < w1:
                stats[k].wait += start - now
                stats[k].batches += 1
                stats[k].max_queue_wait = max(stats[k].max_queue_wait, start - now)
                credit("busy", k, start, end)
            push(end, "leave", i, k, None)
            return
        if s.kind == "wave":
            end = _next_wave(now, s.waves)
            b.waits[s.name] = end - now
            rec[3] = end
        else:
            end = now + _gamma(rs(i, k, "delay"), s.hours, s.cv)
            b.waits[s.name] = 0.0
            rec[3] = end
        if w0 <= now < w1:
            stats[k].wait += end - now if s.kind == "wave" else 0.0
            stats[k].batches += 1
        push(end, "leave", i, k, None)

    def dispatch(key, now):
        while start_one(key, now):
            pass

    def start_one(key, now):
        """Starts one lot on a free unit of this resource. False when there is no lot, no unit or nobody to do it."""
        us = units[key]
        ks = served[key]
        idle = [u for u in us if u["state"] == "idle"]
        if not idle:
            return False
        cand, retry = [], None
        for k in ks:
            if queue[k]:
                op = _next_open(now, S[k])
                if op <= now:
                    if crew_ready(S[k], now):
                        cand.append((queue[k][0][0], k))
                else:
                    retry = op if retry is None else min(retry, op)
        if not cand:
            if retry is not None:
                push(retry, "open", key)
            return False
        _, k = min(cand)
        u = min(idle, key=lambda x: x["free_at"])        # the resource idle the longest (same choice as the FIFO engine)
        pos = 0
        old = queue[k][0][0]
        if plant.dispatch == "same_product_first" and u["last"] is not None and S[k].changeover > 0 \
                and not (plant.dispatch_max_wait_h is not None and now - old > plant.dispatch_max_wait_h):
            for j, (_t, bi) in enumerate(queue[k]):      # oldest waiting lot of the product this unit last made
                if batches[bi].product == u["last"]:
                    pos = j
                    break
        if plant.dispatch == "edd":                    # earliest due date first (Suri, UCSB notes: EDD minimises maximum lateness on one machine)
            pos = min(range(len(queue[k])), key=lambda j: (plant.due_date(batches[queue[k][j][1]]), queue[k][j][0]))
        elif plant.dispatch == "spt":                  # shortest processing time at this stage first
            pos = min(range(len(queue[k])), key=lambda j: (plant.mean_hours(S[k], batches[queue[k][j][1]].product), queue[k][j][0]))
        elif plant.dispatch == "cr":                   # smallest critical ratio first: (due - now) / remaining nominal work
            pos = min(range(len(queue[k])), key=lambda j: ((plant.due_date(batches[queue[k][j][1]]) - now) / max(plant.remaining_work(k, batches[queue[k][j][1]].product), 1e-9), queue[k][j][0]))
        _, i = queue[k].pop(pos)
        b, s = batches[i], S[k]
        rec = cur_trace[i]
        start = now
        wait = start - rec[1]
        cur = start
        team = crews[s.crew] if s.crew is not None else None

        def spans(kind, a, d):
            out = _spans(s, kind, a, d, team)
            if team:
                used[s.crew] += s.crew_n * sum(max(0.0, min(y, w1) - max(x, w0)) for _, x, y in out)
                worked[0] += sum(y - x for _, x, y in out)
            return out
        worked = [0.0]
        if s.pm_every_h and u.get("since_pm", 0.0) >= s.pm_every_h:
            for kind, x, y in spans("pm", cur, s.pm_hours):       # preventive maintenance before the next lot
                credit(kind, k, x, y)
                cur = y
            u["since_pm"] = 0.0
        if u["last"] is not None and u["last"] != b.product and s.changeover > 0:
            for kind, x, y in spans("setup", cur, s.changeover):
                credit(kind, k, x, y)
                cur = y
        u["last"] = b.product
        if s.shortage_p and rs(i, k, "shortage").random() < s.shortage_p:
            m = _gamma(rs(i, k, "shortage_h"), s.shortage_hours, 0.5)
            if w0 <= cur < w1:
                stats[k].short_lots += 1
                stats[k].short_hours += m
            for kind, x, y in spans("short", cur, m):
                if kind == "repair":
                    credit(kind, k, x, y)
                cur = y
        rec[2] = cur
        worked[0] = 0.0
        dur = _gamma(rs(i, k, "dur"), plant.mean_hours(s, b.product), s.cv)
        while True:
            for kind, x, y in spans("busy", cur, dur):
                credit(kind, k, x, y)
                cur = y
            u["since_pm"] = u.get("since_pm", 0.0) + dur
            if s.breakdown_p and rs(i, k, "breakdown").random() < min(1.0, s.breakdown_p * (1.0 + s.wear_per_100h * u["since_pm"] / 100.0)):
                r = _gamma(rs(i, k, "repair"), s.repair, 0.5)
                for kind, x, y in spans("repair", cur, r):
                    credit(kind, k, x, y)
                    cur = y
            low = _yield_low(rs(i, k, "yield"), s)
            if low and w0 <= cur < w1:
                stats[k].low_yield += 1
            if low or (s.retest_p and rs(i, k, "retest").random() < s.retest_p):
                dur = _gamma(rs(i, k, "dur"), plant.mean_hours(s, b.product), s.cv)
                if w0 <= cur < w1:
                    stats[k].reruns += 1
                stats[k].rerun_hours += max(0.0, min(cur + dur, w1) - max(cur, w0))
                continue
            break
        rec[3] = rec[4] = cur
        b.waits[s.name] = wait
        if w0 <= rec[1] < w1:
            stats[k].wait += wait
            stats[k].batches += 1
            stats[k].max_queue_wait = max(stats[k].max_queue_wait, wait)
        u["state"], u["batch"], u["k"] = "busy", i, k
        if s.crew is not None:
            at_work[s.crew] += s.crew_n
            b.away[k] = max(0.0, cur - rec[2] - worked[0])
        push(cur, "done", i, k, u)
        release_blocked(k, now)
        return True

    def release_blocked(k, now):
        """A slot in front of stage k may have opened: let waiting lots in, oldest first."""
        while blocked[k] and has_room(k, now):
            since, i, u, frm = blocked[k].pop(0)
            if u is not None:
                credit("blocked", frm, since, now)
                u["state"], u["batch"], u["free_at"] = "idle", None, now
            cur_trace[i][4] = now
            enter(i, k, now)
            if u is not None:
                dispatch(keys[frm], now)

    def advance(i, k, u, now):
        """Lot i has finished stage k (service or delay) at `now` and wants to go to k+1."""
        b = batches[i]
        if b.rejected or k + 1 >= n:
            b.done = now
            cur_trace[i][4] = now
            if u is not None:
                u["state"], u["batch"], u["free_at"] = "idle", None, now
                dispatch(keys[k], now)
            if plant.conwip is not None:                 # a card comes back: admit the oldest waiting lot
                inside[0] -= 1
                if card_wait:
                    inside[0] += 1
                    admit(card_wait.pop(0), now)
            return
        if has_room(k + 1, now) and not blocked[k + 1]:
            cur_trace[i][4] = now
            if u is not None:
                u["state"], u["batch"], u["free_at"] = "idle", None, now
            enter(i, k + 1, now)
            if u is not None:
                dispatch(keys[k], now)
        else:
            blocked[k + 1].append((now, i, u, k))
            if u is not None:
                u["state"] = "blocked"

    inside = [0]          # lots in the plant (conwip)
    card_wait: List[int] = []

    def admit(i, now):
        batches[i].entered = now
        if has_room(0, now) and not blocked[0]:
            enter(i, 0, now)
        else:
            cur_trace[i] = [0, now, now, now, now]
            blocked[0].append((now, i, None, -1))

    while heap:
        now, _, kind, a = heapq.heappop(heap)
        if kind == "release":
            i = a[0]
            if plant.conwip is not None and inside[0] >= plant.conwip:
                card_wait.append(i)                      # no card free: the order waits outside the plant
            else:
                inside[0] += 1
                admit(i, now)
        elif kind == "done":
            c = S[a[1]].crew
            if c is not None:
                at_work[c] -= S[a[1]].crew_n
            advance(a[0], a[1], a[2], now)
            if c is not None:
                call_crew(c, now)
        elif kind == "crew":
            call_crew(a[0], now)
        elif kind == "leave":
            advance(a[0], a[1], a[2], now)
        elif kind == "open":
            dispatch(a[0], now)
        # a freed queue slot or unit may let blocked lots in
        for k in range(n):
            if blocked[k]:
                release_blocked(k, now)
    return Result(batches, stats, w1 - w0, w1, {c: {"used": used[c], "there": crew_hours(crews[c], w0, w1)} for c in crews})
