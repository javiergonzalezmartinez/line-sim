"""The command line: every registered output runs, options are respected, mistakes give one clear line."""
import contextlib, io, json, os, tempfile, unittest

from plantsim import cli, page

EX = "examples/"
FAST = {"--reps-view": ["--max-reps", "5"], "--calibrate-view": ["--calibrate-truth", "10"], "--rework-view": ["--rework-probs", "0,0.2"],
        "--pm-sweep": ["--pm-intervals", "100"], "--conwip-sweep": ["--cards", "6"], "--dispatch-sweep": ["--guards", "24"], "--whatif-view": ["--whatif", EX + "pharma_flow.json"],
        "--orders-view": ["--orders", "examples/orders.csv", "--orders-start", "2027-01-11 06:00"], "--combine-view": ["--combine-max", "2"]}
CONFIG = {"--rules-sweep": "rules.json", "--process-view": "dashboard_demo.json", "--process-values": "dashboard_demo.json"}


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()


def run(*args):
    out, err = io.StringIO(), io.StringIO()
    with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
        rc = cli.main([str(a) for a in args])
    return rc, out.getvalue(), err.getvalue()


class EveryOutput(unittest.TestCase):
    def check(self, config):
        with tempfile.TemporaryDirectory() as d:
            for o in cli.OUTPUTS:
                if o.flag == "--view3d" and config == "seed_scenario.json":
                    continue                                        # that plant has another floor plan
                with self.subTest(o.flag, config=config):
                    path = os.path.join(d, "new folder", o.dest)
                    rc, out, err = run(EX + CONFIG.get(o.flag, config), "--seeds", 3, o.flag, path, *FAST.get(o.flag, []))
                    self.assertEqual((rc, err), (0, ""))
                    self.assertIn(path, out)
                    text = read(path)
                    self.assertGreater(len(text), 200)
                    if o.is_page:
                        self.assertIn("viewport", text)
                        self.assertNotIn(">nan", text.lower())

    def test_with_rack_positions(self):                              # a wait stage with a capacity
        self.check("pharma_capacity.json")

    def test_with_finite_buffers_and_another_plant(self):            # event-driven engine, no stage called Coating
        self.check("seed_scenario.json")


class Options(unittest.TestCase):
    def test_an_explicit_number_of_seeds_is_used_as_given(self):
        seen = []
        real = cli.OUTPUTS
        try:
            cli.OUTPUTS = [cli.Output("--little-view", "", cli.MANY, (), lambda c, p: seen.append(c.seeds(8)) or "<html><head></head></html>", True)]
            with tempfile.TemporaryDirectory() as d:
                for extra in ([], ["--seeds", 20], ["--seeds", 55]):
                    run(EX + "pharma.json", "--little-view", os.path.join(d, "x"), *extra)
        finally:
            cli.OUTPUTS = real
        self.assertEqual(seen, [8, 20, 55])

    def test_what_if_compares_what_both_scenarios_have(self):
        rc, out, _ = run(EX + "due_edd.json", "--whatif", EX + "pharma_flow.json", "--seeds", 2, "--whatif-view", os.devnull)
        self.assertEqual(rc, 0); self.assertIn("Throughput", out); self.assertNotIn("Tardy", out)

    def test_help_lists_every_output_with_its_text(self):
        with self.assertRaises(SystemExit), contextlib.redirect_stdout(io.StringIO()) as out:
            cli.main(["--help"])
        for o in cli.OUTPUTS:
            self.assertIn(o.flag, out.getvalue()); self.assertTrue(o.help and all(x.help for x in o.opts), o.flag)


class Mistakes(unittest.TestCase):
    def config(self, change):
        d = json.loads(read(EX + "pharma.json")); change(d)
        f = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False); json.dump(d, f); f.close()
        self.addCleanup(os.unlink, f.name)
        return f.name

    def fails(self, *args, says):
        rc, _, err = run(*args)
        self.assertEqual(rc, 2); self.assertIn(says, err); self.assertNotIn("Traceback", err)

    def test_config_mistakes(self):
        self.fails("nowhere.json", says="cannot read nowhere.json")
        self.fails("README.md", says="not valid JSON")
        self.fails(self.config(lambda d: d["stages"][0].update(server=2)), says="did you mean 'servers'?")
        self.fails(self.config(lambda d: d.pop("products")), says="missing key 'products'")
        self.fails(self.config(lambda d: d["stages"][0].update(retest_p=1)), says="retest_p")

    def test_a_misspelled_plant_key_is_reported_but_does_not_stop(self):
        rc, _, err = run(self.config(lambda d: d.update(warmpu=5)))
        self.assertEqual(rc, 0); self.assertIn("did you mean 'warmup'?", err)

    def test_shipped_examples_have_no_unknown_keys(self):
        for f in sorted(x for x in os.listdir("examples") if x.endswith(".json")):
            if f.endswith(".json") and "stages" in json.loads(read(EX + f)):
                self.assertEqual(run(EX + f)[2], "", f)

    def test_option_mistakes(self):
        flow = EX + "pharma_flow.json"
        self.fails(flow, "--yield-view", "x", "--yield-stage", "Coatin", says="choose one of")
        self.fails(flow, "--rules-sweep", "x", says="due_h")
        self.fails(flow, "--process-view", "x", says="process_values")
        self.fails(flow, "--rework-view", "x", "--seeds", 1, says="at least 2")
        self.fails(flow, "--expiry-view", "x", "--expiry-limits", "a,b", says="comma-separated numbers")
        self.fails(flow, "--whatif-view", "x", says="--whatif")


class Pages(unittest.TestCase):
    def test_finish_makes_a_page_readable_on_a_phone_without_touching_the_content(self):
        h = page.finish("<!doctype html><html><head><title>t</title></head><body><svg width=\"860\" height=\"400\"><rect width=\"5\"/></svg><svg width=420 height=44></svg><svg viewBox=\"0 0 1 1\" width=\"9\" height=\"9\"></svg></body></html>")
        self.assertIn('viewBox="0 0 860 400"', h); self.assertIn('viewBox="0 0 420 44"', h)
        self.assertEqual(h.count("viewBox"), 3); self.assertIn("width=device-width", h); self.assertEqual(page.finish(h), h)


class Resources(unittest.TestCase):
    def test_states_of_a_stage_add_up_and_match_the_simulator(self):
        from plantsim.kpis import resource_kpis
        from plantsim.model import simulate
        for name in ("pharma_buffers.json", "pm_b.json", "pharma_material.json"):
            p = cli.load(EX + name); r = simulate(p)
            for row in resource_kpis(p, r):
                self.assertAlmostEqual(sum(v for k, v in row.items() if k not in ("stage", "KPI-025 rework")), 1.0, places=6)
                st = next(s for s in r.stats if s.name == row["stage"])
                self.assertAlmostEqual(row["KPI-009 setup"] * st.servers * r.window, st.setup, places=6)


if __name__ == "__main__":
    unittest.main()
