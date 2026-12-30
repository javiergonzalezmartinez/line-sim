"""3D plant view (with a 2D plan button) on the unchanged engine.js. One offline HTML file; three.js r128 (MIT) is inlined from plantsim/vendor.
The page text is in Spanish. Machine shapes, trucks and empty forklift trips are drawing only: the model does not compute them."""
from __future__ import annotations
import json, os, re
from ..model import Plant
from ..view import to_config

HERE = os.path.dirname(__file__)
# The scene draws this floor plan (three rows of rooms, two aisles): other layouts need their own drawing.
ROOMS = ("dock", "rmwh", "disp", "inter", "gran", "comp", "coat", "pack", "fg", "ship")
RESOURCES = ("Dispensing", "Granulation + drying", "Compression", "Coating", "Packaging", "Forklifts")


def _read(*parts):
    return open(os.path.join(HERE, *parts), encoding="utf-8").read()


def config(plant: Plant) -> dict:
    cfg = to_config(plant)
    names = {s.pool or s.name for s in plant.stages}
    if tuple(l["id"] for l in cfg["layout"]) != ROOMS or not names.issuperset(RESOURCES):
        raise ValueError("the 3D view needs the layout and stages of examples/pharma_flow.json; use --view for other plants")
    cfg["bufOn"] = any(s.get("buffer") is not None for s in cfg["stages"])
    for s in cfg["stages"]:
        if s.get("capacity") is not None:
            s["kind"] = "wait"  # model.simulate turns these into "process" in place; engine.js expects the original kind
        if s.get("buffer") is not None:
            s["bufferOpt"] = s.pop("buffer")
    return cfg


def render(plant: Plant) -> str:
    engine = re.sub(r"^if\(typeof module.*$", "", _read("..", "engine.js"), flags=re.M)
    parts = {"THREE": _read("..", "vendor", "three.r128.min.js"), "ORBIT": _read("..", "vendor", "OrbitControls.r128.js"),
             "ENGINE": engine, "CONFIG": json.dumps(config(plant)).replace("</", "<\\/"), "APP": _read("app.js")}
    return re.sub(r"%%(THREE|ORBIT|ENGINE|CONFIG|APP)%%", lambda m: parts[m.group(1)], _read("page.html"))
