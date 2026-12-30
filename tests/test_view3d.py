import json, os, re, unittest
from plantsim.cli import load
from plantsim.model import simulate
from plantsim.view import to_config
from plantsim.view3d import config, render


class View3dTests(unittest.TestCase):
    def test_page_is_complete_and_offline(self):
        h = render(load("examples/pharma_flow.json"))
        for k in ("THREE", "ORBIT", "MACHINES", "ENGINE", "CONFIG", "LAB", "EDITOR", "LOTLOG", "PDF", "TOOLS", "LIMITS", "ORDERS", "USAGE", "APP"):
            self.assertFalse(f"%%{k}%%" in h, k)
        self.assertEqual(re.findall(r"<(?:script|link|img)[^>]+(?:src|href)=", h), [])
        self.assertTrue("default-src 'none'" in h)
        self.assertTrue("function simulate(P)" in h)
        self.assertFalse("module.exports={simulate" in h)
        self.assertTrue("no una integración SAP" in h)

    def test_editor_and_road_map_are_in_the_page(self):
        h = render(load("examples/automotive.json"))
        for words in ('id="engine"', "function labPanel(app)", "function editor(app)", 'id="eSteps"', 'id="road"', "worker-src blob:"):
            self.assertIn(words, h)
        ids = re.findall(r'\bid="([\w-]+)"', h[:h.index('<script id="engine"')])
        self.assertEqual(len(ids), len(set(ids)))
        js = "".join(open(f"plantsim/view3d/{f}.js", encoding="utf-8").read() for f in ("lab", "editor", "lotlog", "tools", "limits", "orders", "usage", "app"))
        made = set(ids) | {"engine", "ap", "no", "co", "back", "all", "r"} | set(re.findall(r'id="([\w-]+?)(?:\$\{|")', js))
        self.assertEqual([i for i in set(re.findall(r'\$\("([\w-]+)"\)', js)) if i not in made], [])

    def test_buffers_become_an_option(self):
        c = config(load("examples/pharma_buffers.json"))
        self.assertTrue(c["bufOn"]); self.assertTrue(any("bufferOpt" in s for s in c["stages"]))
        self.assertFalse(config(load("examples/pharma_flow.json"))["bufOn"])

    def test_capacity_stage_keeps_its_kind_after_a_run(self):
        p = load("examples/pharma_capacity.json"); simulate(p)
        for f in (config, to_config):
            self.assertEqual({s["kind"] for s in config(p)["stages"] if s.get("capacity") is not None}, {"wait"})

    def test_any_plant_and_several_in_one_page(self):
        names = ("pharma", "seed_scenario", "automotive", "food", "home_care", "assembly")          # the first one has no floor plan at all
        h = render([load(f"examples/{n}.json") for n in names])
        plants = json.loads(re.search(r"^<script>const PLANTS=(.*);</script>$", h, flags=re.M).group(1).replace("<\\/", "</"))
        self.assertEqual(len(plants), len(names))
        for p in plants:
            rooms = {l["id"] for l in p["layout"]}
            for s in p["stages"]:
                self.assertTrue(s["kind"] == "move" or s["loc"] in rooms, s["name"])

    def test_every_machine_and_load_named_in_the_examples_has_a_shape(self):
        with open("plantsim/view3d/machines.js", encoding="utf-8") as f:
            js = f.read()
        shapes = set(re.findall(r"^  (\w+)\(g(?:, c)?\) \{", js, flags=re.M)) | set(re.findall(r"^  (\w+)\(\) \{", js, flags=re.M))
        for f in sorted(x for x in os.listdir("examples") if x.endswith(".json")):
            for s in json.loads(read("examples/" + f)).get("stages", []):
                for key in ("machine", "load"):
                    if key in s:
                        self.assertIn(s[key], shapes, (f, s["name"]))


def read(path):
    with open(path, encoding="utf-8") as f:
        return f.read()
