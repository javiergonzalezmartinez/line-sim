"""The cover of the site and its course: forty lessons where the visitor sees a plant or an experiment, bets on a change, runs it and compares the result
with a formula, plus practice, spaced review, exams, a glossary and a final challenge. One offline HTML file on the same engine.js as the other pages.
course.js: blocks and measures. plants.js and labs.js: the lessons. practice.js, glossary.js, boss.js: the rest of the content.
board.js and charts.js draw. app.js moves the cover and the lessons, rooms.js the other pages."""
from __future__ import annotations
import base64, json, os, re, sys

from ..paths import data
from ..view import engine_source
from ..view3d import config

HERE = os.path.dirname(__file__)
PLANTS = ("automotive", "assembly", "food", "home_care", "pharma_flow")
SCRIPTS = (("COURSE", "course"), ("PLANTLESSONS", "plants"), ("LABS", "labs"), ("BOARD", "board"), ("CHARTS", "charts"), ("PRACTICE", "practice"),
           ("GLOSSARY", "glossary"), ("BOSS", "boss"), ("APP", "app"), ("ROOMS", "rooms"))
FONTS = (("Barlow", 400, "barlow-400"), ("Barlow", 600, "barlow-600"), ("Barlow Semi Condensed", 600, "barlow-semi-condensed-600"))


def _read(name):
    with open(os.path.join(HERE, name), encoding="utf-8") as f:
        return f.read()


def _b64(name):
    with open(os.path.join(HERE, name), "rb") as f:
        return base64.b64encode(f.read()).decode()


def plants() -> dict:
    from ..cli import load
    out = {n: config(load(os.path.join(data("examples"), n + ".json"))) for n in PLANTS}
    for p in out.values():                               # the 3D page needs these, the course does not
        for s in p["stages"]:
            s.pop("events", None)
    return out


def render(count: int = 60) -> str:
    """`count`: how many advanced pages the cover announces."""
    def js(name):                                        # without the lines that export it to Node
        return re.sub(r"^if\(typeof module.*$", "", _read(name), flags=re.M)
    parts = {"FONTS": "\n".join(f"@font-face{{font-family:'{f}';font-weight:{w};font-display:swap;src:url(data:font/woff2;base64,{_b64(f'fonts/{n}.woff2')}) format('woff2')}}" for f, w, n in FONTS),
             "PHOTO": "data:image/png;base64," + _b64("plant3d.png"), "COUNT": str(count), "PLANTS": json.dumps(plants()).replace("</", "<\\/"),
             "ENGINE": engine_source(), **{k: js(n + ".js") for k, n in SCRIPTS}}
    return re.sub("%%(" + "|".join(parts) + ")%%", lambda m: parts[m.group(1)], _read("page.html"))


def main(argv=None) -> int:
    args = sys.argv[1:] if argv is None else argv
    out = args[0] if args else "aprender.html"
    with open(out, "w", encoding="utf-8") as f:
        f.write(render())
    print("learning page written to", out)
    return 0
