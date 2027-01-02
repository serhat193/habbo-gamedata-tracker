import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import build_avatar as avatar


class AvatarNames(unittest.TestCase):
    def test_nft_names(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "TR").mkdir()
            fd = {"settype:hd": {"type":"hd","paletteid":1}}
            libs = {}
            for i, code in enumerate(["face_U_tentacles_nft", "face_U_nftwukong",
                                      "face_U_mummy_nft", "face_U_generic"]):
                fd[f"settype:hd:{i}"] = {"id":i, "part":{"id":i,"type":"hd"}}
                libs[code] = [f"hd:{i}"]
            (root / "TR/figurepartlist_json.json").write_text(json.dumps(fd))
            catalogs = {"TR":{1:{"n":"Yerel","t":None}}, "COM":{1:{"n":"Local"},2:{"n":"Mummy"}}}
            with patch.object(avatar,"STATE",root), patch.object(avatar,"OUT",root), patch.object(
                avatar,"load_figuremap",return_value=libs), patch.object(avatar,"parse_figuredata_xml_colors",return_value={}):
                avatar.build_hotel("TR",{},catalogs)
            rows = json.loads((root/"TR.json").read_text("utf8"))["settypes"]["hd"]["sets"]
            self.assertEqual([s.get("t") for s in rows], ["nft","nft","nft",None])
            self.assertEqual([s.get("n") for s in rows], ["Tentacles","Yerel","Mummy",None])
            self.assertEqual([s["id"] for s in rows if s.get("inferred")], [0])
