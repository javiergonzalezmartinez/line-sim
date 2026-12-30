import contextlib, io, os, re, tempfile, unittest
from linesim.cli import load, main
from linesim.sim import simulate


class LineReport(unittest.TestCase):
    def test_report_is_offline_and_shows_the_simulated_numbers(self):
        with tempfile.TemporaryDirectory() as d, contextlib.redirect_stdout(io.StringIO()) as out:
            path = os.path.join(d, "r.html")
            self.assertEqual(main(["examples/line.json", "--out", path, "--sizes", "0,2"]), 0)
            with open(path, encoding="utf-8") as f:
                h = f.read()
        res = simulate(load("examples/line.json"))
        self.assertIn(f"{res.throughput:.1f} parts/h", h); self.assertIn(f"{res.throughput:.1f} parts/h", out.getvalue())
        self.assertIn("default-src 'none'", h); self.assertEqual(re.findall(r"(?:src|href)=", h), [])
        for s in res.stations:
            self.assertAlmostEqual(sum(s.shares(res.window).values()), 1.0, places=6)
            self.assertIn(s.name, h)
