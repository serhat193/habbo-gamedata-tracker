import unittest
from unittest.mock import patch
from pathlib import Path
import tempfile
import os
import tracker as t
from urllib.error import HTTPError, URLError
from unittest.mock import MagicMock


class FetchTests(unittest.TestCase):
    url = "https://www.habbo.com/gamedata/hashes2"

    def setUp(self):
        self.enterContext(patch("builtins.print"))

    @patch.object(t.time, "sleep")
    @patch.object(t, "urlopen")
    def test_recover(self, request, sleep):
        response = MagicMock()
        response.__enter__.return_value.status = 200
        response.__enter__.return_value.read.return_value = b"ok"
        request.side_effect = [URLError(TimeoutError("handshake timed out")),
                               HTTPError(self.url, 503, "busy", {"Retry-After": "5"}, None),
                               response]
        self.assertEqual(t.fetch(self.url), "ok")
        self.assertTrue(1 <= sleep.call_args_list[0].args[0] <= 2)
        self.assertEqual(sleep.call_args_list[1].args[0], 5)

    @patch.object(t.time, "sleep")
    @patch.object(t, "urlopen")
    def test_failures_propagate(self, request, sleep):
        for error, attempts in [(URLError(t.ssl.SSLCertVerificationError()), 1),
                                (HTTPError(self.url, 403, "forbidden", {}, None), 1),
                                (TimeoutError(), 3)]:
            request.reset_mock()
            request.side_effect = error
            with self.assertRaises(type(error)):
                t.fetch(self.url)
            self.assertEqual(request.call_count, attempts)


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

    @patch("builtins.print", new=lambda *args, **kwargs: None)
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
