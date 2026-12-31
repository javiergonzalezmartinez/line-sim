"""One-command offline demo: python3 -m plantsim.demo [outdir]
Runs the CLI on the bundled synthetic examples and writes every HTML page
plus the cover with the course (index.html) and the list of pages (avanzado.html). Everything is simulated; example values are illustrative."""
import html, os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor

from . import learn
from .paths import data
from .cli import FME, LOGS, MANY, OUTPUTS, PLANT, RUN

PAGES = [
 ("dashboard.html", "Animated plant dashboard", "examples/dashboard_demo.json", ["--dashboard"]),
 ("plant.html", "Layout view", "examples/pharma.json", ["--view"]),
 ("plant3d.html", "3D view of five factories: pharma, automotive, food, home care, bicycles (in Spanish)", "examples/pharma_flow.json", ["--view3d-with", "examples/automotive.json,examples/food.json,examples/home_care.json,examples/assembly.json", "--view3d"]),
 ("automotive.html", "Automotive structural parts: dashboard", "examples/automotive.json", ["--dashboard"]),
 ("food.html", "Food (yoghurt): dashboard", "examples/food.json", ["--dashboard"]),
 ("home_care.html", "Home care (liquid detergents): dashboard", "examples/home_care.json", ["--dashboard"]),
 ("assembly.html", "Bicycle assembly: dashboard", "examples/assembly.json", ["--dashboard"]),
 ("kpis.html", "KPIs from events", "examples/pharma_flow.json", ["--kpis"]),
 ("handling.html", "Handling-unit state machine", "examples/seed_scenario.json", ["--handling-view"]),
 ("transport.html", "Transport tasks / fleet", "examples/transport_stress.json", ["--transport-view"]),
 ("quality.html", "Quality status", "examples/seed_scenario.json", ["--quality-view"]),
 ("process.html", "Analog process values", "examples/dashboard_demo.json", ["--process-view"]),
 ("whatif.html", "What-if A vs B (20 seeds)", "examples/whatif_a.json", ["--whatif", "examples/whatif_b.json", "--seeds", "20", "--whatif-view"]),
 ("mqtt.html", "MQTT / OPC UA replay", "examples/pharma_flow.json", ["--mqtt-view"]),
 ("energy.html", "Energy (placeholder kW)", "examples/energy_demo.json", ["--energy"]),
 ("flow.html", "Flow heat map, Sankey, Gantt", "examples/pharma_flow.json", ["--flow-view"]),
 ("oee.html", "OEE", "examples/pharma_flow.json", ["--oee-view"]),
 ("bottleneck.html", "Bottleneck (active period)", "examples/whatif_a.json", ["--bottleneck-view"]),
 ("calibrate.html", "Calibration vs synthetic truth", "examples/whatif_a.json", ["--calibrate-truth", "10", "--calibrate-view"]),
 ("dispatch.html", "Dispatch rule: FIFO vs same-product", "examples/dispatch_fifo.json", ["--whatif", "examples/dispatch_same_product.json", "--seeds", "20", "--whatif-view"]),
 ("guard.html", "Dispatch wait-guard sweep", "examples/dispatch_same_product.json", ["--dispatch-sweep"]),
 ("due.html", "Due dates: FIFO vs earliest-due-date-first", "examples/due_fifo.json", ["--whatif", "examples/due_edd.json", "--seeds", "20", "--whatif-view"]),
 ("rules.html", "Queue rules: FIFO, EDD, SPT, critical ratio", "examples/rules.json", ["--seeds", "10", "--rules-sweep"]),
 ("warmup.html", "Warm-up check (Welch)", "examples/pharma_flow.json", ["--seeds", "10", "--warmup-view"]),
 ("reps.html", "How many replications", "examples/pharma_flow.json", ["--max-reps", "30", "--reps-view"]),
 ("yield.html", "FME-022 yield threshold sweep", "examples/pharma_flow.json", ["--seeds", "3", "--yield-thresholds", "0.93,0.96", "--yield-view"]),
 ("expiry.html", "FME-006 hold-time guard", "examples/pharma_flow.json", ["--seeds", "3", "--expiry-limits", "24,72", "--expiry-view"]),
 ("entry.html", "FME-024 manual entry error", "examples/pharma_flow.json", ["--seeds", "3", "--entry-probs", "0.01,0.03", "--entry-view"]),
 ("printer.html", "FME-026 label printer downtime", "examples/pharma_flow.json", ["--seeds", "3", "--printer-mttr", "1,4", "--printer-view"]),
 ("backuptest.html", "FME-030 backup and restore test interval", "examples/pharma_flow.json", ["--seeds", "3", "--backup-view"]),
 ("interlock.html", "FME-021 phase interlock trip (hold or abort)", "examples/pharma_flow.json", ["--seeds", "3", "--interlock-view"]),
 ("presence.html", "FME-007 source presence missing (retry or reconcile)", "examples/pharma_flow.json", ["--seeds", "3", "--presence-view"]),
 ("clockskew.html", "FME-015 clock skew (sync interval)", "examples/pharma_flow.json", ["--seeds", "3", "--clock-view"]),
 ("seqbuffer.html", "FME-012 out-of-order messages (sequence buffer)", "examples/pharma_flow.json", ["--seeds", "3", "--seq-view"]),
 ("scalesettle.html", "FME-018 scale unstable (stability criterion)", "examples/pharma_flow.json", ["--seeds", "3", "--scale-view"]),
 ("ganttcap.html", "Finite-capacity Gantt by resource", "examples/pharma_flow.json", ["--gantt-res-view"]),
 ("qualpool.html", "FME-025 task by unqualified person (qualified pool)", "examples/pharma_flow.json", ["--seeds", "3", "--qual-view"]),
 ("authcheck.html", "FME-023 unauthorized operation (authority check)", "examples/pharma_flow.json", ["--seeds", "3", "--auth-view"]),
 ("auditfail.html", "FME-029 audit write failure (fail closed)", "examples/pharma_flow.json", ["--seeds", "3", "--audit-view"]),
 ("dupid.html", "FME-002 duplicate HU identifier", "examples/pharma_flow.json", ["--seeds", "3", "--dupid-view"]),
 ("negstock.html", "FME-004 negative available quantity (race)", "examples/pharma_flow.json", ["--seeds", "3", "--negstock-view"]),
 ("stockcount.html", "FME-003 stock mismatch (cycle count)", "examples/pharma_flow.json", ["--seeds", "3", "--stock-days", "3,14", "--stock-view"]),
 ("hushscan.html", "FME-001 wrong HU scanned", "examples/pharma_flow.json", ["--seeds", "3", "--scan-probs", "0.01,0.05", "--scan-view"]),
 ("labelmis.html", "FME-027 wrong label association", "examples/pharma_flow.json", ["--seeds", "3", "--label-detect", "0.5,0.9", "--label-view"]),
 ("caldue.html", "FME-019 calibration overdue", "examples/pharma_flow.json", ["--seeds", "3", "--caldue-late", "5,20", "--caldue-view"]),
 ("rework.html", "Repeat probability sweep (rework)", "examples/pharma_flow.json", ["--seeds", "3", "--rework-probs", "0,0.2,0.4", "--rework-view"]),
 ("calib2.html", "Two-parameter calibration (identifiability)", "examples/pharma_flow.json", ["--seeds", "3", "--calib2-view"]),
 ("little.html", "Little's law check", "examples/pharma_flow.json", ["--seeds", "4", "--little-view"]),
 ("pmsweep.html", "Preventive-maintenance interval sweep", "examples/pm_b.json", ["--seeds", "5", "--pm-intervals", "50,150,600", "--pm-sweep"]),
 ("crn.html", "Same seeds or not (common random numbers check)", "examples/whatif_a.json", ["--whatif", "examples/whatif_b.json", "--seeds", "8", "--crn-view"]),
 ("conwip.html", "CONWIP card sweep", "examples/conwip.json", ["--seeds", "5", "--cards", "2,4,8,12", "--conwip-sweep"]),
 ("levers.html", "What to improve first (pharma)", "examples/pharma_flow.json", ["--seeds", "8", "--levers-view"]),
 ("levers_automotive.html", "What to improve first (automotive)", "examples/automotive.json", ["--seeds", "8", "--levers-view"]),
 ("levers_food.html", "What to improve first (food)", "examples/food.json", ["--seeds", "8", "--levers-view"]),
 ("levers_home_care.html", "What to improve first (home care)", "examples/home_care.json", ["--seeds", "8", "--levers-view"]),
 ("roadmap_automotive.html", "Road map of improvements (automotive)", "examples/automotive.json", ["--seeds", "4", "--roadmap-view"]),
 ("informe_farmaceutica.html", "Executive report in Spanish (pharma)", "examples/pharma_flow.json", ["--seeds", "8", "--report"]),
 ("capacity_automotive.html", "How much the plant can take (automotive)", "examples/automotive.json", ["--seeds", "4", "--capacity-view"]),
 ("stops_automotive.html", "What if a resource stops (automotive)", "examples/automotive.json", ["--seeds", "4", "--stop-view"]),
 ("levers_assembly.html", "What to improve first (bicycles, where people are the limit)", "examples/assembly.json", ["--seeds", "8", "--levers-view"]),
 ("combination_automotive.html", "The best combination of improvements (automotive)", "examples/automotive.json", ["--seeds", "4", "--combine-max", "2", "--combine-view"]),
 ("orders_automotive.html", "Which orders will be late (automotive)", "examples/automotive.json", ["--orders", "examples/orders.csv", "--orders-start", "2027-01-11 06:00", "--seeds", "20", "--orders-view"]),
 ("sensitivity.html", "One-at-a-time sensitivity (tornado)", "examples/pharma_flow.json", ["--seeds", "6", "--sens-view"]),
 ("pareto.html", "Pareto of lost hours", "examples/pm_b.json", ["--pareto-view"]),
 ("pm.html", "Preventive maintenance what-if", "examples/pm_a.json", ["--whatif", "examples/pm_b.json", "--seeds", "20", "--whatif-view"]),
]
EXTRA = {"guard.html": ["--guards", "24,72,168", "--seeds", "10"]}

# The titles of the advanced list, in Spanish like the cover. The pages themselves are in English, except those in SPANISH.
TITLES = {
 "dashboard.html": "Planta animada con panel de datos", "plant.html": "Planta en 2D", "plant3d.html": "Cinco fábricas en 3D", "automotive.html": "Automoción: planta con panel", "food.html": "Yogures: planta con panel",
 "home_care.html": "Detergentes: planta con panel", "assembly.html": "Bicicletas: planta con panel", "kpis.html": "Indicadores a partir de los eventos", "handling.html": "Estados de cada unidad de carga", "transport.html": "Transportes y carretillas",
 "quality.html": "Estado de calidad de los lotes", "process.html": "Señales de proceso", "whatif.html": "Comparar dos plantas, A y B", "mqtt.html": "Mensajes MQTT y OPC UA", "energy.html": "Energía", "flow.html": "Mapa de calor, flujo y Gantt", "oee.html": "OEE",
 "bottleneck.html": "Cuello de botella que se mueve", "calibrate.html": "Calibrar el modelo con datos conocidos", "dispatch.html": "Colas: por llegada o por producto", "guard.html": "Límite de espera al agrupar productos", "due.html": "Colas: por llegada o por fecha de entrega",
 "rules.html": "Cuatro reglas de cola comparadas", "warmup.html": "Cuánto tarda la simulación en estabilizarse", "reps.html": "Cuántas simulaciones hacen falta", "yield.html": "Umbral de rendimiento", "expiry.html": "Límite de tiempo en espera",
 "entry.html": "Errores al teclear datos", "printer.html": "Impresora de etiquetas parada", "backuptest.html": "Copias de seguridad y restauración", "interlock.html": "Enclavamiento que salta en una fase", "presence.html": "Falta la lectura de presencia",
 "clockskew.html": "Relojes descuadrados", "seqbuffer.html": "Mensajes desordenados", "scalesettle.html": "Báscula inestable", "ganttcap.html": "Gantt de cada máquina", "qualpool.html": "Tarea hecha por alguien sin cualificar", "authcheck.html": "Operación sin autorización",
 "auditfail.html": "Fallo al guardar el registro de auditoría", "dupid.html": "Identificador duplicado", "negstock.html": "Existencias negativas", "stockcount.html": "Descuadre de existencias", "hushscan.html": "Lectura de una unidad equivocada", "labelmis.html": "Etiqueta equivocada",
 "caldue.html": "Calibración vencida", "rework.html": "Repetir trabajo", "calib2.html": "Calibrar dos parámetros a la vez", "little.html": "Ley de Little", "pmsweep.html": "Cada cuánto hacer mantenimiento preventivo", "crn.html": "Las mismas semillas o distintas",
 "conwip.html": "Cuántos lotes dejar entrar a la vez", "levers.html": "Qué mejorar primero (farmacéutica)", "levers_automotive.html": "Qué mejorar primero (automoción)", "levers_food.html": "Qué mejorar primero (yogures)", "levers_home_care.html": "Qué mejorar primero (detergentes)",
 "roadmap_automotive.html": "Hoja de ruta de mejoras (automoción)", "informe_farmaceutica.html": "Informe ejecutivo (farmacéutica)", "capacity_automotive.html": "Cuánto aguanta la planta (automoción)", "stops_automotive.html": "Y si se para una máquina (automoción)",
 "levers_assembly.html": "Qué mejorar primero (bicicletas)", "combination_automotive.html": "La mejor combinación de mejoras (automoción)", "orders_automotive.html": "Qué pedidos llegarán tarde (automoción)", "sensitivity.html": "Qué dato influye más",
 "pareto.html": "Pareto de horas perdidas", "pm.html": "Con y sin mantenimiento preventivo",
}
SPANISH = {"plant3d.html", "informe_farmaceutica.html"}
GROUPS = {PLANT: "Ver la planta", LOGS: "Registros", RUN: "Analizar una simulación", MANY: "Comparar muchas simulaciones", FME: "Fallos y sus controles"}

INDEX = """<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Análisis avanzados de line-sim</title><style>
:root{color-scheme:light dark}body{font:17px/1.5 Barlow,system-ui,sans-serif;margin:0;color:light-dark(#17120d,#f6f1ec);background:light-dark(#fff,#17120d)}header{background:#ff4f00;color:#17120d;padding:14px 18px 26px}header>*,main{max-width:1080px;margin-inline:auto}main{padding:8px 18px 48px}
h1{margin:10px auto 6px;font-size:clamp(30px,5vw,44px);line-height:1.1}p{margin:0 auto}header a{font-weight:600;display:inline-flex;min-height:44px;align-items:center;color:inherit}h2{font-size:22px;margin:32px 0 8px}
ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,310px),1fr));gap:0 28px}li{border-top:1px solid light-dark(#ddd5cd,#40372f)}
li a,.bad{display:block;padding:11px 0;color:inherit;text-decoration:none}li a:hover{text-decoration:underline}small{color:light-dark(#655a50,#b9aea4)}.bad{color:light-dark(#b3141d,#ff8b80)}a:focus-visible{outline:3px solid #2f6fe0}</style></head><body>
<header><p><a href="index.html">Volver a la portada</a></p><h1>Análisis avanzados</h1><p>Plantas inventadas y datos ilustrativos. Las páginas están en inglés, salvo las que dicen «en español».</p></header><main>%s</main></body></html>"""


def _group(flags):
    """The group of a page in `plantsim --help`: that of the output it writes (always the last flag)."""
    return next(o.group for o in OUTPUTS if o.flag == flags[-1])


def build(out, root=None, pages=PAGES, workers=None):
    """Write the cover with the course (index.html), every advanced page and their list (avanzado.html); returns [(file, title, ok)]. Each page is one CLI call, several at a time."""
    root = root or os.path.dirname(data("examples"))
    out = os.path.abspath(out)
    os.makedirs(out, exist_ok=True)

    def one(item):
        name, title, cfg, flags = item
        dest = os.path.join(out, name)
        cmd = [sys.executable, "-m", "plantsim", os.path.join(root, cfg)] + flags + [dest] + EXTRA.get(name, [])
        r = subprocess.run(cmd, cwd=root, capture_output=True, text=True)
        if r.returncode:
            print(f"{name}: {r.stderr.strip()[-300:]}", file=sys.stderr)
        return name, title, r.returncode == 0 and os.path.exists(dest)

    with ThreadPoolExecutor(workers or os.cpu_count()) as pool:
        done = list(pool.map(one, pages))
    body = ""
    for group in (PLANT, LOGS, RUN, MANY, FME):
        items = [(n, t, ok) for (n, t, ok), pg in zip(done, pages) if _group(pg[3]) == group]
        if items:
            body += f"<h2>{html.escape(GROUPS[group])}</h2><ul>" + "".join(
                f'<li><a href="{html.escape(n)}">{html.escape(TITLES.get(n, t))}{" <small>en español</small>" if n in SPANISH else ""}</a></li>' if ok else f'<li><span class="bad">{html.escape(TITLES.get(n, t))} (ha fallado)</span></li>' for n, t, ok in items) + "</ul>"
    for name, text in (("avanzado.html", INDEX.replace("%s", body)), ("index.html", learn.render(len(pages)))):
        with open(os.path.join(out, name), "w", encoding="utf-8") as f:
            f.write(text)
    return done


def main(argv=None) -> int:
    args = sys.argv[1:] if argv is None else argv
    out = args[0] if args else "demo_out"
    res = build(out)
    for n, _t, ok in res:
        print(("ok   " if ok else "FAIL ") + n)
    print("open", os.path.join(out, "index.html"))
    return 0 if all(ok for _n, _t, ok in res) else 1


if __name__ == "__main__":
    sys.exit(main())
