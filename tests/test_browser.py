"""The 3D page in a real browser: every panel, driven by a script inside the page. Needs Chrome or Chromium, and is skipped without one (GitHub has it)."""
import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest

from plantsim.cli import load
from plantsim.view3d import render

CHROME = next((p for p in map(shutil.which, ("google-chrome", "google-chrome-stable", "chromium", "chromium-browser")) if p), None)
START = """<script>self.__errors = []; addEventListener("error", e => __errors.push(e.message)); addEventListener("unhandledrejection", e => __errors.push(String(e.reason)));
{ const was = console.error; console.error = (...a) => { __errors.push(a.join(" ")); was(...a); }; } %s</script>"""
DRIVER = """<pre id="result"></pre><script>(async () => {
  const $ = i => document.getElementById(i), out = {}, sleep = t => new Promise(r => setTimeout(r, t)), until = async (f, what) => { for (let i = 0; i < 6000; i++) { if (f()) return; await sleep(20); } throw new Error("waited too long for " + what); };
  const type = (id, v) => { $(id).value = v; $(id).dispatchEvent(new Event("input", { bubbles: true })); $(id).dispatchEvent(new Event("change", { bubbles: true })); }, sim = () => self.__sim.s;
  try { await sleep(300); %s } catch (e) { out.failed = e.message + " " + e.stack; } out.errors = self.__errors; $("result").textContent = "RESULT" + JSON.stringify(out) + "END"; document.title = "done";
})();</script>"""


@unittest.skipUnless(CHROME, "no Chrome or Chromium here")
class BrowserTests(unittest.TestCase):
    def run_page(self, plants, script, webgl=False, before="self.Worker = undefined;"):
        """Without workers, so that the browser's virtual clock can run the whole script at once."""
        h = render([load(f"examples/{n}.json") for n in plants]).replace("<main>", START % before + "<main>", 1).replace("</body>", DRIVER % script + "</body>")
        with tempfile.TemporaryDirectory(**({"ignore_cleanup_errors": True} if sys.version_info >= (3, 10) else {})) as d:
            page = os.path.join(d, "page.html")
            with open(page, "w", encoding="utf-8") as f:
                f.write(h)
            gl = ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] if webgl else ["--disable-gpu", "--disable-3d-apis"]
            r = subprocess.run([CHROME, "--headless=new", "--no-sandbox", "--disable-dev-shm-usage", f"--user-data-dir={d}/profile", "--window-size=390,844", *gl, "--virtual-time-budget=600000", "--dump-dom", "file://" + page],
                               capture_output=True, text=True, timeout=240)
        m = re.search(r"RESULT(\{.*\})END</pre>", r.stdout, re.S)
        self.assertIsNotNone(m, r.stdout[-300:] + r.stderr[-800:])
        out = json.loads(html.unescape(m.group(1)))
        self.assertNotIn("failed", out)
        out["errors"] = [e for e in out["errors"] if webgl or "WebGL" not in e]      # without 3D the page says so and carries on
        self.assertEqual(out["errors"], [])
        return out

    def test_scene_builds_for_every_plant(self):
        o = self.run_page(("pharma_flow", "automotive", "food", "home_care", "assembly"), """
          out.message = !!$("msg"); out.lead = []; for (let i = 0; i < 5; i++) { $("t" + i).click(); await sleep(200); out.lead.push(+sim().R.leadDays.toFixed(2)); } out.wide = document.documentElement.scrollWidth <= innerWidth;""", webgl=True)
        self.assertEqual((o["message"], o["wide"]), (False, True))
        self.assertEqual(len(set(o["lead"])), 5)

    def test_a_link_opens_a_factory_the_editor_or_the_log_reader(self):
        for link, name, edit, hist in (("montaje", "Montaje: bicicletas", False, False), ("crear", None, True, False), ("historico", "Automoción: piezas estructurales", False, True)):
            o = self.run_page(("automotive", "assembly"), """out.name = $("name").textContent; out.edit = !$("edit").hidden; out.hist = !$("hist").hidden;""", before=f"self.Worker = undefined; location.hash = '{link}';")
            self.assertEqual((o["edit"], o["hist"]), (edit, hist), link)
            if name:
                self.assertEqual(o["name"], name)

    def test_editor_scenarios_and_challenge(self):
        o = self.run_page(("automotive", "food"), """
          $("tnew").click(); await sleep(500); out.steps = document.querySelectorAll("#eSteps details[data-n]").length; out.saved = $("eMsg").textContent; const was = sim().R.leadDays;
          type("e2hours", "6"); await sleep(600); out.changed = sim().R.leadDays !== was && sim().P.stages.some(s => s.hours === 6); type("e2hours", "-1"); await sleep(600); out.refused = $("eMsg").className;
          document.querySelector('#eSteps [data-a=add][data-n="2"]').click(); await sleep(500); out.added = document.querySelectorAll("#eSteps details[data-n]").length;
          $("t0").click(); await sleep(200); out.goal = $("rGoal").textContent; const tick = w => { const i = [...document.querySelectorAll("#rList label")].find(l => l.textContent.includes(w)).querySelector("input"); i.click(); };
          tick("Cambio de producto a la mitad: Estampación"); tick("mismo producto"); tick("Espera en bobinas"); $("rGo").click(); await until(() => /Conseguido|te faltan/.test($("rMsg").textContent), "the challenge"); out.game = $("rMsg").textContent;
          type("rule", "same_product_first"); await sleep(300); $("sSave").click(); await until(() => document.querySelectorAll("#sList li").length === 2 && $("sMsg").hidden, "the scenarios"); out.scenario = $("sList").textContent;""")
        self.assertEqual((o["steps"], o["saved"], o["changed"], o["refused"], o["added"]), (5, "Guardada en este navegador.", True, "bad", 6))
        self.assertIn("1,5 días", o["goal"])
        self.assertIn("Conseguido", o["game"])
        self.assertIn("Colas: primero el mismo producto", o["scenario"])

    def test_gantt_limit_and_stops(self):
        import base64
        from tests.test_limits import ONE, workbook
        o = self.run_page(("automotive",), """
          const cv = $("gantt"), px = () => { const d = cv.getContext("2d").getImageData(0, 0, cv.width, cv.height).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i]) n++; return n; };
          out.drawn = px() > 2000; const b = cv.getBoundingClientRect(); cv.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: b.left + 150, clientY: b.top + 96 })); out.said = $("gSay").textContent; $("gSpan").children[2].click(); out.week = px() > 2000;
          $("cGo").click(); await until(() => !$("cGo").disabled, "the limit"); out.limit = $("cOut").textContent; $("xH").value = "24"; $("xGo").click(); await until(() => !$("xGo").disabled, "the stops"); out.stops = $("xOut").textContent; $("xOut").querySelectorAll("button")[2].click(); out.second = $("xName").textContent;
          const s = $("cOut").querySelector("svg"), q = s.getBoundingClientRect(); s.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: q.left + q.width * .5 })); out.point = $("cOut").querySelector(".read").textContent;
          $("thist").click(); const raw = Uint8Array.from(atob("%s"), c => c.charCodeAt(0)), dt = new DataTransfer(); dt.items.add(new File([raw], "libro.xlsx")); $("hFile").files = dt.files; $("hFile").dispatchEvent(new Event("change")); await until(() => /libro/.test($("hMsg").textContent), "the workbook"); out.book = $("hMsg").textContent;""" % base64.b64encode(workbook(ONE)).decode())
        self.assertTrue(o["drawn"] and o["week"])
        self.assertIn("Estampación", o["said"])
        self.assertRegex(o["limit"], r"Puede dar unos 10\d lotes.*Lo más ocupado cerca del límite es Estampación")
        self.assertIn("Lo que más duele es que se pare Estampación", o["stops"])
        self.assertNotEqual(o["second"], "Estampación")
        self.assertRegex(o["point"], r"^Al \d+ %: entran")
        self.assertIn("filas. Pulsa", o["book"])

    def test_log_and_report(self):
        o = self.run_page(("home_care", "automotive"), """
          $("thist").click(); $("hMake").click(); out.empty = $("hMsg").textContent; $("hTry").click(); out.rows = $("hText").value.split("\\n").length; $("hMake").click(); await until(() => $("hOut").querySelector("table"), "the log"); out.fit = $("hOut").textContent; out.name = $("name").textContent;
          $("pGo").click(); await until(() => !$("pSave").hidden, "the report"); out.report = $("pOut").textContent; const b = URL.createObjectURL; let made; URL.createObjectURL = x => { made = x; return b(x); }; $("pSave").click(); await until(() => made, "the file"); out.pdf = (await made.text()).slice(0, 8); out.kind = made.type; out.note = $("pMsg").textContent;""")
        self.assertIn("Elige un archivo", o["empty"])
        self.assertGreater(o["rows"], 1000)
        self.assertIn("Lotes por semana", o["fit"])
        self.assertEqual((o["name"], o["pdf"], o["kind"]), ("Planta desde un histórico", "%PDF-1.4", "application/pdf"))
        for words in ("Hoja de ruta", "Dónde se va el plazo", "Carga de cada recurso", "quien creó la planta"):
            self.assertIn(words, o["report"])

    def test_menu_people_orders_and_combination(self):
        o = self.run_page(("assembly", "automotive"), """
          const shown = () => [...document.querySelectorAll(".grp")].filter(d => !d.hidden).map(d => d.id).join(), go = g => document.querySelector(`#nav [data-g=${g}]`).click(); out.first = shown(); go("mejorar"); out.second = shown(); out.wide = document.documentElement.scrollWidth <= innerWidth;
          $("cSize").value = "2"; $("combo").click(); await until(() => !$("combo").disabled, "the combinations"); out.best = $("best").textContent;
          go("planta"); out.use = $("util").textContent; out.oee = $("oee").textContent; const kw = document.querySelectorAll("#kwList input"); kw[0].value = "20"; kw[1].value = "2,5"; for (const i of [kw[0], kw[1]]) i.dispatchEvent(new Event("change", { bubbles: true })); out.kwh = $("kwOut").textContent;
          $("edt").click(); await sleep(500); const box = () => document.querySelector('#ePeople [data-k="2"]'); box().value = "3"; box().dispatchEvent(new Event("change", { bubbles: true })); await sleep(500); out.night = JSON.stringify(sim().P.crews.Assemblers.shifts); out.saved = $("eMsg").textContent;
          type("e2hours", "45 min"); await sleep(600); out.minutes = sim().P.stages.filter(s => s.kind === "process")[1].hours; $("eClose").click();
          $("t1").click(); await sleep(200); go("pedidos"); $("oFrom").value = "2027-01-11T06:00"; $("oGo").click(); out.none = $("oMsg").textContent; $("oText").value = "pedido;producto;lotes;entrega\\nP1;larguero;2;25/01/2027 14:00\\nP2;travesaño;4;11/01/2027 07:00"; $("oGo").click(); await until(() => !$("oGo").disabled, "the orders"); out.orders = $("oOut").textContent;""")
        self.assertEqual((o["first"], o["second"], o["wide"]), ("g-planta", "g-mejorar", True))
        self.assertIn("Una persona más en cada turno: Montadores", o["best"])
        self.assertIn("Montadores (personas)", o["use"]); self.assertIn("OEE", o["oee"]); self.assertIn("kWh por lote bueno", o["kwh"])
        self.assertEqual((o["night"], o["saved"], o["minutes"]), ("[[6,14,6],[14,22,6],[22,6,3]]", "Guardada en este navegador.", .75))
        self.assertIn("Elige un archivo o pega la lista", o["none"])
        self.assertRegex(o["orders"], r"1 a tiempo, 0 en riesgo, 1 tarde"); self.assertIn("P2tardetravesaño, 4 lotes. Vence lun 11 ene 07:00", o["orders"])

    def test_a_fast_line_with_other_column_names(self):
        o = self.run_page(("automotive",), """
          const p = x => String(x).padStart(2, "0"), when = s => `2026-03-${p(2 + Math.floor(s / 86400))} ${p(Math.floor(s / 3600) % 24)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}`, rows = ["pieza;sitio;desde;hasta"];
          for (let d = 0; d < 5; d++) for (let i = 0; i < 480; i++) { const t = d * 86400 + 8 * 3600 + i * 60; rows.push(`${d}-${i};1;${when(t)};${when(t + 45 + i % 7)}`, `${d}-${i};2;${when(t + 55)};${when(t + 95 + i % 5)}`); }
          $("thist").click(); $("hText").value = rows.join("\\n"); $("hText").dispatchEvent(new Event("change")); out.ask = $("hMsg").textContent; out.open = $("hCols").open; [["lot", 0], ["stage", 1], ["start", 2], ["end", 3]].forEach(([k, v]) => { const s = document.querySelector(`#hCols [data-k=${k}]`); s.value = v; s.dispatchEvent(new Event("change", { bubbles: true })); });
          $("hMake").click(); await until(() => $("hOut").querySelector("table"), "the log"); out.fit = $("hOut").textContent; out.kpi = $("kpi").textContent; out.par = $("o0").textContent; out.enter = JSON.stringify(sim().P.release); out.shut = sim().P.stages[0].window;""")
        self.assertIn("No reconozco los nombres", o["ask"]); self.assertTrue(o["open"])
        self.assertIn("Plazo (minutos)", o["fit"]); self.assertRegex(o["kpi"], r"1,\d min"); self.assertRegex(o["par"], r"1,0 min|60 s")
        self.assertEqual((o["enter"], o["shut"]), ('{"window":[8,16]}', [8, 17]))


if __name__ == "__main__":
    unittest.main()
