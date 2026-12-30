"""Last step for every HTML page: make it readable on a phone, in one place instead of in every module.

The analysis modules return complete, self-contained pages with fixed-width SVG charts and wide tables. `finish` adds a language, a
viewport, a viewBox to the charts that lack one and a few responsive rules. It never changes the numbers or the text."""
from __future__ import annotations

import os
import re

CSS = ("<style>svg{max-width:100%;height:auto}"
       "@media(max-width:700px){table{display:block;overflow-x:auto;max-width:100%}td,th{min-width:64px}.g{grid-template-columns:repeat(2,minmax(0,1fr))!important}}</style>")
_SVG = re.compile(r"<svg\b[^>]*>")


def _viewbox(m: "re.Match") -> str:
    tag = m.group(0)
    size = [re.search(rf"\b{k}=\"?(\d+(?:\.\d+)?)\"?(?=[\s>/])", tag) for k in ("width", "height")]
    if "viewBox" in tag or not all(size):
        return tag
    return f'{tag[:-1]} viewBox="0 0 {size[0].group(1)} {size[1].group(1)}">'


def finish(html: str) -> str:
    if 'name="viewport"' in html or "name=viewport" in html:
        return html                                   # already written for small screens (the plant views, the line report)
    html = _SVG.sub(_viewbox, html)
    html = re.sub(r"<html>", '<html lang="en">', html, count=1)
    head = '<meta name="viewport" content="width=device-width,initial-scale=1">' + CSS
    return re.sub(r"</head>", lambda _m: head + "</head>", html, count=1)


def write(path: str, html: str) -> None:
    folder = os.path.dirname(path)
    if folder:
        os.makedirs(folder, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        f.write(finish(html))
