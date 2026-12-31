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
    def test_three_lessons_from_start_to_end(self):
        o = self.play("""
          out.cards = document.querySelectorAll("#list li").length; out.runs = [];
          for (const l of __learn.COURSE) {
            location.hash = "leccion-" + l.id; await until(() => $("lname").textContent === l.title && $("on"), "the lesson " + l.id); const r = { see: $("card").textContent };
            if (l.tap) { const b = [...document.querySelectorAll(".hits button")], n = l.rows.indexOf(l.focus); b[(n + 1) % b.length].click(); r.wrong = $("say").className; b[n].click(); r.right = $("say").className; }
            $("on").click(); $("opts").children[0].click(); $("on").click(); await until(() => $("on") && !$("on").disabled && $("res"), "the run"); r.tried = document.querySelectorAll("#res small").length;
            $("on").click(); await until(() => $("calc"), "the explanation"); r.why = $("card").textContent; const was = $("calc").textContent, k = $("k-" + l.tool.inputs[0].k); k.value = k.max; k.dispatchEvent(new Event("input", { bubbles: true })); r.moved = $("calc").textContent !== was;
            $("quiz").children[l.quiz.ok].click(); r.quiz = $("qs").className; r.wide = document.documentElement.scrollWidth <= innerWidth; out.runs.push(r);
          }
          location.hash = "aprender"; await until(() => !$("home").hidden, "the cover"); out.done = [...document.querySelectorAll("#list .btn")].map(b => b.textContent);""")
        self.assertEqual((o["cards"], o["done"]), (3, ["Repasar"] * 3))
        for r in o["runs"]:
            self.assertEqual((r.get("wrong", "say no"), r.get("right", "say yes"), r["tried"], r["moved"], r["quiz"], r["wide"]), ("say no", "say yes", 2, True, "say yes", True))
            for text in (r["see"], r["why"]):
                self.assertNotRegex(text, r"\{\w+\}|NaN|undefined")


if __name__ == "__main__":
    unittest.main()
