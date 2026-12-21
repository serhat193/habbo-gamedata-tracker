import unittest
from datetime import datetime, timezone
from unittest.mock import patch
import notify as n


class Notifications(unittest.TestCase):
    def test_no_replay(self):
        index = {"TR":{"external_texts":{"history":[{"pages":["unchanged"]}]}}}
        self.assertEqual(n.fresh(index,index,"TR"),{})
        self.assertEqual(n.fresh({},index,"COM"),{})

    def test_big_digest(self):
        sources={s:[["a"*200, "😀"*250, "@everyone"+chr(96)*3+"a"*300]]*300 for s in n.NAMES}
        sources["external_texts"].append(["badge_name_TEST",None,"Yeni rozet"])
        msg=n.payload("Sandbox",sources,datetime.now(timezone.utc))
        self.assertEqual(len(msg["embeds"]),1)
        text=msg["embeds"][0]["description"]
        self.assertLessEqual(n.units(text),4096)
        self.assertIn("Yeni rozet",text)
        self.assertIn("hotel=Sandbox&source=external_texts",text)
        self.assertNotIn("@everyone",text)
        self.assertEqual(msg["allowed_mentions"]["parse"],[])

    @patch("builtins.print")
    @patch("notify.send",side_effect=["1","2","3"])
    def test_one_per_channel(self,send,output):
        self.assertFalse(n.main(True))
        self.assertEqual(send.call_count,3)
        for args in send.call_args_list:
            self.assertIn("TEST",args.args[1]["embeds"][0]["title"])
