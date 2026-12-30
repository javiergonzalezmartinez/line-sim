import os, re, unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class T(unittest.TestCase):
    def setUp(self):
        text = ""
        for name in ("README.md", "docs/GALLERY.md", "docs/DETAILS.md"):
            with open(os.path.join(ROOT, name), encoding="utf-8") as f:
                text += f.read()
        self.refs = set(re.findall(r"\((?:docs/)?img/([\w\-]+\.png)\)", text))
        self.files = set(f for f in os.listdir(os.path.join(ROOT, "docs", "img")) if f.endswith(".png"))

    def test_every_reference_exists(self):
        self.assertEqual(self.refs - self.files, set())

    def test_every_image_is_shown_somewhere(self):
        self.assertEqual(self.files - self.refs, set())

    def test_images_are_small(self):
        for f in self.files:
            self.assertLess(os.path.getsize(os.path.join(ROOT, "docs", "img", f)), 150_000, f)
