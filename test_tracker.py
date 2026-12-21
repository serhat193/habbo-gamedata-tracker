import unittest
from unittest.mock import patch
from pathlib import Path
import tempfile
import os
import tracker as t


class Tests(unittest.TestCase):
    def test_duplicates(self):
        self.assertEqual(t.parse("external_texts", "a=a=b\na=x\nb=y"),
                         t.parse("external_texts", "b=y\na=x\na=a=b"))

    def test_bad(self):
        for raw in ("", "<html>error</html>"):
            with self.assertRaises(ValueError):
                t.parse("external_variables", raw)
        with self.assertRaises(ValueError):
            t.changes(dict.fromkeys(range(100)), {1: "x"})

    def test_scan(self):
        cwd = Path.cwd()
        with tempfile.TemporaryDirectory() as temp:
            os.chdir(temp)
            try:
                self.exercise()
            finally:
                os.chdir(cwd)

    @patch.object(t, "HOTELS", {"TR": "test"})
    @patch.object(t, "PARSERS", {"external_texts": t.properties, "external_variables": t.properties})
    @patch.object(t, "fetch")
    def exercise(self, fetch):
        token = "a"
        def download(url):
            if url.endswith("hashes2"):
                return t.json.dumps({"hashes": [dict(name=k, hash=token*40,
                    url="https://test/gamedata/"+k) for k in t.PARSERS]})
            if token == "a":
                return "a=old\nb=removed"
            if "external_variables" in url:
                return ""
            return "a=new\nc=<script>"
        fetch.side_effect = download
        index = Path("site/index.json")
        self.assertFalse(t.scan())
        baseline = t.read(index)["TR"]
        self.assertFalse(baseline["external_texts"]["history"])
        self.assertFalse(t.scan())
        self.assertEqual(fetch.call_count, 4)
        token = "b"
        self.assertTrue(t.scan())
        current = t.read(index)["TR"]
        self.assertEqual(baseline["external_variables"], current["external_variables"])
        page = current["external_texts"]["history"][0]["pages"][0]
        self.assertEqual(t.read(t.SITE / page), [["a","old","new"],["b","removed",None],["c",None,"<script>"]])
