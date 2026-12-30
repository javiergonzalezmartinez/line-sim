"""The text of the sheets of an .xlsx workbook, with the standard library only. Dates come out as 2026-03-01 08:30:00. view3d/lotlog.js has the same reader."""
from __future__ import annotations

import datetime as dt
import html
import io
import re
import zipfile
from typing import List

LIMIT = 80_000_000                                                 # characters of one sheet
BUILT_IN_DATES = {*range(14, 23), *range(27, 37), *range(45, 48), *range(50, 59)}


def _is_date(code: str) -> bool:
    return bool(re.search(r"[ymdhs]", re.sub(r'"[^"]*"|\\.|\[(?!h+\]|m+\]|s+\])[^\]]*\]', "", code, flags=re.I), re.I))


def _moment(v: float, base: dt.datetime) -> str:
    s = round(v * 86400)
    d = base + dt.timedelta(seconds=s)
    return d.strftime("%H:%M:%S") if s < 86400 else d.strftime("%Y-%m-%d") if s % 86400 == 0 else d.strftime("%Y-%m-%d %H:%M:%S")


def _texts(xml: str) -> str:
    return html.unescape("".join(re.findall(r"<t\b[^>]*>(.*?)</t>", re.sub(r"<rPh\b.*?</rPh>", "", xml, flags=re.S), re.S)))


def read_sheets(raw: bytes) -> List[List[List[str]]]:
    """[sheet][row][column] as text, in the order of the workbook."""
    try:
        z = zipfile.ZipFile(io.BytesIO(raw))
        names = set(z.namelist())
    except zipfile.BadZipFile:
        raise ValueError("the workbook is damaged") from None
    if "xl/workbook.xml" not in names:
        raise ValueError("this file is not an .xlsx workbook")

    def part(name):
        if name not in names:
            return ""
        if z.getinfo(name).file_size > LIMIT:
            raise ValueError("the sheet is too large: save it as CSV")
        return re.sub(r"<(/?)\w+:", r"<\1", z.read(name).decode("utf-8"))      # without namespace prefixes
    attr = lambda tag, a: (re.search(rf'(?:^|\s)(?:\w+:)?{a}="([^"]*)"', tag) or [None, None])[1]
    book, styles = part("xl/workbook.xml"), part("xl/styles.xml")
    base = dt.datetime(1904, 1, 1) if re.search(r'<workbookPr[^>]*date1904="(1|true)"', book) else dt.datetime(1899, 12, 30)
    shared = [_texts(x) for x in re.findall(r"<si\b[^>]*>(.*?)</si>", part("xl/sharedStrings.xml"), re.S)]
    custom = {int(attr(t, "numFmtId")): html.unescape(attr(t, "formatCode") or "") for t in re.findall(r"<numFmt\b([^>]*)>", styles)}
    xfs = re.search(r"<cellXfs\b.*?</cellXfs>", styles, re.S)
    dates = [n in BUILT_IN_DATES or n in custom and _is_date(custom[n]) for n in (int(attr(t, "numFmtId") or 0) for t in re.findall(r"<xf\b([^>]*)>", xfs[0] if xfs else ""))]
    files = {attr(t, "Id"): attr(t, "Target") for t in re.findall(r"<Relationship\b([^>]*)>", part("xl/_rels/workbook.xml.rels"))}
    out = []
    for tag in re.findall(r"<sheet\b([^>]*)>", book):
        target = files.get(attr(tag, "id")) or ""
        rows = []
        for row in re.findall(r"<row\b[^>]*>(.*?)</row>", part(target.lstrip("/") if target.startswith("/") else "xl/" + target), re.S):
            cells: List[str] = []
            for a, body in re.findall(r"<c\b([^>]*?)(?:/>|>(.*?)</c>)", row, re.S):
                ref, kind = re.match(r"[A-Z]+", attr(a, "r") or ""), attr(a, "t")
                col = sum((ord(c) - 64) * 26 ** i for i, c in enumerate(reversed(ref[0]))) - 1 if ref else len(cells)
                v = re.search(r"<v\b[^>]*>(.*?)</v>", body, re.S)
                text = _texts(body) if kind == "inlineStr" else html.unescape(v[1]) if v else ""
                if kind == "s":
                    text = shared[int(text)] if text else ""
                elif text and kind in (None, "n"):
                    style = int(attr(a, "s") or 0)
                    text = _moment(float(text), base) if style < len(dates) and dates[style] else text if re.fullmatch(r"-?\d+(\.\d+)?", text) else format(float(text), ".15g")
                cells += [""] * (col - len(cells)) + [text]
            rows.append(cells)
        out.append(rows)
    return out
