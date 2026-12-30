"""Executive report in Spanish, one printable page: what limits the plant, where the lead time goes, the road map and the assumptions (synthetic, illustrative).

    python3 -m plantsim examples/automotive.json --report informe.html

The names of stages and resources come from about.es.names in the config; without them the original name is used. The lead time is split with the trace of
the finished lots, so that the parts add up to the total:
  trabajo     the work itself (process stages, start to end)
  cola        from the arrival at the stage to the start: queue, changeover, closed hours, maintenance
  espera      planned waits, holds and the stay in tanks, silos and racks
  transporte  moves, with the wait for a free vehicle
  bloqueo     finished, but the next place is full
"""
from __future__ import annotations

import dataclasses
import functools
import html as H
import json
from collections import defaultdict
from typing import Dict

from .levers import nominal_loads, two_figures
from .model import simulate

PARTS = {"trabajo": "Trabajando en una máquina", "cola": "En cola, en cambio de producto o esperando a que abran", "espera": "En esperas previstas y bloqueos de calidad", "transporte": "En transporte", "bloqueo": "Parado porque lo siguiente está lleno"}
KIND = {"add": "Añadir uno: {}", "setup": "Cambio de producto a la mitad: {}", "repair": "Averías a la mitad: {}", "wait": "Espera a la mitad: {}", "rule": "Colas: primero el mismo producto", "buffer": "Un hueco más entre etapas", "hours24": "Abrir a todas horas"}


@functools.lru_cache(maxsize=1)
def _pharma_names() -> dict:
    from .paths import data
    try:
        with open(data("examples/pharma_flow.json"), encoding="utf-8") as f:
            return json.load(f)["about"]["es"]["names"]
    except (OSError, KeyError):
        return {}


def _names(plant):
    own = ((plant.about or {}).get("es") or {}).get("names") or {}
    return lambda name: own.get(name) or _pharma_names().get(name) or name


def num(x: float, d: int = 1) -> str:
    """1234.5 -> 1.234,5"""
    return f"{x:,.{d}f}".replace(",", " ").replace(".", ",").replace(" ", ".").replace("-", "−")


def split(plant, runs) -> Dict[str, object]:
    """{lots, total, parts: {part: hours per lot}, stages: [(name, part, hours per lot)]} of the lots finished after the warm-up in those runs."""
    done = [b for res in runs for b in res.batches if b.done is not None and b.done >= plant.warmup and b.trace]
    stages, total = defaultdict(float), 0.0
    for b in done:
        total += b.trace[-1][4] - b.trace[0][1]
        for k, arrive, start, end, leave in b.trace:
            s = plant.stages[k]
            if s.kind == "process":
                off = b.away.get(k, 0.0)                       # nobody on shift: it counts as waiting for the opening
                stages[s.name, "espera" if s.rack else "trabajo"] += end - start - off
                stages[s.name, "cola"] += start - arrive + off
            elif s.kind in ("move", "wave"):
                stages[s.name, "transporte"] += end - arrive
            else:
                stages[s.name, "espera"] += end - arrive
            stages[s.name, "bloqueo"] += leave - end
    n = max(1, len(done))
    parts = {p: sum(h for (_, q), h in stages.items() if q == p) / n for p in PARTS}
    rows = sorted(((name, p, h / n) for (name, p), h in stages.items() if h / n > 0.005), key=lambda r: -r[2])
    return {"lots": len(done), "total": total / n, "parts": parts, "stages": rows}


def _bar(share: float) -> str:
    return f"<div class=t><i style='width:{100 * min(1.0, max(0.0, share)):.1f}%'></i></div>"


def render_html(plant, road: Dict) -> str:
    es, about = _names(plant), plant.about or {}
    ab = about.get("es") or {}
    title = ab.get("title") or about.get("title") or "Planta ficticia"
    sp = split(plant, [simulate(dataclasses.replace(plant, seed=plant.seed + i)) for i in range(road["n"])])          # the same seeds as the road map
    loads = sorted(nominal_loads(plant).items(), key=lambda x: -x[1]["total"])
    first, last, econ = road["steps"][0], road["steps"][-1], road["economics"]
    top_name, top = loads[0] if loads else ("", {"process": 0, "setup": 0, "repair": 0, "total": 0})
    label = lambda s: KIND[s["kind"]].format(es(s["at"])) if s["kind"] else "Como está ahora"
    pct = lambda x: num(100 * x, 0) + "\u00a0%"
    # ---- headline: only what the numbers say
    big = max(sp["parts"], key=sp["parts"].get)
    lead = [f"Un lote tarda <b>{num(first['lead'])} días</b> en cruzar la planta y solo se trabaja en él <b>{num(sp['parts']['trabajo'])} horas</b> ({pct(sp['parts']['trabajo'] / max(sp['total'], 1e-9))} del plazo).",
            f"La mayor parte del plazo se va {PARTS[big][0].lower() + PARTS[big][1:]} ({pct(sp['parts'][big] / max(sp['total'], 1e-9))})." if big != "trabajo" else "La mayor parte del plazo es trabajo: queda poco que recortar sin cambiar el proceso.",
            f"El recurso más cargado es <b>{H.escape(es(top_name))}</b>, al {pct(top['total'])} de lo que puede dar" + (f"; {pct(top['setup'])} son cambios de producto." if top["setup"] >= .05 else ".")]
    if len(road["steps"]) > 1:
        lead.append(f"Con {len(road['steps']) - 1} mejoras seguidas, el plazo baja a <b>{num(last['lead'])} días</b> ({pct(1 - last['lead'] / first['lead'])} menos). La primera: <b>{H.escape(label(road['steps'][1]))}</b>.")
    else:
        lead.append("Ninguna mejora por separado cambia algo de forma clara.")
    parts = "".join(f"<tr><td>{t}</td><td>{_bar(sp['parts'][p] / max(sp['total'], 1e-9))}</td><td class=r>{num(sp['parts'][p])} h</td><td class=r>{pct(sp['parts'][p] / max(sp['total'], 1e-9))}</td></tr>" for p, t in PARTS.items() if sp["parts"][p] > .005)
    short = {"trabajo": "trabajo", "cola": "cola", "espera": "espera prevista", "transporte": "transporte", "bloqueo": "bloqueo"}
    where = "".join(f"<tr><td>{H.escape(es(n))}</td><td>{short[p]}</td><td class=r>{num(h)} h</td><td class=r>{pct(h / max(sp['total'], 1e-9))}</td></tr>" for n, p, h in sp["stages"][:6])
    lo = "".join(f"<tr><td>{H.escape(es(k))}{'<br><span class=over>▲ sobrecargado</span>' if v['total'] > 1 else ''}</td><td>{_bar(v['total'])}</td><td class=r><b>{pct(v['total'])}</b></td><td class=r>{pct(v['process'])}</td><td class=r>{pct(v['setup'])}</td><td class=r>{pct(v['repair'])}</td></tr>" for k, v in loads if v["total"] >= .05)
    cur = "€" if econ.get("currency", "EUR") == "EUR" else H.escape(econ["currency"])

    def money(s):
        if not econ:
            return ""
        if "value" not in s:
            return "<td></td><td></td>"
        pay = f"{num(s['cost'] / s['value'] * 12)} meses" if s["cost"] and s["value"] > 0 else "no se paga" if s["cost"] else "sin coste indicado"
        return f"<td class=r>{num(two_figures(s['value']), 0)} {cur}</td><td class=r>{pay}</td>"
    ci = lambda v: ("+" if v["diff"] > 0 else "") + f"{num(v['diff'], 2)} [{num(v['lo'], 2)}; {num(v['hi'], 2)}]" + ("" if v["clear"] else " (dudoso)")
    steps = "".join(f"<tr><td><b>{f'{i}. ' if i else ''}{H.escape(label(s))}</b>{'<br><small>plazo ' + ci(s['d_lead']) + ' días<br>lotes por semana ' + ci(s['d_thr']) + '</small>' if i else ''}</td><td>{_bar(s['lead'] / max(x['lead'] for x in road['steps']))}</td><td class=r>{num(s['lead'])}</td><td class=r>{num(s['thr'])}</td><td class=m>{H.escape(es(s['busiest']))}</td>{money(s)}</tr>" for i, s in enumerate(road["steps"]))
    warm = "sin contar la primera" if round(plant.warmup / 168) == 1 else f"sin contar las {num(plant.warmup / 168, 0)} primeras" if plant.warmup else "desde la primera"
    open_ = [s for s in plant.stages if s.window or s.workdays < 7]
    facts = [f"Entra {H.escape(ab.get('lot') or 'un lote')} cada {num(plant.release_every)} horas{' de horario' if plant.release else ''}; productos en rotación: {H.escape(', '.join(es(p) for p in dict.fromkeys(plant.products)))}.",
             f"Se simulan {num(plant.horizon / 168, 0)} semanas, {warm}, y {road['n']} repeticiones por cada caso. Entre corchetes, el intervalo del 95 %.",
             "La carga es aritmética sobre los datos (trabajo + un cambio por lote + averías), no simulación. Por encima del 100 % solo da abasto si se agrupan lotes del mismo producto."]
    if open_:
        facts.append("No abren a todas horas: " + H.escape(", ".join(es(s.name) for s in open_)) + ".")
    for name, c in (plant.crews or {}).items():
        facts.append(f"{H.escape(es(name))}: " + "; ".join(f"{n:g} de {a:g} a {b:g} h" for a, b, n in c["shifts"]) + (f", {c['workdays']} días a la semana" if c.get("workdays", 7) < 7 else "") + ". Fuera de turno, el trabajo espera.")
    facts.append("Dinero: valor anual = lotes de más × margen + lotes menos dentro de la planta × coste de tenerlos, con los importes puestos en el archivo. Los efectos dudosos cuentan cero y se supone que todo lo que se fabrica de más se vende." if econ
                 else "No hay importes en el archivo, así que no se habla de dinero. Se añaden con la clave economics.")
    facts.append("No se ha comprobado si cada mejora es posible en la práctica (un enfriamiento puede ser física) ni si dos mejoras se estorban o solo sirven juntas.")
    return f"""<!doctype html><html lang=es><head><meta charset=utf-8><title>Informe: {H.escape(title)}</title><style>
body{{font:15px/1.5 system-ui,sans-serif;margin:24px auto;padding:0 16px;max-width:900px;color:#0b0b0b;background:#fff}}h1{{font-size:26px;line-height:1.2;margin:0 0 4px}}h2{{font-size:18px;margin:28px 0 6px}}
table{{border-collapse:collapse;width:100%;font-size:14px}}th{{text-align:left;color:#52514e;font-weight:600;border-bottom:2px solid #0b0b0b;padding:5px 8px;vertical-align:bottom}}td{{padding:6px 8px;border-bottom:1px solid #e1e0d9;vertical-align:top}}.r{{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}}th.r{{white-space:normal}}
.t{{width:130px;height:12px;background:#eeedea;margin-top:5px}}.t i{{display:block;height:12px;background:#2a78d6;border-radius:0 4px 4px 0}}small,.sub{{color:#52514e}}.n{{background:#fff4d6;border-left:4px solid #c98a00;padding:8px 12px;margin:14px 0}}.over{{color:#b3261e;white-space:nowrap}}ul{{padding-left:20px}}li{{margin:4px 0}}
@media(max-width:600px){{table{{font-size:13px}}td,th{{padding:5px 4px}}.t{{width:52px}}.m{{display:none}}}}
@media print{{body{{margin:0;max-width:none;font-size:12px}}table{{font-size:11px}}h2,tr{{break-inside:avoid;break-after:auto}}h2{{break-after:avoid}}.t i,.t,.n{{-webkit-print-color-adjust:exact;print-color-adjust:exact}}}}
</style></head><body><h1>{H.escape(title)}</h1><div class=sub>Informe de la simulación: qué limita la planta y qué mejorar primero</div>
<div class=n>Planta ficticia con datos inventados. Sirve para enseñar el método, no para decidir sobre una planta real.</div>
<ul>{''.join(f'<li>{x}</li>' for x in lead)}</ul>
<h2>Hoja de ruta</h2><table><tr><th>Mejora</th><th>Plazo</th><th class=r>Días</th><th class=r>Lotes por semana</th><th class=m>Más ocupado</th>{'<th class=r>Valor al año</th><th class=r>Se paga en</th>' if econ else ''}</tr>{steps}</table>
<p class=sub>Cada paso mantiene los anteriores.{' Después del último, ninguna otra mejora por separado es clara.' if road['stopped'] else ''}</p>
<h2>Dónde se va el plazo de un lote</h2><table><tr><th>En qué</th><th></th><th class=r>Por lote</th><th class=r>Del plazo</th></tr>{parts}</table>
<h2>Las seis esperas y trabajos más largos</h2><table><tr><th>Etapa</th><th>Tipo</th><th class=r>Por lote</th><th class=r>Del plazo</th></tr>{where}</table>
<h2>Carga de cada recurso</h2><table><tr><th>Recurso</th><th></th><th class=r>Total</th><th class=r>Trabajo</th><th class=r>Cambios</th><th class=r>Averías</th></tr>{lo}</table>
<h2>Cómo leerlo</h2><ul>{''.join(f'<li>{x}</li>' for x in facts)}</ul></body></html>"""
