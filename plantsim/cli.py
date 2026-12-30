"""Command line: python3 -m plantsim config.json [--some-output FILE ...]

Every output is one small function registered with @page (returns HTML) or @log (returns events, written as JSON lines).
The decorator holds the flag, its help text and its own options, so `--help`, the parser and the run order come from one list.
"""
from __future__ import annotations

import argparse
import dataclasses
import difflib
import json
import os
import sys
from functools import cached_property
from typing import Callable, List, NamedTuple, Sequence

from . import page as html_page
from .model import Plant, Stage, simulate


class UserError(Exception):
    """A mistake in the command or the config: shown as one line, without a traceback."""


# ---- config -------------------------------------------------------------------------------------------------------------

LAYERS = ("note", "handshake", "handling", "transport", "quality", "process_values", "energy", "economics")   # keys read by the layers, not by Plant
_PLANT = {f.name for f in dataclasses.fields(Plant)}
_STAGE = {f.name for f in dataclasses.fields(Stage)} - {"rack"}


def _hint(key, known) -> str:
    near = difflib.get_close_matches(key, sorted(known), 1)
    return f" (did you mean {near[0]!r}?)" if near else ""


def read_json(path: str) -> dict:
    try:
        with open(path, encoding="utf-8") as f:
            d = json.load(f)
    except OSError as e:
        raise UserError(f"cannot read {path}: {e.strerror}") from None
    except json.JSONDecodeError as e:
        raise UserError(f"{path} is not valid JSON: {e.msg}, line {e.lineno} column {e.colno}") from None
    if not isinstance(d, dict):
        raise UserError(f"{path} must hold a JSON object")
    return d


def load(path: str) -> Plant:
    d = read_json(path)
    for k in ("stages", "products", "release_every"):
        if k not in d:
            raise UserError(f"{path}: missing key {k!r}")
    for k in d:                                            # a typo here would otherwise be ignored in silence
        if k not in _PLANT and k not in LAYERS and not k.startswith("_"):
            print(f"warning: {path}: unknown key {k!r} is ignored{_hint(k, _PLANT | set(LAYERS))}", file=sys.stderr)
    stages = []
    for n, s in enumerate(d["stages"], 1):
        s = {k: v for k, v in s.items() if not k.startswith("_")}
        where = f"{path}: stage {n} ({s.get('name', 'no name')})"
        for k in s:
            if k not in _STAGE:
                raise UserError(f"{where}: unknown key {k!r}{_hint(k, _STAGE)}")
        for k in ("name", "kind"):
            if k not in s:
                raise UserError(f"{where}: missing key {k!r}")
        if s.get("window") is not None:
            s["window"] = tuple(s["window"])
        stages.append(Stage(**s))
    try:
        return Plant(stages=stages, **{k: v for k, v in d.items() if k in _PLANT and k != "stages"})
    except ValueError as e:
        raise UserError(f"{path}: {e}") from None


# ---- registry of outputs ------------------------------------------------------------------------------------------------

class Opt(NamedTuple):
    flag: str
    default: object
    help: str
    type: Callable = None


class Output(NamedTuple):
    flag: str
    help: str
    group: str
    opts: Sequence[Opt]
    run: Callable
    is_page: bool

    @property
    def dest(self) -> str:
        return self.flag[2:].replace("-", "_")


OUTPUTS: List[Output] = []
PLANT, LOGS, RUN, MANY, FME = "Plant views", "Event logs and exports", "Analysis of one run", "Experiments over several seeds", "Failure modes (FME)"
GROUPS = {PLANT: "interactive pages, one offline HTML file each",
          LOGS: "JSON or JSON lines files",
          RUN: "HTML pages from the run printed on screen",
          MANY: "HTML pages with 95%% confidence intervals; use --seeds to set the replications",
          FME: "HTML pages, one failure mode of spec/failures.json each; --seeds applies too"}


def page(flag, help, group, *opts):
    """Register a function(ctx, path) that returns the HTML of a page."""
    return lambda f: OUTPUTS.append(Output(flag, help, group, opts, f, True)) or f


def log(flag, help, *opts):
    """Register a function(ctx, path) that returns (events, summary); the events are written as JSON lines."""
    return lambda f: OUTPUTS.append(Output(flag, help, LOGS, opts, f, False)) or f


class Ctx:
    """What an output may need: the plant, its simulated run, the raw config and the parsed options."""

    def __init__(self, plant, args):
        self.plant, self.args, self.config, self.road = plant, args, args.config, None

    @cached_property
    def result(self):
        return simulate(self.plant)

    @cached_property
    def raw(self) -> dict:
        return read_json(self.config)

    def seeds(self, default: int, least: int = 2) -> int:
        n = default if self.args.seeds is None else self.args.seeds
        if n < least:
            raise UserError(f"--seeds must be at least {least} here")
        return n

    def numbers(self, dest: str, cast=float) -> list:
        try:
            out = [cast(x) for x in getattr(self.args, dest).split(",") if x.strip()]
        except ValueError:
            out = []
        if not out:
            raise UserError(f"--{dest.replace('_', '-')} needs comma-separated numbers")
        return out

    def stage(self, dest: str) -> str:
        """The stage chosen with an option; by default Coating (used in the examples) or else the busiest process stage."""
        names = [s.name for s in self.plant.stages if s.kind == "process" and not s.rack]
        want = getattr(self.args, dest)
        if want is None:
            loads = self.result.resource_loads()
            want = "Coating" if "Coating" in names else max(names, key=lambda n: loads.get(n, 0.0), default=None)
        if want not in names:
            raise UserError(f"--{dest.replace('_', '-')}: no process stage {want!r}; choose one of: {', '.join(names)}")
        return want


STAGE = "process stage (default: Coating, or the busiest one if the plant has no Coating)"


# ---- plant views --------------------------------------------------------------------------------------------------------

@page("--view", "animated 2D plant with live parameters", PLANT)
def _(c, path):
    from .view import render
    return render(c.plant, c.result)


@page("--view3d", "3D plant with a 2D plan button (page text in Spanish)", PLANT,
      Opt("--view3d-with", None, "more plants to choose from in the same page: config files, comma separated"))
def _(c, path):
    from .view3d import render
    more = [x.strip() for x in (c.args.view3d_with or "").split(",") if x.strip()]
    return render([c.plant] + [load(x) for x in more])


@page("--dashboard", "2D plant plus the digital-twin panel on the same clock", PLANT)
def _(c, path):
    from .dashboard import build
    return build(c.plant, c.raw)


# ---- event logs and exports ---------------------------------------------------------------------------------------------

@log("--events", "canonical event log of every lot")
def _(c, path):
    from .events import events
    return events(c.plant, c.result), ""


@log("--telemetry", "machine telemetry as sensor events")
def _(c, path):
    from .signals import telemetry
    return telemetry(c.plant, c.result), ""


@log("--handling", 'handling-unit and pallet events; config key "handling"')
def _(c, path):
    from .handling import handling, handling_kpis
    evs = handling(c.plant, c.result, c.raw.get("handling"))
    return evs, handling_kpis(evs)


@log("--transport", 'transport task events; config key "transport"')
def _(c, path):
    from .transport import transport, transport_kpis
    cfg = c.raw.get("transport")
    evs = transport(c.plant, c.result, cfg)
    return evs, transport_kpis(evs, cfg, c.plant.horizon)


@log("--quality", 'quality status events; config key "quality"')
def _(c, path):
    from .quality import quality, quality_kpis
    evs = quality(c.plant, c.result, c.raw.get("quality"))
    return evs, quality_kpis(evs, (c.raw.get("handling") or {}).get("hu_per_lot", 1))


@log("--messages", 'interface handshake messages; config key "handshake"')
def _(c, path):
    from .handshakes import message_kpis, messages
    evs = messages(c.plant, c.result, c.raw.get("handshake"))
    return evs, message_kpis(evs)


@log("--process-values", 'analog process values; config key "process_values"')
def _(c, path):
    from .processvalues import process_values, reduction
    cfg = c.raw.get("process_values") or {}
    evs = process_values(c.plant, c.result, cfg)
    return evs, reduction(c.plant, evs, cfg)


@log("--log-csv", "lot log as a MES would keep it (CSV), to try plantsim.lotlog")
def _(c, path):
    from .lotlog import write_log as write_csv
    print(f"{write_csv(c.plant, c.result, path)} rows written to {path}")


@log("--mqtt", "Sparkplug-style MQTT messages (a file, no broker)")
def _(c, path):
    from .mqttexport import sparkplug_messages
    from .signals import telemetry
    return sparkplug_messages(telemetry(c.plant, c.result)), ""


@log("--opcua-nodes", "OPC UA-style flat node list (JSON)")
def _(c, path):
    from .mqttexport import opcua_nodes
    from .signals import telemetry
    return opcua_nodes(telemetry(c.plant, c.result)), ""


# ---- analysis of one run ------------------------------------------------------------------------------------------------

@page("--kpis", "KPIs from the event log and the resource states", RUN)
def _(c, path):
    from .events import events
    from .kpis import kpis, render_html, resource_kpis
    from .signals import telemetry
    k = kpis(c.plant, events(c.plant, c.result), telemetry(c.plant, c.result))
    k["resources"] = resource_kpis(c.plant, c.result)
    return render_html(k)


@page("--flow-view", "heat map, material flow and Gantt of lots", RUN)
def _(c, path):
    from .flowviews import render_html
    return render_html(c.plant, c.result)


@page("--gantt-res-view", "finite-capacity Gantt by resource", RUN, Opt("--gantt-days", 14.0, "days to draw"))
def _(c, path):
    from .ganttcap import build, render_html
    return render_html(build(c.plant, c.result, c.args.gantt_days))


@page("--oee-view", "OEE decomposition per stage", RUN)
def _(c, path):
    from .oee import oee, render_html
    return render_html(oee(c.plant, c.result))


@page("--pareto-view", "Pareto of lost resource-hours by cause and stage", RUN)
def _(c, path):
    from .pareto import losses, render_html
    rows = losses(c.plant, c.result)
    print(f"Pareto: {len(rows)} causes")
    return render_html(rows)


@page("--bottleneck-view", "shifting bottleneck (active period method)", RUN)
def _(c, path):
    from .bottleneck import detect, render_html
    d = detect(c.plant, c.result)
    top = sorted(d["share"].items(), key=lambda x: -x[1])[:4]
    print(f"bottleneck: {d['shifts']} shifts; " + ", ".join(f"{k} {v:.0%}" for k, v in top))
    return render_html(d)


@page("--energy", 'energy per stage and lot; config key "energy" with placeholder kW', RUN)
def _(c, path):
    from .energy import energy, render_html
    e = energy(c.plant, c.result, c.raw.get("energy"))
    lot = "no lots" if e["kwh_per_lot"] is None else f"{e['kwh_per_lot']:,.0f} kWh per lot (placeholder kW)"
    print(f"energy: {e['total_kwh']:,.0f} kWh in window, {e['lots_finished']} lots finished, {lot}")
    return render_html(e)


@page("--handling-view", "handling units and pallets", RUN)
def _(c, path):
    from .handling import handling, render_html
    return render_html(handling(c.plant, c.result, c.raw.get("handling")))


@page("--transport-view", "forklift/AGV fleet sizing", RUN)
def _(c, path):
    from .transport import render_html
    return render_html(c.plant, c.result, c.raw.get("transport"))


@page("--quality-view", "quality holds and rejections", RUN)
def _(c, path):
    from .quality import quality, render_html
    return render_html(quality(c.plant, c.result, c.raw.get("quality")), (c.raw.get("handling") or {}).get("hu_per_lot", 1))


@page("--process-view", "chart of the first configured process value", RUN)
def _(c, path):
    from .processvalues import render_html
    cfg = c.raw.get("process_values") or {}
    stage = next((k for k in cfg if not k.startswith("_")), None)
    if stage is None:
        raise UserError('--process-view needs the config key "process_values" (see examples/dashboard_demo.json)')
    return render_html(c.plant, c.result, cfg, stage, next(iter(cfg[stage])))


@page("--mqtt-view", "summary of the MQTT and OPC UA-style export", RUN)
def _(c, path):
    from .mqttexport import opcua_nodes, render_html, sparkplug_messages
    from .signals import telemetry
    t = telemetry(c.plant, c.result)
    return render_html(sparkplug_messages(t), opcua_nodes(t))


# ---- experiments over several seeds -------------------------------------------------------------------------------------

@page("--whatif-view", "scenario A (config) against scenario B (--whatif)", MANY)
def _(c, path):
    from .whatif import compare, render_html
    if not c.args.whatif:
        raise UserError("--whatif-view needs --whatif with the config of scenario B")
    r = compare(c.plant, load(c.args.whatif), c.seeds(20))
    for k, v in r["metrics"].items():
        print(f"  {k:<28} A {v['A'][0]:9.3f}  B {v['B'][0]:9.3f}  B-A {v['diff'][0]:+9.3f} [{v['diff'][1]:+.3f}, {v['diff'][2]:+.3f}]  {'clear' if v['clear'] else 'not clear'}")
    return render_html(r, "main config", "scenario B", "", "", "What-if: " + os.path.basename(c.config) + " vs " + os.path.basename(c.args.whatif))


@page("--crn-view", "same seeds or not (common random numbers), with --whatif", MANY)
def _(c, path):
    from .crn import check, render_html
    b, n = load(c.args.whatif or c.config), c.seeds(10, least=3)
    plain = check(c.plant, b, n)
    sync = check(dataclasses.replace(c.plant, sync_streams=True), dataclasses.replace(b, sync_streams=True), n)
    num = lambda x: x if x is None else round(x, 2)
    for k, v in sync["metrics"].items():
        print(f"  [sync] {k:<30} rho {num(v['rho'])}  ratio {num(v['ratio'])}")
    for k, v in plain["metrics"].items():
        print(f"  {k:<30} rho {num(v['rho'])}  paired {v['paired']:.3f}  other-seeds {v['indep']:.3f}")
    return render_html(plain, sync)


@page("--warmup-view", "warm-up check (Welch)", MANY, Opt("--welch-window", 7, "half-width of the moving average, in days"))
def _(c, path):
    from .warmup import analyse, render_html
    w = analyse(c.plant, max(c.seeds(10), 5), c.args.welch_window)
    print(f"warm-up check: configured day {w['warmup_day']:.0f}; WIP settles day {w['wip']['settles']}, finished/day settles day {w['done']['settles']}")
    return render_html(w)


@page("--reps-view", "how many replications (confidence interval method)", MANY,
      Opt("--precision", 0.05, "target relative half-width of the interval"), Opt("--max-reps", 40, "largest number of replications tried"))
def _(c, path):
    from .replications import render_html, run
    if c.args.max_reps < 5:
        raise UserError("--max-reps must be at least 5")
    r = run(c.plant, c.args.max_reps, c.args.precision)
    for m in r["measures"]:
        print(f"  {m['name']:<30} first n {m['first']}  stable from {m['stable']}")
    return render_html(r)


@page("--levers-view", "what to improve first: every single improvement, ranked", MANY)
def _(c, path):
    from .levers import render_html, run
    r = run(c.plant, c.seeds(10))
    for x in r["rows"][:5]:
        print(f"  {x['label']:<60} lead time {x['lead']['diff']:+.2f} d{'' if x['lead']['clear'] else ' (not clear)'}  throughput {x['thr']['diff']:+.2f}/week{'' if x['thr']['clear'] else ' (not clear)'}")
    return render_html(r)


def _road(c):
    from .levers import roadmap
    if c.road:                                             # both pages asked for at once: one calculation
        return c.road
    if not 1 <= c.args.roadmap_steps <= 10:
        raise UserError("--roadmap-steps must be between 1 and 10")
    try:
        r = roadmap(c.plant, c.seeds(8), c.args.roadmap_steps, {"add"} if c.args.no_buy else (), c.raw.get("economics"))
    except ValueError as e:
        raise UserError(str(e)) from None
    for i, s in enumerate(r["steps"]):
        print(f"  {i}. {s['label']:<60} {s['lead']:.2f} days  {s['thr']:.1f} lots/week")
    c.road = r
    return r


@page("--roadmap-view", "road map: the best improvement, then the next best one with it in place, and so on", MANY,
      Opt("--roadmap-steps", 5, "how many improvements at most"), Opt("--no-buy", False, "without adding machines or vehicles"))
def _(c, path):
    from .levers import render_roadmap
    return render_roadmap(_road(c))


@page("--combine-view", "the best combination of improvements: finds changes that only help together", MANY,
      Opt("--combine-max", 3, "how many improvements at most"), Opt("--budget", None, "only sets that cost this or less (needs economics.costs in the config)", float))
def _(c, path):
    from .levers import combine, render_combine
    if not 1 <= c.args.combine_max <= 5:
        raise UserError("--combine-max must be between 1 and 5")
    try:
        r = combine(c.plant, c.args.combine_max, c.seeds(12), {"add"} if c.args.no_buy else (), c.raw.get("economics"), c.args.budget)
    except ValueError as e:
        raise UserError(str(e)) from None
    print(f"  as it is: {r['lead']:.2f} days; {r['tried']} sets tried")
    for x in r["best"]:
        print(f"  {x['lead']:.2f} days  {' + '.join(i['label'] for i in x['items'])}{'  (together they help more than one by one)' if x['together'] else ''}")
    return render_combine(r)


@page("--capacity-view", "how many lots a week the plant can take, and the lead time on the way to that limit", MANY)
def _(c, path):
    from .limits import capacity, render_capacity
    r = capacity(c.plant, c.seeds(8))
    print(f"  takes about {r['max']:.1f} good lots a week; now {r['now']:.1f} enter ({100 * r['now'] / r['max']:.0f}%); busiest near the limit: {r['busiest']}")
    return render_capacity(r)


@page("--stop-view", "which resource hurts most if it stops: extra lots inside, delay and time to recover", MANY,
      Opt("--stop-hours", 24.0, "how long it is stopped (h)"))
def _(c, path):
    from .limits import render_stops, stops
    if not 0 < c.args.stop_hours <= 336:
        raise UserError("--stop-hours must be over 0 and at most 336")
    r = stops(c.plant, c.args.stop_hours, c.seeds(8))
    for x in r["rows"][:5]:
        print(f"  {x['name']:<40} +{x['peak']:.1f} lots  {x['delay_h']:.0f} h late  " + ("hardly noticeable" if not x["peak"] else "does not recover in the run" if x["back_h"] is None else f"back to normal {x['back_h'] / 24:.1f} days after the restart"))
    return render_stops(r)


@page("--orders-view", "which orders will be late, as listed, with the earliest due date first and with the same product together", MANY,
      Opt("--orders", "", "list of orders, CSV or .xlsx: order, due and, if wanted, product, lots or units, release"),
      Opt("--orders-start", "", 'when they start to enter, "2027-01-11 06:00" (default: now)'), Opt("--orders-empty", False, "the plant starts empty instead of working at its usual rhythm"))
def _(c, path):
    import datetime
    from .lotlog import _time
    from .orders import forecast, read_orders, render_html
    if not c.args.orders:
        raise UserError("--orders-view needs --orders FILE")
    try:
        start = _time(c.args.orders_start or datetime.datetime.now().strftime("%Y-%m-%d %H:%M"))
        r = forecast(c.plant, read_orders(c.args.orders), start, c.seeds(20), not c.args.orders_empty)
    except (OSError, ValueError) as e:
        raise UserError(f"--orders: {e}") from None
    for p in r["plans"]:
        n = [sum(1 for x in p["rows"] if x["state"] == s) for s in ("on time", "at risk", "late")]
        print(f"  {p['name']:<28} {n[0]} on time, {n[1]} at risk, {n[2]} late; the worst {p['worst'] / 24:.1f} days late")
    return render_html(r)


@page("--report", "executive report in Spanish: what limits the plant, where the lead time goes, road map and assumptions", MANY)
def _(c, path):
    from .report import render_html
    return render_html(c.plant, _road(c))


@page("--sens-view", "one-at-a-time sensitivity (tornado)", MANY, Opt("--sens-pct", 0.2, "relative change low/high, 0.2 = -20%% and +20%%"))
def _(c, path):
    from .sensitivity import render_html, run
    r = run(c.plant, c.args.sens_pct, c.seeds(10))
    top = sorted(r["rows"], key=lambda x: -x["thr"]["range"])[:3]
    print("sensitivity: top throughput inputs: " + "; ".join(f"{x['label']} ({x['thr']['range']:.2f})" for x in top))
    return render_html(r)


@page("--rules-sweep", "queue rules FIFO, EDD, SPT and CR (config key due_h)", MANY)
def _(c, path):
    from .rulesweep import render_html, sweep
    if c.plant.due_h is None:
        raise UserError("--rules-sweep needs due_h in the config (see examples/rules.json)")
    rows = sweep(c.plant, c.seeds(10))
    for r in rows:
        print(f"  {r['name']:<5} tardy {r['tardy'][0]:.1%}  mean tardiness {r['mt'][0]:6.0f} h  max lateness {r['ml'][0]:6.0f} h  throughput {r['thr'][0]:.2f}")
    return render_html(rows)


@page("--dispatch-sweep", "starvation guard of the same-product-first rule", MANY, Opt("--guards", "24,72,168", "guard values in hours"))
def _(c, path):
    from .dispatchsweep import render_html, sweep
    rows = sweep(c.plant, [None] + c.numbers("guards"), c.seeds(10))
    for r in rows:
        print(f"  {r['name']:<14} setup {r['setup'][0]:8.0f} h  longest wait {r['wait'][0]:6.0f} h  throughput {r['thr'][0]:.2f}")
    return render_html(rows)


@page("--conwip-sweep", "CONWIP: throughput and lead time against the lots allowed inside", MANY, Opt("--cards", "2,3,4,5,6,8,12", "card counts"))
def _(c, path):
    from .conwipsweep import render_html, sweep
    rows = sweep(c.plant, [None] + c.numbers("cards", int), c.seeds(8))
    for r in rows:
        print(f"  cards {str(r['cards']):>5}  throughput {r['thr'][0]:.2f}/week  inside {r['ins'][0] if r['ins'] else float('nan'):6.1f} d  lead {r['lt'][0]:6.1f} d")
    return render_html(rows)


@page("--pm-sweep", "preventive maintenance interval", MANY, Opt("--pm-intervals", "25,50,100,150,300,600", "intervals in run-hours"))
def _(c, path):
    from .pmsweep import render_html, sweep
    rows = sweep(c.plant, [None] + c.numbers("pm_intervals"), c.seeds(8))
    for r in rows:
        print(f"  PM every {str(r['iv']):>6}  throughput {r['thr'][0]:.2f}/week  repair {r['rep'][0]:.0f} h  pm {r['pm'][0]:.0f} h")
    return render_html(rows)


@page("--rework-view", "repeat probability of one stage", MANY,
      Opt("--rework-stage", None, STAGE), Opt("--rework-probs", "0,0.05,0.1,0.2,0.3,0.4", "values of retest_p"))
def _(c, path):
    from .rework import render_html, sweep
    stage = c.stage("rework_stage")
    rows = sweep(c.plant, stage, c.numbers("rework_probs"), c.seeds(8))
    for r in rows:
        print(f"  retest_p {r['p']:.2f}  repeats {r['reruns'][0]:.1f}  share {r['share'][0] * 100:.1f}%  throughput {r['thr'][0]:.2f}/week  lead {r['lt'][0]:.1f} d")
    return render_html(rows, stage)


@page("--calibrate-view", "calibration of one process time against a synthetic truth", MANY,
      Opt("--calibrate-stage", None, STAGE), Opt("--calibrate-truth", None, "hidden true mean process time in hours (required)", float))
def _(c, path):
    from .calibrate import calibrate, render_html
    if c.args.calibrate_truth is None:
        raise UserError("--calibrate-view needs --calibrate-truth")
    stage = c.stage("calibrate_stage")
    h = next(s.hours for s in c.plant.stages if s.name == stage)
    r = calibrate(c.plant, stage, c.args.calibrate_truth, max(h - 3, h * 0.1), h + 3)
    print(f"calibration: stage {r['stage']} start {r['start']:.2f} h, truth {r['truth']:.2f} h, fitted {r['fitted']:.2f} h (error {r['error']:+.2f})")
    return render_html(r)


@page("--calib2-view", "calibration of two process times at once (identifiability)", MANY,
      Opt("--calib2-stages", None, "two process stages, comma separated (default: Coating and Granulation + drying, or the two busiest)", str))
def _(c, path):
    from .multicalib import render_html, run
    hours = {s.name: s.hours for s in c.plant.stages if s.kind == "process" and not s.rack}
    if c.args.calib2_stages:
        pair = [x.strip() for x in c.args.calib2_stages.split(",")]
    else:
        loads = c.result.resource_loads()
        pair = ["Coating", "Granulation + drying"]
        if not set(pair) <= set(hours):
            pair = sorted(hours, key=lambda n: -loads.get(n, 0.0))[:2]
    if len(pair) != 2 or not set(pair) <= set(hours):
        raise UserError(f"--calib2-stages needs two of: {', '.join(hours)}")
    a, b = pair
    r = run(c.plant, a, b, (hours[a], hours[b]), 0.4, 7, c.seeds(5))
    print(f"  set 1 best {r['l1_best'][0]:.1f} / {r['l1_best'][1]:.1f} h, near cells {r['l1_near']}/49; set 2 best {r['l2_best'][0]:.1f} / {r['l2_best'][1]:.1f} h, near cells {r['l2_near']}/49; truth {hours[a]} / {hours[b]}")
    return render_html(r)


@page("--little-view", "Little's law check", MANY)
def _(c, path):
    from .little import check, render_html
    rows = check(c.plant, c.seeds(8))
    for r in rows:
        print(f"  L {r['L']:.2f}  lambda*W {r['lamW']:.2f}  gap {r['gap'] * 100:+.1f}%")
    return render_html(rows, c.config)


# ---- failure modes ------------------------------------------------------------------------------------------------------

@page("--scan-view", "FME-001 wrong handling unit scanned", FME, Opt("--scan-probs", "0.005,0.01,0.03,0.1", "error probabilities per scan"),
      Opt("--scan-detect", 1.0, "chance that a wrong scan is detected"), Opt("--scan-moves", 4, "scans per lot"), Opt("--scan-rescan-min", 2.0, "minutes per rescan"))
def _(c, path):
    from .hushscan import render_html, sweep
    a, n = c.args, c.seeds(8)
    k = (a.scan_detect, a.scan_moves, a.scan_rescan_min, n)
    return render_html(sweep(c.plant, c.numbers("scan_probs"), *k), *k)


@page("--dupid-view", "FME-002 duplicate handling-unit identifier", FME, Opt("--dupid-digits", "4,5,6,7,8", "identifier lengths"), Opt("--dupid-hu", 4, "handling units per lot"))
def _(c, path):
    from .dupid import render_html, sweep
    n = c.seeds(20)
    return render_html(sweep(c.plant, c.numbers("dupid_digits", int), c.args.dupid_hu, n), c.args.dupid_hu, n, 40)


@page("--stock-view", "FME-003 logical stock against physical (cycle count)", FME, Opt("--stock-days", "1,3,7,14,30", "days between counts"),
      Opt("--stock-e", 0.05, "chance of an error per posting"), Opt("--stock-postings", 6, "postings per lot"), Opt("--stock-delta", 5.0, "size of one error"))
def _(c, path):
    from .stockcount import render_html, sweep
    a, n = c.args, c.seeds(8)
    k = (a.stock_e, a.stock_postings, a.stock_delta, n)
    return render_html(sweep(c.plant, c.numbers("stock_days"), *k), *k)


@page("--negstock-view", "FME-004 negative available quantity (race)", FME, Opt("--negstock-gaps", "0,1,5,15,60", "minutes between check and posting"),
      Opt("--negstock-q", 10.0, "units each lot consumes"), Opt("--negstock-cover", 0.9, "weekly replenishment over mean weekly demand"))
def _(c, path):
    from .negstock import render_html, sweep
    k = (c.args.negstock_q, c.args.negstock_cover, c.seeds(20))
    return render_html(sweep(c.plant, c.numbers("negstock_gaps"), *k), *k)


@page("--expiry-view", "FME-006 hold-time guard before a stage", FME, Opt("--expiry-limits", "12,24,48,72,120", "limits in hours"))
def _(c, path):
    from .expiry import render_html, sweep
    n = c.seeds(8)
    rows = sweep(c.plant, c.numbers("expiry_limits"), n)
    for r in rows:
        print(f"  limit {r['limit']:g} h  lots over {r['share'][0] * 100:.1f}%")
    return render_html(rows, n)


@page("--presence-view", "FME-007 source presence missing", FME, Opt("--presence-probs", "0.005,0.01,0.03,0.1", "fault probabilities per pick"),
      Opt("--presence-absent", 0.3, "share of faults where the load is really absent"), Opt("--presence-retries", 3, "retries"),
      Opt("--presence-trip", 6.0, "minutes per retry"), Opt("--presence-rec", 15.0, "minutes to reconcile"))
def _(c, path):
    from .presence import render_html, sweep
    a = c.args
    k = (a.presence_absent, a.presence_retries, a.presence_trip, a.presence_rec, c.seeds(20))
    return render_html(sweep(c.plant, c.numbers("presence_probs"), *k), *k)


@page("--seq-view", "FME-012 out-of-order messages (sequence buffer)", FME, Opt("--seq-timeouts", "0,1,2,5,10", "buffer timeouts in seconds"),
      Opt("--seq-messages", 8, "messages per lot"), Opt("--seq-gap", 2.0, "seconds between messages"), Opt("--seq-delay", 1.5, "mean delay in seconds"))
def _(c, path):
    from .seqbuffer import render_html, sweep
    k = (c.args.seq_messages, c.args.seq_gap, c.args.seq_delay, c.seeds(20))
    return render_html(sweep(c.plant, c.numbers("seq_timeouts"), *k), *k)


@page("--clock-view", "FME-015 clock skew (sync interval)", FME, Opt("--clock-sync", "1,4,12,24,168", "hours between syncs"),
      Opt("--clock-ppm", 50.0, "drift in parts per million"), Opt("--clock-theta", 1.0, "tolerance in seconds"), Opt("--clock-gap", 1.0, "seconds between related events"))
def _(c, path):
    from .clockskew import render_html, sweep
    k = (c.args.clock_ppm, c.args.clock_theta, c.args.clock_gap, c.seeds(20))
    return render_html(sweep(c.plant, c.numbers("clock_sync"), *k), *k)


@page("--scale-view", "FME-018 unstable scale (stability criterion)", FME, Opt("--scale-tols", "0.25,0.5,1,2,5", "tolerances"),
      Opt("--scale-offset", 20.0, "initial offset"), Opt("--scale-tau", 4.0, "settling time constant in seconds"), Opt("--scale-sigma", 0.5, "noise"),
      Opt("--scale-dt", 0.5, "seconds between readings"), Opt("--scale-weighings", 6, "weighings per lot"))
def _(c, path):
    from .scalesettle import render_html, sweep
    a = c.args
    k = (a.scale_offset, a.scale_tau, a.scale_sigma, a.scale_dt, a.scale_weighings, c.seeds(20))
    return render_html(sweep(c.plant, c.numbers("scale_tols"), *k), *k)


@page("--caldue-view", "FME-019 calibration overdue", FME, Opt("--caldue-late", "0,2,5,10,20", "mean days late"), Opt("--caldue-interval", 90.0, "calibration interval in days"))
def _(c, path):
    from .calibdue import render_html, sweep
    n = c.seeds(8)
    rows = sweep(c.plant, c.numbers("caldue_late"), c.args.caldue_interval, n)
    for r in rows:
        print(f"  late {r['late']:g} d  at risk {r['share'][0] * 100:.1f}% (formula {r['th'] * 100:.1f}%)")
    return render_html(rows, c.args.caldue_interval, n)


@page("--interlock-view", "FME-021 phase interlock trip (hold or abort)", FME, Opt("--interlock-rates", "0.001,0.003,0.01,0.03,0.1", "trips per run-hour"),
      Opt("--interlock-hold", 2.0, "hours of a hold"))
def _(c, path):
    from .interlock import render_html, sweep
    k = (c.args.interlock_hold, c.seeds(20))
    return render_html(sweep(c.plant, c.numbers("interlock_rates"), *k), *k)


@page("--yield-view", "FME-022 yield below threshold", FME, Opt("--yield-stage", None, STAGE), Opt("--yield-mean", 0.97, "mean yield"),
      Opt("--yield-cv", 0.02, "variation of the yield"), Opt("--yield-thresholds", "0.9,0.93,0.95,0.96,0.97", "thresholds"))
def _(c, path):
    from .yieldsweep import render_html, sweep
    a, stage = c.args, c.stage("yield_stage")
    rows = sweep(c.plant, stage, a.yield_mean, a.yield_cv, c.numbers("yield_thresholds"), c.seeds(8))
    for r in rows:
        print(f"  threshold {r['th']:.2f}  low-yield runs {r['low'][0]:.1f}  throughput {r['thr'][0]:.2f}/week  lead {r['lt'][0]:.1f} d")
    return render_html(rows, stage, a.yield_mean, a.yield_cv)


@page("--auth-view", "FME-023 unauthorized operation (authority check)", FME, Opt("--auth-probs", "0.005,0.02,0.05,0.1,0.2", "attempt probabilities per operation"),
      Opt("--auth-cover", 0.95, "share of operations with the check"), Opt("--auth-ops", 6, "operations per lot"), Opt("--auth-review-min", 60.0, "minutes per alert review"))
def _(c, path):
    from .authcheck import render_html, sweep
    k = (c.args.auth_cover, c.args.auth_ops, c.args.auth_review_min, c.seeds(20))
    return render_html(sweep(c.plant, c.numbers("auth_probs"), *k), *k)


@page("--entry-view", "FME-024 manual entry error (second check)", FME, Opt("--entry-probs", "0.001,0.003,0.01,0.03", "error probabilities per entry"),
      Opt("--entry-detect", 0.9, "chance that the second check finds an error"), Opt("--entry-count", 6, "entries per lot"), Opt("--entry-fix-min", 5.0, "minutes per correction"))
def _(c, path):
    from .entryerr import render_html, sweep
    k = (c.args.entry_detect, c.args.entry_count, c.args.entry_fix_min, c.seeds(8))
    rows = sweep(c.plant, c.numbers("entry_probs"), *k)
    for r in rows:
        print(f"  p {r['p']:.4f}  wrong/1000 lots no check {r['no'][0]:.1f} (formula {r['no_th']:.1f}), with check {r['chk'][0]:.1f} (formula {r['chk_th']:.1f})")
    return render_html(rows, *k)


@page("--qual-view", "FME-025 task by an unqualified person (qualified pool)", FME, Opt("--qual-pool", "1,2,3,4", "qualified people"), Opt("--qual-hours", 16.0, "hours per task"))
def _(c, path):
    from .qualpool import render_html, sweep
    k = (c.args.qual_hours, c.seeds(20))
    return render_html(sweep(c.plant, c.numbers("qual_pool", int), *k), *k)


@page("--printer-view", "FME-026 label printer downtime", FME, Opt("--printer-mttr", "0.5,1,2,4,8", "mean repair hours"), Opt("--printer-mtbf", 100.0, "mean hours between failures"))
def _(c, path):
    from .printer import render_html, sweep
    n = c.seeds(8)
    rows = sweep(c.plant, c.numbers("printer_mttr"), c.args.printer_mtbf, n)
    for r in rows:
        print(f"  mttr {r['mttr']:g} h  delayed {r['share'][0] * 100:.1f}% (P(down) {r['p_down'] * 100:.1f}%)  mean delay {r['mean'][0]:.2f} h (formula {r['mean_th']:.2f})")
    return render_html(rows, c.args.printer_mtbf, n)


@page("--label-view", "FME-027 wrong label association (verification scan)", FME, Opt("--label-detect", "0,0.5,0.9,0.99", "detection chances of a scan"),
      Opt("--label-p", 0.02, "chance of a wrong label"), Opt("--label-scans", 1, "scans per label"), Opt("--label-reissue-h", 2.0, "hours to reissue"))
def _(c, path):
    from .labelmis import render_html, sweep
    k = (c.args.label_p, c.args.label_scans, c.args.label_reissue_h, c.seeds(8))
    return render_html(sweep(c.plant, c.numbers("label_detect"), *k), *k)


@page("--audit-view", "FME-029 audit write failure (fail closed)", FME, Opt("--audit-minutes", "30,60,240,480,1440", "minutes of an outage"), Opt("--audit-mutations", 3, "audited changes per lot"))
def _(c, path):
    from .auditfail import render_html, sweep
    k = (c.args.audit_mutations, c.seeds(20))
    return render_html(sweep(c.plant, c.numbers("audit_minutes"), *k), *k)


@page("--backup-view", "FME-030 backup and restore tests", FME, Opt("--backup-tests", "1,7,30,90,180", "days between restore tests"), Opt("--backup-every", 24.0, "hours between backups"),
      Opt("--backup-fault-per-day", 1.0 / 90.0, "backup faults per day"), Opt("--backup-remediation", 12.0, "hours to repair the backup"))
def _(c, path):
    from .backuptest import render_html, sweep
    k = (c.args.backup_every, c.args.backup_fault_per_day, c.args.backup_remediation, c.seeds(20))
    return render_html(sweep(c.plant, c.numbers("backup_tests"), *k), *k)


# ---- run ----------------------------------------------------------------------------------------------------------------

def parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(prog="plantsim", usage="plantsim config.json [--seeds N] [--OUTPUT FILE ...]", description="Simulates a fictitious plant from a JSON config and prints a summary. Each option below writes one file.",
                                 epilog="Example: python3 -m plantsim examples/pharma_flow.json --view plant.html --kpis kpis.html")
    ap.add_argument("config", help="plant config (JSON), for example examples/pharma_flow.json")
    ap.add_argument("--seeds", type=int, metavar="N", help="replications for the experiments and failure modes (default: 5 to 20, set by each one)")
    ap.add_argument("--whatif", metavar="CONFIG_B", help="config of scenario B, compared with the main config")
    for title, text in GROUPS.items():
        g = ap.add_argument_group(title, text)
        for o in OUTPUTS:
            if o.group != title:
                continue
            g.add_argument(o.flag, metavar="FILE", help=o.help)
            for x in o.opts:
                shown = "" if x.default is None else f" (default {x.default:.4g})" if isinstance(x.default, float) else f" (default {x.default})"
                if isinstance(x.default, bool):
                    g.add_argument(x.flag, action="store_true", help="    " + x.help)
                    continue
                g.add_argument(x.flag, default=x.default, type=x.type or (str if x.default is None else type(x.default)), metavar="X", help="    " + x.help + shown)
    return ap


def summary(plant: Plant, r) -> None:
    print(f"throughput {r.throughput_per_week:.2f} batches/week, mean lead time {r.mean_lead_time_days:.1f} days, busiest: {r.bottleneck}, rejected lots in window: {r.rejected}")
    for st, sg in zip(r.stats, plant.stages):
        if sg.kind == "hold":
            continue
        u, n = r.utilisation(st), max(st.batches, 1)
        print(f"  {st.name:<28} proc {u['process']:5.0%} setup {u['setup']:5.0%} repair {u['repair']:5.0%}  mean wait {st.wait / n:6.1f} h" + (f"  material waits {st.short_lots} lots, {st.short_hours:.0f} h" if st.short_lots else ""))
    for name, u in sorted(r.pool_utilisation(plant).items()):
        print(f"  pool {name}: busy {u:.0%}")


def write_log(flag: str, path: str, evs: list) -> None:
    from . import events, mqttexport
    folder = os.path.dirname(path)
    if folder:
        os.makedirs(folder, exist_ok=True)
    if flag == "--opcua-nodes":                            # a node list, not a stream: one JSON array
        with open(path, "w", encoding="utf-8") as f:
            json.dump(evs, f, indent=1)
    else:
        (mqttexport if flag == "--mqtt" else events).write_jsonl(evs, path)


def main(argv=None) -> int:
    ap = parser()
    a = ap.parse_args(argv)
    try:
        c = Ctx(load(a.config), a)
        summary(c.plant, c.result)
        if a.whatif and not a.whatif_view and not a.crn_view:
            a.whatif_view = "whatif.html"
        for o in OUTPUTS:
            path = getattr(a, o.dest)
            if not path:
                continue
            made = o.run(c, path)
            if made is None:
                continue                                   # the function wrote its own file
            if o.is_page:
                html_page.write(path, made)
                print(f"{o.flag[2:]} page written to {path}")
            else:
                evs, note = made
                write_log(o.flag, path, evs)
                print(f"{len(evs)} {o.flag[2:]} records written to {path}" + (f"; {note}" if note else ""))
    except UserError as e:
        print(f"plantsim: error: {e}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
