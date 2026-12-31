"""The cover of the site and its course: short lessons where the visitor sees a plant, bets on a change, runs it and compares the result with a formula.
One offline HTML file on the same engine.js as the other pages. lessons.js holds the content, board.js draws the plant, app.js moves the page."""
from __future__ import annotations
import base64, json, os, re, sys

from ..paths import data
from ..view import engine_source
from ..view3d import config

HERE = os.path.dirname(__file__)
PLANTS = ("automotive", "assembly")
FONTS = (("Barlow", 400, "barlow-400"), ("Barlow", 600, "barlow-600"), ("Barlow Semi Condensed", 600, "barlow-semi-condensed-600"))


def _read(name):
    with open(os.path.join(HERE, name), encoding="utf-8") as f:
        return f.read()


def _b64(name):
    with open(os.path.join(HERE, name), "rb") as f:
        return base64.b64encode(f.read()).decode()


def plants() -> dict:
    from ..cli import load
    return {n: config(load(os.path.join(data("examples"), n + ".json"))) for n in PLANTS}


def render(count: int = 60) -> str:
    """`count`: how many advanced pages the cover announces."""
    def js(name):                                        # without the lines that export it to Node
        return re.sub(r"^if\(typeof module.*$", "", _read(name), flags=re.M)
    parts = {"FONTS": "\n".join(f"@font-face{{font-family:'{f}';font-weight:{w};font-display:swap;src:url(data:font/woff2;base64,{_b64(f'fonts/{n}.woff2')}) format('woff2')}}" for f, w, n in FONTS),
             "PHOTO": "data:image/png;base64," + _b64("plant3d.png"), "COUNT": str(count), "PLANTS": json.dumps(plants()).replace("</", "<\\/"),
             "ENGINE": engine_source(), "LESSONS": js("lessons.js"), "BOARD": js("board.js"), "APP": js("app.js")}
    return re.sub(r"%%(FONTS|PHOTO|COUNT|PLANTS|ENGINE|LESSONS|BOARD|APP)%%", lambda m: parts[m.group(1)], _read("page.html"))


def main(argv=None) -> int:
    args = sys.argv[1:] if argv is None else argv
    out = args[0] if args else "aprender.html"
    with open(out, "w", encoding="utf-8") as f:
        f.write(render())
    print("learning page written to", out)
    return 0
