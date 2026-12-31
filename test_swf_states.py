import json
import struct
import tempfile
import unittest
from pathlib import Path
from unittest import mock
import zlib

import build_archive
import build_swf_states


def make_swf(xml_blobs: list[bytes], compressed: bool = True) -> bytes:
    """Build a minimal valid CWS or FWS SWF containing DefineBinaryData (tag 87) XMLs."""
    # Minimal RECT (nbits=1 -> 9 bits -> 2 bytes) + frameRate (2) + frameCount (2).
    body = bytearray(b"\x08\x00\x00\x18\x01\x00")
    for idx, blob in enumerate(xml_blobs, start=1):
        payload = struct.pack("<HI", idx, 0) + blob
        tag_type = 87
        length = len(payload)
        if length < 0x3F:
            body += struct.pack("<H", (tag_type << 6) | length)
        else:
            body += struct.pack("<HI", (tag_type << 6) | 0x3F, length)
        body += payload
    body += struct.pack("<H", 0)  # End tag

    if compressed:
        packed = zlib.compress(bytes(body))
        return b"CWS" + bytes([15]) + struct.pack("<I", len(body) + 8) + packed
    return b"FWS" + bytes([15]) + struct.pack("<I", len(body) + 8) + bytes(body)


class SwfStatesTests(unittest.TestCase):
    def test_multi_state_with_transitions_and_animation(self):
        assets = b"""
        <assets>
          <asset name="lamp_64_a_2_0" x="0" y="0"/>
          <asset name="lamp_64_a_2_1" x="0" y="0"/>
          <asset name="lamp_64_b_2_0" x="0" y="0"/>
        </assets>
        """
        vis = b"""
        <visualizationData type="lamp">
          <graphics>
            <visualization size="64" layerCount="2" angle="45">
              <animations>
                <animation id="0">
                  <animationLayer id="0"><frameSequence><frame id="0"/></frameSequence></animationLayer>
                </animation>
                <animation id="1">
                  <animationLayer id="0">
                    <frameSequence><frame id="0"/><frame id="1"/></frameSequence>
                  </animationLayer>
                </animation>
                <animation id="100" transitionTo="1">
                  <animationLayer id="0">
                    <frameSequence><frame id="0"/><frame id="1"/></frameSequence>
                  </animationLayer>
                </animation>
                <animation id="101" transitionTo="0">
                  <animationLayer id="0">
                    <frameSequence><frame id="1"/><frame id="0"/></frameSequence>
                  </animationLayer>
                </animation>
              </animations>
            </visualization>
          </graphics>
        </visualizationData>
        """
        swf = make_swf([assets, vis], compressed=True)
        parsed = build_swf_states.parse_swf_states(swf)
        self.assertEqual(parsed[:8], [[0, 1], [100, 101], 3, [2], 0, 2, 2, []])
        self.assertGreaterEqual(parsed[8], 1)

    def test_transition_only_animation_distinguishes_idle(self):
        assets = b"""
        <assets>
          <asset name="box_64_a_2_0" x="0" y="0"/>
          <asset name="box_64_a_2_1" x="0" y="0"/>
        </assets>
        """
        vis = b"""
        <visualizationData type="box">
          <graphics>
            <visualization size="64" layerCount="1" angle="45">
              <animations>
                <animation id="0">
                  <animationLayer id="0"><frameSequence><frame id="0"/></frameSequence></animationLayer>
                </animation>
                <animation id="1">
                  <animationLayer id="0"><frameSequence><frame id="1"/></frameSequence></animationLayer>
                </animation>
                <animation id="100" transitionTo="1">
                  <animationLayer id="0"><frameSequence><frame id="0"/><frame id="1"/></frameSequence></animationLayer>
                </animation>
              </animations>
            </visualization>
          </graphics>
        </visualizationData>
        """
        swf = make_swf([assets, vis])
        parsed = build_swf_states.parse_swf_states(swf)
        self.assertEqual(parsed[:8], [[0, 1], [100], 2, [2], 0, 1, 2, []])

        out = build_archive.compact(
            {"room:1": {"id": 1, "classname": "box", "revision": 50}},
            {"box:50": parsed},
        )
        flags = out["flags"]
        row = out["rows"][0]
        ht_bit = 1 << flags.index("hastransition")
        an_bit = 1 << flags.index("animated")
        idle_bit = 1 << flags.index("idleanimated")
        self.assertTrue(row[2] & ht_bit and row[1] & ht_bit)
        self.assertTrue(row[2] & an_bit and row[1] & an_bit)
        self.assertTrue(row[2] & idle_bit)
        self.assertFalse(row[1] & idle_bit)

    def test_static_single_state_without_animation_zero(self):
        assets = b'<assets><asset name="chair_64_a_2_0" x="0" y="0"/></assets>'
        vis = b"""
        <visualizationData type="chair">
          <graphics>
            <visualization size="64" layerCount="1" angle="45"/>
          </graphics>
        </visualizationData>
        """
        swf = make_swf([assets, vis], compressed=False)
        self.assertEqual(build_swf_states.parse_swf_states(swf)[:8], [[0], [], 0, [2], 0, 1, 1, []])

    def test_empty_state_zero_excluded_when_other_states_exist(self):
        assets = b"""
        <assets>
          <asset name="pole_64_a_2_0" x="0" y="0"/>
          <asset name="pole_64_b_2_0" x="0" y="0"/>
        </assets>
        """
        vis = b"""
        <visualizationData type="pole">
          <graphics>
            <visualization size="64" layerCount="2" angle="45">
              <animations>
                <animation id="0">
                  <animationLayer id="0"><frameSequence><frame id="NaN"/></frameSequence></animationLayer>
                  <animationLayer id="1"><frameSequence><frame id="NaN"/></frameSequence></animationLayer>
                </animation>
                <animation id="1">
                  <animationLayer id="0"><frameSequence><frame id="0"/></frameSequence></animationLayer>
                </animation>
                <animation id="2">
                  <animationLayer id="1"><frameSequence><frame id="0"/></frameSequence></animationLayer>
                </animation>
              </animations>
            </visualization>
          </graphics>
        </visualizationData>
        """
        swf = make_swf([assets, vis])
        self.assertEqual(build_swf_states.parse_swf_states(swf)[:8], [[1, 2], [], 0, [2], 0, 2, 1, []])

    def test_manifest_xml_is_ignored(self):
        manifest = b"""
        <manifest>
          <library><assets><asset name="x_64_a_0_0" mimeType="image/png"/></assets></library>
          <visualization size="64"><animations><animation id="99"/></animations></visualization>
        </manifest>
        """
        assets = b'<assets><asset name="box_64_a_2_0" x="0" y="0"/></assets>'
        vis = b'<visualizationData><graphics><visualization size="64" layerCount="1"/></graphics></visualizationData>'
        swf = make_swf([manifest, assets, vis])
        self.assertEqual(build_swf_states.parse_swf_states(swf)[:8], [[0], [], 0, [2], 0, 1, 1, []])

    def test_negative_state_ids_are_preserved(self):
        assets = b'<assets><asset name="score_64_a_2_0" x="0" y="0"/></assets>'
        vis = b"""
        <visualizationData type="score">
          <graphics>
            <visualization size="64" layerCount="1" angle="45">
              <animations>
                <animation id="-1"><animationLayer id="0"><frameSequence><frame id="0"/></frameSequence></animationLayer></animation>
                <animation id="0"><animationLayer id="0"><frameSequence><frame id="0"/></frameSequence></animationLayer></animation>
                <animation id="1"><animationLayer id="0"><frameSequence><frame id="0"/></frameSequence></animationLayer></animation>
              </animations>
            </visualization>
          </graphics>
        </visualizationData>
        """
        swf = make_swf([assets, vis])
        self.assertEqual(build_swf_states.parse_swf_states(swf)[:8], [[-1, 0, 1], [], 0, [2], 0, 1, 1, []])

    def test_corrupt_and_non_swf_return_none(self):
        self.assertIsNone(build_swf_states.parse_swf_states(b""))
        self.assertIsNone(build_swf_states.parse_swf_states(b"not a swf file"))
        self.assertIsNone(build_swf_states.parse_swf_states(b"CWS\x0f\x10\x00\x00\x00badzlib"))

    def test_build_archive_compact_merges_states_and_handles_missing(self):
        items = {
            "room:1": {
                "id": 1,
                "classname": "lamp*2",
                "name": "Lamp",
                "category": "lighting",
                "revision": 100,
                "rare": False,
                "partcolors": {"color": ["#ffffff"]},
            },
            "room:2": {
                "id": 2,
                "classname": "missing_furni",
                "name": "Missing",
                "category": "other",
                "revision": 200,
            },
            "room:3": {
                "id": 3,
                "classname": "trans_only",
                "name": "TransOnly",
                "category": "other",
                "revision": 300,
            },
        }
        swf_states = {
            "lamp:100": [[0, 1, 2], [100, 101], 3, [0, 2, 4], 15, 4, 12, ["BADGE", "COLOR1"], 42],
            "missing_furni:200": None,
            "trans_only:300": [[0, 1], [100], 2],
        }
        out = build_archive.compact(items, swf_states)
        cols = out["columns"]
        flags = out["flags"]
        by_key = {row[0]: row for row in out["rows"]}

        r1 = by_key["room:1"]
        self.assertEqual(r1[4 + cols.index("statecount")], 3)
        self.assertEqual(r1[4 + cols.index("maxstate")], 101)
        self.assertEqual(r1[4 + cols.index("states")], "0,1,2,100,101")
        self.assertEqual(r1[4 + cols.index("dircount")], 3)
        self.assertEqual(r1[4 + cols.index("dirs")], "0,2,4")
        self.assertEqual(r1[4 + cols.index("layercount")], 4)
        self.assertEqual(r1[4 + cols.index("maxframes")], 12)
        self.assertEqual(r1[4 + cols.index("tags")], "BADGE,COLOR1")
        self.assertEqual(r1[4 + cols.index("swfkb")], 42)
        for flag_name in ("hasshadow", "hasglow", "hasalpha", "hascolor"):
            bit = 1 << flags.index(flag_name)
            self.assertTrue(r1[2] & bit)
            self.assertTrue(r1[1] & bit)
        ht_bit = 1 << flags.index("hastransition")
        an_bit = 1 << flags.index("animated")
        idle_bit = 1 << flags.index("idleanimated")
        self.assertTrue(r1[2] & ht_bit)
        self.assertTrue(r1[1] & ht_bit)
        self.assertTrue(r1[2] & an_bit)
        self.assertTrue(r1[1] & an_bit)
        self.assertTrue(r1[2] & idle_bit)
        self.assertTrue(r1[1] & idle_bit)

        r2 = by_key["room:2"]
        self.assertIsNone(r2[4 + cols.index("statecount")])
        self.assertIsNone(r2[4 + cols.index("maxstate")])
        self.assertIsNone(r2[4 + cols.index("states")])
        self.assertFalse(r2[2] & ht_bit)
        self.assertFalse(r2[2] & an_bit)
        self.assertFalse(r2[2] & idle_bit)

        r3 = by_key["room:3"]
        self.assertTrue(r3[2] & an_bit and r3[1] & an_bit)
        self.assertTrue(r3[2] & idle_bit)
        self.assertFalse(r3[1] & idle_bit)

        # Backward compatibility when swf_states is omitted.
        out_legacy = build_archive.compact(items)
        r1_legacy = {row[0]: row for row in out_legacy["rows"]}["room:1"]
        self.assertIsNone(r1_legacy[4 + cols.index("statecount")])
        self.assertFalse(r1_legacy[2] & ht_bit)
        self.assertFalse(r1_legacy[2] & idle_bit)

    def test_legacy_exclusions_are_revision_specific(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "states.json"
            legacy = build_swf_states.SKIP_REVISIONS
            self.assertEqual(len(legacy), 15)
            path.write_text(json.dumps(dict.fromkeys(legacy | {"other:0"})))
            with (
                mock.patch.object(build_swf_states, "collect_active_keys",
                                  return_value=sorted(legacy | {"Chess:1", "other:0"})),
                mock.patch.object(build_swf_states, "fetch_and_parse",
                                  side_effect=lambda k, delay: (k, "ok", [[0], [], 0])) as fetch,
            ):
                build_swf_states.main(["--output", str(path), "--retry-errors", "--limit", "80"])
                self.assertCountEqual([call.args[0] for call in fetch.call_args_list], ["Chess:1", "other:0"])

    def test_rich_metadata_extraction(self):
        assets = b"""
        <assets>
          <asset name="glow_64_sd_0_0" x="0" y="0"/>
          <asset name="glow_64_a_0_0" x="0" y="0"/>
          <asset name="glow_64_a_4_0" x="0" y="0"/>
          <asset name="glow_64_b_0_0" x="0" y="0"/>
          <asset name="glow_64_c_0_0" x="0" y="0"/>
        </assets>
        """
        vis = b"""
        <visualizationData type="glow">
          <graphics>
            <visualization size="64" layerCount="3" angle="45">
              <layers>
                <layer id="0" tag="BADGE"/>
                <layer id="1" ink="ADD" alpha="180"/>
                <layer id="2" tag="THUMBNAIL"/>
              </layers>
              <directions>
                <direction id="0"/>
                <direction id="2"/>
                <direction id="4"><layer id="1" tag="GLOWDIR"/></direction>
              </directions>
              <colors>
                <color id="1"><colorLayer id="0" color="FF0000"/></color>
              </colors>
              <animations>
                <animation id="0">
                  <animationLayer id="1">
                    <frameSequence><frame id="0"/><frame id="1"/><frame id="2"/><frame id="3"/></frameSequence>
                  </animationLayer>
                </animation>
              </animations>
            </visualization>
          </graphics>
        </visualizationData>
        """
        swf = make_swf([assets, vis])
        parsed = build_swf_states.parse_swf_states(swf)
        self.assertEqual(len(parsed), build_swf_states.ENTRY_LEN)
        expected_vis = (
            build_swf_states.VIS_SHADOW
            | build_swf_states.VIS_GLOW
            | build_swf_states.VIS_ALPHA
            | build_swf_states.VIS_COLOR
        )
        self.assertEqual(
            parsed[:8],
            [[0], [], 1, [0, 2, 4], expected_vis, 3, 4, ["BADGE", "GLOWDIR", "THUMBNAIL"]],
        )
        self.assertGreaterEqual(parsed[8], 1)

    def test_retry_prioritizes_new_keys_and_preserves_cached_revisions(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp) / "states.json"
            full_b = [[0], [], 0, [2], 0, 1, 1, [], 1, "", ""]
            saved = {"a:1": None, "b:1": full_b}
            out.write_text(json.dumps(saved))
            args = ["--output", str(out), "--limit", "1", "--retry-errors"]
            with (
                mock.patch.object(build_swf_states, "collect_active_keys", return_value=["a:1", "b:2"]),
                mock.patch.object(build_swf_states, "fetch_and_parse",
                                  side_effect=lambda key, delay: (key, "ok", [[0], [], 0, [2], 0, 1, 1, [], 1, "", ""])) as fetch,
            ):
                build_swf_states.main(args)
                self.assertEqual(fetch.call_args.args[0], "b:2")
                build_swf_states.main(args)
                self.assertEqual(fetch.call_args.args[0], "a:1")
                build_swf_states.main(args)
                self.assertEqual(fetch.call_count, 2)
                self.assertEqual(build_swf_states.load_cache(out)["b:1"], saved["b:1"])

    def test_incremental_only_fetches_new_and_updated_revisions(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            site_dir = root / "site"
            state_dir = root / "state"
            hotel_dir = state_dir / "TR"
            site_dir.mkdir(parents=True)
            hotel_dir.mkdir(parents=True)
            index_path = site_dir / "index.json"
            index_path.write_text(json.dumps({"TR": {}}), encoding="utf-8")
            furni_path = hotel_dir / "furnidata.json"
            out_path = state_dir / "furnistatedata.json"

            full_a = [[0], [], 0, [2], 0, 1, 1, [], 1, "", ""]
            full_b = [[0, 1], [], 1, [0, 2], 1, 2, 3, [], 5, "", ""]
            furni_path.write_text(json.dumps({
                "room:1": {"classname": "a", "revision": 1},
                "room:2": {"classname": "b", "revision": 1},
            }), encoding="utf-8")
            out_path.write_text(json.dumps({
                "a:1": full_a,
                "b:1": full_b,
            }), encoding="utf-8")

            called = []

            def fake_fetch(key, delay=0.0):
                called.append(key)
                return (key, "ok", [[0], [], 0, [2], 0, 1, 1, [], 1, "", ""])

            with (
                mock.patch.object(build_swf_states, "INDEX_PATH", index_path),
                mock.patch.object(build_swf_states, "STATE_DIR", state_dir),
                mock.patch.object(build_swf_states, "fetch_and_parse", side_effect=fake_fetch),
            ):
                # 1) No changes -> zero fetches.
                rc1 = build_swf_states.main(["--output", str(out_path)])
                self.assertEqual(rc1, 0)
                self.assertEqual(called, [])

                # 2) a updates revision (1 -> 2), c is added, b stays unchanged.
                furni_path.write_text(json.dumps({
                    "room:1": {"classname": "a", "revision": 2},
                    "room:2": {"classname": "b", "revision": 1},
                    "room:3": {"classname": "c", "revision": 1},
                }), encoding="utf-8")
                rc2 = build_swf_states.main(["--output", str(out_path)])
                self.assertEqual(rc2, 0)
                self.assertEqual(set(called), {"a:2", "c:1"})

                saved = json.loads(out_path.read_text(encoding="utf-8"))
                self.assertEqual(set(saved.keys()), {"a:2", "b:1", "c:1"})
                self.assertEqual(saved["b:1"], full_b)

                # 3) Legacy 3-element entry triggers a one-time upgrade scan.
                saved["b:1"] = [[0, 1], [], 1]
                out_path.write_text(json.dumps(saved), encoding="utf-8")
                called.clear()
                rc3 = build_swf_states.main(["--output", str(out_path)])
                self.assertEqual(rc3, 0)
                self.assertEqual(called, ["b:1"])


if __name__ == "__main__":
    unittest.main()
