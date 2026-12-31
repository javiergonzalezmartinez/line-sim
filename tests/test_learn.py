"""The cover and the lessons: one offline file, and a whole lesson played in a real browser (skipped without Chrome)."""
import html, json, os, re, subprocess, sys, tempfile, unittest

from plantsim.learn import render
from tests.test_browser import CHROME, DRIVER, START


class LearnPage(unittest.TestCase):
    def test_page_is_complete_and_offline(self):
        h = render(7)
        self.assertEqual(re.findall(r"%%[A-Z]+%%", h), [])
        self.assertEqual(re.findall(r"<(?:script|link)[^>]+(?:src|href)=", h), [])
        self.assertIn("default-src 'none'", h); self.assertIn("7 análisis avanzados", h); self.assertNotIn("module.exports=", h)
        ids = re.findall(r'\bid="([\w-]+)"', h[:h.index("<script>")])
        self.assertEqual(len(ids), len(set(ids)))

    def play(self, script):
        h = render().replace("<body>", "<body>" + START % "", 1).replace("</body>", DRIVER % script + "</body>")
        with tempfile.TemporaryDirectory(**({"ignore_cleanup_errors": True} if sys.version_info >= (3, 10) else {})) as d:
            page = os.path.join(d, "page.html")
            with open(page, "w", encoding="utf-8") as f:
                f.write(h)
            r = subprocess.run([CHROME, "--headless=new", "--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu", f"--user-data-dir={d}/profile", "--window-size=500,844", "--virtual-time-budget=600000", "--dump-dom", "file://" + page],
                               capture_output=True, text=True, timeout=240)
        m = re.search(r"RESULT(\{.*\})END</pre>", r.stdout, re.S)
        self.assertIsNotNone(m, r.stdout[-300:] + r.stderr[-800:])
        out = json.loads(html.unescape(m.group(1)))
        self.assertNotIn("failed", out); self.assertEqual(out["errors"], [])
        return out

    @unittest.skipUnless(CHROME, "no Chrome or Chromium here")
    def test_lessons_from_start_to_end(self):
        """One lesson of each kind: a plant with a tap, a plant with a bet, and laboratories with different pictures."""
        o = self.play("""
          out.lessons = document.querySelectorAll('#map a[href^="#leccion-"]').length; out.runs = [];
          for (const id of ["prensa", "ritmo", "oee", "regresion"]) {
            const l = __learn.COURSE.find(x => x.id === id);
            location.hash = "leccion-" + id; await until(() => $("lname").textContent === l.title && $("on"), "the lesson " + id); const r = { see: $("card").textContent };
            if (l.tap) { const b = [...document.querySelectorAll(".hits button")], n = l.rows.indexOf(l.focus); b[(n + 1) % b.length].click(); r.wrong = $("say").className; b[n].click(); r.right = $("say").className; }
            $("on").click(); $("opts").children[0].click(); $("on").click(); await until(() => $("on") && !$("on").disabled && $("res"), "the run"); r.tried = [...document.querySelectorAll("#res em")].filter(e => e.textContent !== "Probar").length;
            $("on").click(); await until(() => $("calc"), "the explanation"); r.why = $("card").textContent; const was = $("calc").textContent, k = $("k-" + l.tool.inputs[0].k); k.value = k.max; k.dispatchEvent(new Event("input", { bubbles: true })); r.moved = $("calc").textContent !== was;
            for (const q of l.quiz) { document.querySelector('#quiz [data-i="' + q.ok + '"]').click(); r.quiz = document.querySelector("#quiz .say").className; document.querySelector(".nq").click(); }
            r.wide = document.documentElement.scrollWidth <= innerWidth; out.runs.push(r);
          }
          location.hash = "aprender"; await until(() => !$("home").hidden, "the cover"); out.sofar = $("sofar").textContent;""")
        self.assertEqual(o["lessons"], 40); self.assertIn("4 de 40", o["sofar"])
        for r in o["runs"]:
            self.assertEqual((r.get("wrong", "say no"), r.get("right", "say yes"), r["tried"], r["moved"], r["quiz"], r["wide"]), ("say no", "say yes", 2, True, "say yes", True))
            for text in (r["see"], r["why"]):
                self.assertNotRegex(text, r"\{\w+\.|NaN|undefined|…")

    @unittest.skipUnless(CHROME, "no Chrome or Chromium here")
    def test_the_other_rooms(self):
        o = self.play("""
          const at = async (h, id) => { location.hash = h; await until(() => $(id), h); };
          await at("practica-takt", "f"); $("ans").value = "0"; $("f").requestSubmit(); out.first = $("say").textContent; $("f").requestSubmit(); out.steps = $("sol").querySelectorAll("li").length;
          await at("glosario", "find"); const n = $("terms").children.length; $("find").value = "CUELLO"; $("find").dispatchEvent(new Event("input")); out.found = [n, $("terms").children.length];
          await at("examen-flujo", "qz"); const qs = __learn.COURSE.flatMap(l => l.quiz);
          for (let i = 0; i < 10; i++) { const q = qs.find(q => q.q.replace(/\\s/g, " ") === document.querySelector("#qz .q").textContent.replace(/\\s/g, " ")); document.querySelector('#qz [data-i="' + q.ok + '"]').click(); }
          out.exam = $("qz").textContent; location.hash = "repaso"; await until(() => $("all"), "the review"); out.review = $("pbody").textContent;
          for (const b of __learn.BLOCKS) __learn.book.exams[b.id] = 9; await at("diploma", "dip"); out.png = $("dl").href.slice(0, 22);
          await at("reto-bicis", "buy"); for (let m = 0; m < 6; m++) { $("buy").children[0].disabled || $("buy").children[0].click(); $("on").click(); } await until(() => $("re"), "the end of the challenge"); out.boss = $("card").textContent; out.wide = document.documentElement.scrollWidth <= innerWidth;""")
        self.assertEqual(o["first"], "Es más. Prueba otra vez."); self.assertEqual(o["steps"], 2)
        self.assertGreater(o["found"][0], 60); self.assertLess(o["found"][1], 8); self.assertGreater(o["found"][1], 0)
        self.assertIn("10 de 10. Aprobado", o["exam"]); self.assertIn("Dominas 0 de las 10", o["review"])
        self.assertEqual(o["png"], "data:image/png;base64,"); self.assertIn("60 planes al azar", o["boss"]); self.assertTrue(o["wide"])


if __name__ == "__main__":
    unittest.main()
