import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import build_avatar as avatar
import build_swf_states as furni
from scan_status import record


class AutomationTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(tempfile.TemporaryDirectory()))
        self.enterContext(patch.object(avatar, "STATE", self.root))
        self.fetch = self.enterContext(patch.object(avatar, "fetch_text"))
        self.fetch.return_value = '<figuredata><colors><palette id="3"><color id="5">096e16</color></palette></colors></figuredata>'
        self.stats = dict(hits=0, downloads=0)

    def palette(self, host, token):
        url = f"https://{host}/gamedata/figuredata/{token*40}"
        return avatar.parse_figuredata_xml_colors({"external.figurepartlist.txt": ["http://www.habbo.com/gamedata/figuredata", url]}, self.stats)

    def test_shared_palette_and_rollback(self):
        for host, token in [("sandbox.habbo.com","a"), ("www.habbo.com","a"),
                            ("www.habbo.com.tr","b"), ("www.habbo.com.tr","a")]:
            self.assertEqual(self.palette(host, token), {"3:5": "096E16"})
        self.assertEqual(self.fetch.call_count, 2)
        self.assertEqual(self.stats, dict(hits=2, downloads=2))

    def test_bad_response_not_cached(self):
        self.palette("www.habbo.com", "a")
        path = self.root / "palettes" / ("a"*40 + ".json")
        path.write_text("invalid")
        self.palette("www.habbo.com", "a")
        self.assertEqual(self.fetch.call_count, 2)
        self.fetch.return_value = "<html/>"
        with self.assertRaises(ValueError):
            self.palette("www.habbo.com", "b")
        self.assertEqual(list(path.parent.iterdir()), [path])
        self.assertEqual(self.palette("www.habbo.com", "a"), {"3:5":"096E16"})

    def test_furniture_shared_until_revision_changes(self):
        index = self.root / "index.json"
        index.write_text(json.dumps(list(avatar.HOTELS)))
        for h in avatar.HOTELS:
            (self.root / h).mkdir()
            path = self.root / h / "furnidata.json"
            path.write_text('{"1":{"classname":"chair*2","revision":42}}')
        self.assertEqual(furni.collect_active_keys(index, self.root), ["chair:42"])
        path.write_text('{"1":{"classname":"chair","revision":43}}')
        self.assertEqual(furni.collect_active_keys(index, self.root), ["chair:42","chair:43"])

    def test_status_keeps_earlier_stages(self):
        path = self.root / "report.json"
        with patch.dict(os.environ, SCAN_REPORT=str(path)):
            record("scan", errors=[["TR"]])
            record("clothes", updated=2)
        data = json.loads(path.read_text())
        self.assertEqual(data["scan"]["errors"], [["TR"]])
        self.assertEqual(data["clothes"]["updated"], 2)
