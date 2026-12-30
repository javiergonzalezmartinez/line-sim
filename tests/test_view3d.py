import re, unittest
from plantsim.cli import load
from plantsim.model import simulate
from plantsim.view import to_config
from plantsim.view3d import config, render


class View3dTests(unittest.TestCase):
    def test_page_is_complete_and_offline(self):
        h = render(load("examples/pharma_flow.json"))
        for k in ("THREE", "ORBIT", "ENGINE", "CONFIG", "APP"):
            self.assertFalse(f"%%{k}%%" in h, k)
        self.assertEqual(re.findall(r"<(?:script|link|img)[^>]+(?:src|href)=", h), [])
        self.assertTrue("default-src 'none'" in h)
        self.assertTrue("function simulate(P)" in h)
        self.assertFalse("module.exports={simulate" in h)
        self.assertTrue("no una integración SAP" in h)

    def test_buffers_become_an_option(self):
        c = config(load("examples/pharma_buffers.json"))
        self.assertTrue(c["bufOn"]); self.assertTrue(any("bufferOpt" in s for s in c["stages"]))
        self.assertFalse(config(load("examples/pharma_flow.json"))["bufOn"])

    def test_capacity_stage_keeps_its_kind_after_a_run(self):
        p = load("examples/pharma_capacity.json"); simulate(p)
        for f in (config, to_config):
            self.assertEqual({s["kind"] for s in config(p)["stages"] if s.get("capacity") is not None}, {"wait"})

    def test_other_layouts_are_refused(self):
        with self.assertRaises(ValueError):
            render(load("examples/pharma.json"))
