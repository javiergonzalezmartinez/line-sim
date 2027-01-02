"""Second step of plantsim.lotlog: runs the plant on the very lots of the log and tries what the log cannot tell, until the waits look alike.

    replay   the lots enter when they did, with their product, and not at an even pace. Lots that were already inside when the log begins enter before it.
    try      one thing at a time, keeping what comes closer: the order of the queues (first come, or the same product first), people shared between steps
             or not, and the length of the planned waits. Hours, machines and changeovers are measured in the log and are not touched.
    score    how far the waits in front of each step, and the mean and the spread of the lead time, are from the log, in lead times. Only with the first
             two thirds of the lots.
    check    the last third, which was not used to choose, with other seeds. That is the gap that is reported.
`view3d/logtune.js` is the same method for the 3D page.
"""
from __future__ import annotations

import copy
import dataclasses
import math
import statistics as st
from collections import defaultdict
from typing import Dict, List

GAIN = .01                                                         # a change has to bring the plant this much closer, or the simpler one stays
SHARED, WAIT = "Shared people", "Wait before "


def plant_of(cfg: dict, **more):
    from .model import Plant, Stage
    keep = {f.name for f in dataclasses.fields(Stage)}
    top = ("products", "release_every", "release", "horizon", "warmup", "seed", "dispatch", "crews")
    return Plant(**{**{k: copy.deepcopy(cfg[k]) for k in top if k in cfg}, "stages": [Stage(**{k: (tuple(v) if k == "window" else v) for k, v in s.items() if k in keep}) for s in cfg["stages"]], **more})


class Replay:
    def __init__(self, rows: List[dict], cfg: dict):
        a, b = cfg["_route"]
        self.rows = rows
        self.lots: Dict[str, list] = defaultdict(list)
        for e in rows:
            self.lots[e["lot"]].append(e)
        for xs in self.lots.values():
            xs.sort(key=lambda e: (e["start"], e["end"]))
        whole = [k for k, xs in self.lots.items() if xs[0]["stage"] == a and xs[-1]["stage"] == b]
        since = defaultdict(list)
        for k in whole:
            for e in self.lots[k]:
                since[e["stage"]].append(e["start"] - self.lots[k][0]["start"])
        usual = {s: st.median(xs) for s, xs in since.items()}
        enter = sorted((xs[0]["start"] - usual.get(xs[0]["stage"], 0.0), k) for k, xs in self.lots.items())
        self.shift = 168 * math.ceil(-enter[0][0] / 168)           # whole weeks: the calendar is kept
        self.ids = [k for _, k in enter]
        self.arrivals = [[t + self.shift, self.lots[k][0]["product"]] for t, k in enter]
        self.names = {e["stage"] for e in rows}
        whole.sort(key=lambda k: self.lots[k][0]["start"])
        cut = len(whole) // 10
        mid = whole[cut:len(whole) - cut] or whole                 # the first tenth still feels how the log begins; the last one only has the quick lots
        k = len(mid) * 2 // 3
        self.learn, self.test = set(mid[:k]), set(mid[k:])
        self.real = {part: self._look({k: [(e["stage"], e["start"], e["end"]) for e in self.lots[k]] for k in part_of}) for part, part_of in (("learn", self.learn), ("test", self.test))}

    @staticmethod
    def _look(runs: Dict[str, list]) -> dict:
        waits = defaultdict(float)
        for xs in runs.values():
            for p, e in zip(xs, xs[1:]):
                waits[e[0]] += e[1] - p[2]
        leads = [xs[-1][2] - xs[0][1] for xs in runs.values()]
        return {"lead": st.mean(leads), "sd": st.pstdev(leads), "waits": {k: v / len(runs) for k, v in waits.items()}}

    def run(self, cfg: dict, seed: int) -> Dict[str, dict]:
        """What the log would show of the simulated lots: the same lots, the same steps."""
        from .model import simulate
        last = self.arrivals[-1][0]
        r = simulate(plant_of(cfg, arrivals=self.arrivals, release=None, warmup=0.0, horizon=last + 168, seed=seed))
        names, runs = [s["name"] for s in cfg["stages"]], {}
        for lot, b in zip(self.ids, r.batches):
            runs[lot] = [(names[k], s, e) for k, _a, s, e, _l in b.trace if names[k] in self.names and (e > s or cfg["stages"][k]["kind"] != "hold")]
        return {part: self._look({k: runs[k] for k in lots}) for part, lots in (("learn", self.learn), ("test", self.test))}

    def score(self, cfg: dict, seeds) -> tuple:
        """(distance to the log, mean wait of each step in the simulation minus the log)."""
        rs, real = [self.run(cfg, s)["learn"] for s in seeds], self.real["learn"]
        keys = set(real["waits"]).union(*(r["waits"] for r in rs))
        gap = {k: st.mean(r["waits"].get(k, 0.0) for r in rs) - real["waits"].get(k, 0.0) for k in keys}
        far = sum(map(abs, gap.values())) + 2 * abs(st.mean(r["lead"] for r in rs) - real["lead"]) + .5 * abs(st.mean(r["sd"] for r in rs) - real["sd"])
        return far / max(real["lead"], 1e-9), gap


def _busy(rows: List[dict], need: Dict[str, int]) -> int:
    """People at work at the same time, when each lot in a step takes `need` of them. Levels that hold for less than 2% of the time do not count."""
    marks = sorted([(e["start"], need[e["stage"]]) for e in rows if e["stage"] in need] + [(e["end"], -need[e["stage"]]) for e in rows if e["stage"] in need])
    at: Dict[int, float] = defaultdict(float)
    now, last = 0, marks[0][0]
    for t, d in marks:
        at[now] += t - last
        now, last = now + d, t
    total, over = sum(h for k, h in at.items() if k > 0), 0.0
    for k in sorted(at, reverse=True):
        over += at[k]
        if k > 0 and over >= .02 * total:
            return k
    return 1


def _share(rows: List[dict], cfg: dict, names: List[str], need: Dict[str, int]) -> dict:
    """The plant with the people of these steps in one group."""
    c, size = copy.deepcopy(cfg), _busy(rows, {n: need.get(n, 1) for n in names})
    old = [c["crews"].pop(s["crew"]) for s in c["stages"] if s["name"] in names]
    c["crews"][SHARED] = {"shifts": [[*old[0]["shifts"][0][:2], size]], "workdays": old[0]["workdays"]}
    for s in c["stages"]:
        if s["name"] in names:
            s["crew"] = SHARED
            if need.get(s["name"], 1) > 1:
                s["crew_n"] = need[s["name"]]
    return c


def groups(rows: List[dict], cfg: dict) -> float:
    """How often a resource takes a lot of the product it has just made when there is one waiting and an older lot of another product in front of it.
    Close to 1 if the queues take the same product first; in order of arrival, hardly ever."""
    lots, at = defaultdict(list), defaultdict(list)
    for e in rows:
        lots[e["lot"]].append(e)
    for xs in lots.values():
        xs.sort(key=lambda e: (e["start"], e["end"]))
        for p, e in zip(xs, xs[1:]):
            at[e["stage"]].append((e["start"], p["end"], e["product"], e["resource"]))
    rest = {s["_before"]: s["hours"] for s in cfg["stages"] if s.get("_before")}
    yes = total = 0
    for stage, xs in at.items():
        xs.sort()
        last: Dict[str, str] = {}
        for i, (t, _a, product, who) in enumerate(xs):
            before = last.get(who)
            last[who] = product
            if not who or before is None:
                continue
            queue = [x for x in xs[i:i + 60] if x[1] + rest.get(stage, 0.0) <= t]
            if len(queue) > 1 and min(queue, key=lambda x: x[1])[2] != before and any(x[2] == before for x in queue):
                total += 1
                yes += product == before
    return yes / total if total >= 20 else 0.0


def _better(R: Replay, cfg: dict, seeds) -> dict:
    """One thing at a time, from this config."""
    best, (far, gap) = copy.deepcopy(cfg), R.score(cfg, seeds)

    def better(c, gain=GAIN):
        nonlocal best, far, gap
        f, g = R.score(c, seeds)
        if f >= far - gain:
            return False
        best, far, gap = c, f, g
        return True

    by = defaultdict(list)
    for s in cfg["stages"]:
        if s.get("crew"):
            c = cfg["crews"][s["crew"]]
            by[str(c["shifts"][0][:2]), c["workdays"]].append(s["name"])
    for names in by.values():
        if len(names) > 1:
            base, group = best, None
            for lone in [None] + (names if len(names) > 2 else []):
                some = [n for n in names if n != lone]
                if better(_share(R.rows, base, some, {})):
                    group = some
            for n in group or []:                                  # a step where each lot takes two people
                better(_share(R.rows, base, group, {n: 2}))
    for _ in range(2):                                             # the waits depend on each other: twice round
        moved = False
        for name in list(best.get("crews") or {}):
            for step in (1, 1, 1, -1, -1):
                c = copy.deepcopy(best)
                c["crews"][name]["shifts"][0][2] += step
                if c["crews"][name]["shifts"][0][2] >= max(s.get("crew_n", 1) for s in c["stages"] if s.get("crew") == name):
                    moved |= better(c)
        real = R.real["learn"]["lead"]
        for name in [s["name"] for s in best["stages"] if s["name"] in R.names]:
            for _try in range(3):
                i = next(i for i, s in enumerate(best["stages"]) if s["name"] == name)
                w = best["stages"][i - 1] if i and best["stages"][i - 1].get("_before") == name else None
                d = gap.get(name, 0.0)
                if abs(d) < .03 * real or not w and d > 0 or not i:
                    break
                for part in (1.0, .5):
                    h, c = (w["hours"] if w else 0.0) - part * d, copy.deepcopy(best)
                    if w and h < .25:
                        del c["stages"][i - 1]
                    elif w:
                        c["stages"][i - 1]["hours"] = round(h, 2)
                    else:
                        c["stages"].insert(i, {"name": WAIT + name, "kind": "wait", "hours": round(h, 2), "cv": .3, "_before": name})
                    if better(c):
                        moved = True
                        break
                else:
                    break
        if not moved:
            break
    best["_far"] = far
    return best


def tune(rows: List[dict], cfg: dict, seeds=(1, 2, 3)) -> dict:
    """The config that comes closest to the log. `_estimates` ends with what was chosen."""
    R = Replay(rows, cfg)
    best = _better(R, cfg, seeds)
    if len(set(cfg["products"])) > 1 and any(s.get("changeover") for s in cfg["stages"]):
        other = _better(R, {**cfg, "dispatch": "same_product_first"}, seeds)
        if other["_far"] < .6 * best["_far"] and groups(rows, other) >= .2:      # the rule is a big claim: much closer, and seen in the log
            best = other
    del best["_far"]
    was = {s["_before"]: s["hours"] for s in cfg["stages"] if s.get("_before")}
    now = {s["_before"]: s["hours"] for s in best["stages"] if s.get("_before")}
    notes = best["_tuned"] = []
    if best.get("dispatch"):
        notes.append("The queues take the same product first when they can: the log shows it")
    team = [s["name"] + (" (2 each)" if s.get("crew_n") else "") for s in best["stages"] if s.get("crew") == SHARED]
    if team:
        notes.append(f"The same {best['crews'][SHARED]['shifts'][0][2]} people seem to look after several steps: {', '.join(team)}")
    for name in sorted(R.names):
        a, b = was.get(name, 0.0), now.get(name, 0.0)
        if abs(a - b) > .05:
            notes.append(f"{name}: planned wait of {b:.1f} h instead of {a:.1f} h, which comes closer to the waits of the log" if b else f"{name}: the queue alone explains the wait, without a planned one")
    return best


def check(rows: List[dict], cfg: dict, n: int = 10) -> dict:
    """The lots that were not used to tune: log against simulation, with seeds that were not used either."""
    R = Replay(rows, cfg)
    rs, real = [R.run(cfg, 100 + i)["test"] for i in range(n)], R.real["test"]
    waits = {k: (real["waits"].get(k, 0.0), st.mean(r["waits"].get(k, 0.0) for r in rs)) for k in sorted(R.names) if k != cfg["_route"][0]}
    return {"lots": len(R.test), "lead": real["lead"] / 24, "sim": [r["lead"] / 24 for r in rs], "waits": waits}
