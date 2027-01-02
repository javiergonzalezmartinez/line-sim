"""3D view of one or several plants (with a 2D plan button) on the same engine.js as the 2D view. One offline HTML file; three.js r128 (MIT) is
inlined from plantsim/vendor. The page text is in Spanish; names come from the plant key `about` ("es": {"names": {...}}).
The shapes (machines.js), trucks, empty trips and the path of pipes and belts are drawing only: the model does not compute them."""
from __future__ import annotations
import json, os, re
from typing import Sequence, Union
from ..model import Plant
from ..view import engine_source, to_config

HERE = os.path.dirname(__file__)


def _read(*parts):
    with open(os.path.join(HERE, *parts), encoding="utf-8") as f:
        return f.read()


def config(plant: Plant) -> dict:
    """The plant for the page. Finite buffers become an option that the visitor can switch off."""
    cfg = to_config(plant)
    cfg["bufOn"] = any(s.get("buffer") is not None for s in cfg["stages"])
    for s in cfg["stages"]:
        if s.get("buffer") is not None:
            s["bufferOpt"] = s.pop("buffer")
    return cfg


def render(plants: Union[Plant, Sequence[Plant]]) -> str:
    plants = [plants] if isinstance(plants, Plant) else list(plants)
    parts = {"THREE": _read("..", "vendor", "three.r128.min.js"), "ORBIT": _read("..", "vendor", "OrbitControls.r128.js"), "MACHINES": _read("machines.js"),
             "LAB": _read("lab.js"), "EDITOR": _read("editor.js"), "LOTLOG": _read("lotlog.js"), "LOGTUNE": _read("logtune.js"), "SHARE": _read("share.js"), "PDF": _read("pdf.js"), "TOOLS": _read("tools.js"), "LIMITS": _read("limits.js"), "ORDERS": _read("orders.js"), "USAGE": _read("usage.js"),
             "ENGINE": engine_source(), "CONFIG": json.dumps([config(p) for p in plants]).replace("</", "<\\/"), "APP": _read("app.js")}
    return re.sub(r"%%(THREE|ORBIT|MACHINES|LAB|EDITOR|LOTLOG|LOGTUNE|SHARE|PDF|TOOLS|LIMITS|ORDERS|USAGE|ENGINE|CONFIG|APP)%%", lambda m: parts[m.group(1)], _read("page.html"))
