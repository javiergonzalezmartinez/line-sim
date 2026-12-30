import os, re, tempfile, unittest
from plantsim import demo

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def read(*parts):
    with open(os.path.join(ROOT, *parts), encoding="utf-8") as f:
        return f.read()


class DemoTest(unittest.TestCase):
    def test_flags_in_the_documents_exist_in_cli(self):
        cli = read("plantsim", "cli.py") + read("plantsim", "lotlog.py")
        flags = set()
        for doc in (("README.md",), ("LEEME.md",), ("docs", "DETAILS.md"), ("docs", "OVERVIEW.md")):
            flags |= set(re.findall(r"`?python3? -m plantsim[^\n`]*|`examples/[^\n`]*", read(*doc)))
        used = set(f for l in flags for f in re.findall(r"(--[a-z][a-z0-9-]+)", l))
        self.assertTrue(used)
        for f in used - {"--help"}:
            self.assertIn('"%s"' % f, cli, f)

    def test_demo_builds_all_pages(self):
        with tempfile.TemporaryDirectory() as d:
            res = demo.build(d)
            self.assertTrue(all(ok for _, _, ok in res), res)
            self.assertEqual(len(res), len(demo.PAGES))
            self.assertIn("index.html", os.listdir(d))
            self.assertIn("illustrative", read(d, "index.html"))

if __name__ == "__main__":
    unittest.main()
