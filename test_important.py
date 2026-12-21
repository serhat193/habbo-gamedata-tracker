import json
import unittest
from datetime import datetime, timezone
from unittest.mock import patch
import important as imp
import notify


class FeedTests(unittest.TestCase):
    def test_failed_scans_and_confirmation(self):
        state, feed, files = {}, {}, {"site/a":[["price","A","B"]],"site/b":[["price","B","A"]]}
        groups=[]
        index={"TR":{"external_variables":{"history":groups}}}
        def scan(stamp,ok=True):
            imp.build(index,files.__getitem__,files.__setitem__,state,feed,stamp,
                      {("TR","external_variables")} if ok else set())
            return feed["TR"]["external_variables"]["history"][0]["time"]
        groups.insert(0,dict(time="a",pages=["a"]))
        self.assertEqual(scan("a"),"a")
        groups.insert(0,dict(time="b",pages=["b"]))
        self.assertEqual(scan("b"),"a")
        self.assertEqual(scan("c",False),"a")
        self.assertEqual(scan("d"),"a")
        self.assertEqual(scan("e"),"e")
        self.assertEqual(scan("f"),"e")

    @patch("notify.send")
    def test_technical_change_never_sent(self, send):
        raw={"TR":{"external_variables":{"history":[{"time":"later","pages":["raw"]}]}}}
        summary={"TR":{"external_variables":{"history":[]}}}
        with patch("sys.argv",["notify.py","before","summary"]), patch.object(
            notify.Path,"read_text",side_effect=[json.dumps(x) for x in ({"TR":{}},raw,summary,summary)]
        ):
            self.assertFalse(notify.main())
        send.assert_not_called()

    def test_flicker(self):
        memory={}
        a,b,c=({"offerid":v,"name":"Petals"} for v in (23040,-1,29500))
        def step(x=None,y=None):
            return imp.stable("furnidata",[["room:1",x,y]] if x else [],memory)
        self.assertTrue(step(a,b))
        for _ in range(6):
            self.assertFalse(step(b,a))
            self.assertFalse(step(a,b))
        self.assertFalse(step(b,a))
        self.assertFalse(step())
        self.assertEqual(step(),[["room:1",b,a]])
        self.assertTrue(step(a,c))
        self.assertFalse(step())

    def test_independent_changes(self):
        mem={}
        a={"bc":False,"name":"A"}
        b=dict(a,bc=True)
        imp.stable("furnidata",[["x",a,b]],mem)
        y=dict(a,name="B")
        result=imp.stable("furnidata",[["x",b,y],["other",a,b]],mem)
        self.assertEqual(result,[["x",b,dict(b,name="B")],["other",a,b]])
        self.assertEqual(imp.stable("external_variables",[["furnidata.load.url","x","y"]],{}),[])

    def test_history_rewind(self):
        files={"site/new":[["badge_name_A_B","Old","Now"]],
               "site/old":[["badge_desc_A_B","First","Second"]],
               "state/TR/external_texts.json":{"badge_name_A_B":"Now","badge_desc_A_B":"Second"}}
        index={"TR":{"external_texts":{"history":[dict(time=t,pages=[t]) for t in ["new","old"]]}}}
        feed,cache={},{}
        for _ in range(2):
            imp.build(index,files.__getitem__,files.__setitem__,cache,feed)
        self.assertEqual(len(feed["TR"]["external_texts"]["history"]),2)
        row=files["site/important/TR/external_texts/old-0.json"][0]
        self.assertEqual(row[2]["name"],"Old")
        self.assertEqual(row[3]["code"],"A_B")
        self.assertIn("Second",notify.preview("external_texts",row))

    def test_quests(self):
        rows=[[f"quests.{name}.123.{key}",None,key] for name in ["a","b"]
              for key in ["name","hint","chaincaption","chaininfo"]]
        result=list(imp.grouped(rows,{}))
        self.assertEqual(len(result),4)
        payload=notify.payload("TR",{"external_texts":result},datetime.now(timezone.utc))
        self.assertIn("Görev zinciri",json.dumps(payload,ensure_ascii=False))
