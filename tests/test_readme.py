import os, re, unittest

ROOT = os.path.join(os.path.dirname(__file__), "..")


def read(name):
    with open(os.path.join(ROOT, name), encoding="utf-8") as f:
        return f.read()


class ReadmeTests(unittest.TestCase):
    def test_links_between_documents_exist(self):
        for name in ("README.md", "LEEME.md", "docs/DETAILS.md", "docs/OVERVIEW.md", "docs/GALLERY.md"):
            txt = read(name)
            for ref in re.findall(r"\]\(([^)\s]+)\)", txt):
                if ref.startswith("http"):
                    continue
                path, _, anchor = ref.partition("#")
                target = os.path.normpath(os.path.join(os.path.dirname(name), path)) if path else name
                self.assertTrue(os.path.exists(os.path.join(ROOT, target)), f"{name}: {ref}")
                if anchor:
                    heads = [re.sub(r"[^\w\- ]", "", h.lower()).strip().replace(" ", "-") for h in re.findall(r"^#+ (.+)$", read(target), flags=re.M)]
                    self.assertIn(anchor, heads, f"{name}: {ref}")

    def test_local_links_and_images_exist(self):
        txt = read("README.md")
        refs = re.findall(r"!\[[^\]]*\]\(([^)]+)\)", txt)
        self.assertGreaterEqual(len(refs), 9)
        for r in refs:
            if not r.startswith("http"):
                self.assertTrue(os.path.exists(os.path.join(ROOT, r)), r)

    def test_example_commands_use_existing_files(self):
        txt = read("README.md")
        for f in set(re.findall(r"examples/[\w.-]+\.json", txt)):
            self.assertTrue(os.path.exists(os.path.join(ROOT, f)), f)

    def test_honesty_statements_present(self):
        txt = read("README.md")
        for needle in ("not a real SAP integration", "illustrative", "synthetic", "Not modelled"):
            self.assertIn(needle.lower(), txt.lower())
