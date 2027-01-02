"""Incrementally patch per-category Layered WebP sprite atlases (v2) for the Avatar wardrobe.

Each clothing set stores 1 or more ordered 56x56 layer cells in the category's single
WebP atlas so Color 1, Color 2, and fixed-color details (buttons, buckles, eyes, etc.)
are tinted independently on the GPU with exact Habbo Z-order.

Reads existing site/avatar/thumbs/{cat}.webp + index.json directly so no separate
per-item cache directory is needed (ideal for GitHub Actions).
"""
from concurrent.futures import ThreadPoolExecutor, as_completed
from hashlib import sha256
from pathlib import Path
from urllib.request import Request, urlopen
import argparse
import json
import re
import struct
import time
import xml.etree.ElementTree as ET
import zlib

from PIL import Image, ImageDraw
from scan_status import record

CATS = ("hd", "hr", "ha", "he", "ea", "fa", "ch", "cc", "ca", "cp", "lg", "wa", "sh", "mc", "pt")
HEAD_TYPES = {"hd", "fc", "ey", "hr", "hrb", "ha", "he", "ea", "fa"}
NO_TINT_TYPES = {"ey", "ri", "li"}
DRAW_ORDER_2 = (
    "mcu", "li", "lh", "ls", "lc", "mcl", "ptl", "bd", "sh", "lg", "ch",
    "cp", "cc", "wa", "ca", "mc", "pt", "hd", "fc", "ey", "hr", "hrb", "ha",
    "he", "ea", "fa", "rh", "rs", "rc", "mcr", "ptr", "mco", "ri",
)
DRAW_ORDER_INDEX = {t: i for i, t in enumerate(DRAW_ORDER_2)}

FMT_VERSION = 2
CELL = 56
COLS = 16
MAX_INNER = 54
HI_CELL = 56
HI_COLS = 16
HI_MAX_INNER = 54
FX_CELL = 56
FX_COLS = 16
FX_MAX_INNER = 50
HOTELS = ("TR", "COM", "Sandbox")
STATE_DIR = Path("state")
OUT_DIR = Path("site/avatar/thumbs")
HI_ATLAS_PATH = OUT_DIR / "handitems.webp"
FX_ATLAS_PATH = OUT_DIR / "effects.webp"
INDEX_PATH = OUT_DIR / "index.json"


def as_list(x):
    if x is None:
        return []
    return x if isinstance(x, list) else [x]


def parse_flash_client_url(ext_vars):
    raw = str(ext_vars.get("flash.client.url") or "").strip()
    if raw.startswith("//"):
        raw = "https:" + raw
    elif raw.startswith("http://"):
        raw = "https://" + raw[len("http://"):]
    if raw and not raw.endswith("/"):
        raw += "/"
    return raw


def fetch_bytes(url, timeout=12):
    last_err = None
    for attempt in range(3):
        try:
            req = Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urlopen(req, timeout=timeout) as resp:
                if resp.status != 200:
                    raise ValueError(f"HTTP {resp.status}")
                return resp.read()
        except Exception as exc:
            last_err = exc
            time.sleep(0.4 * (attempt + 1))
    raise last_err


def load_figuremap(client_url):
    cache_path = STATE_DIR / "TR" / "figuremap.json"
    if cache_path.exists():
        try:
            cached = json.loads(cache_path.read_text(encoding="utf8"))
            if cached.get("url") == client_url and cached.get("libs"):
                return cached["libs"]
        except Exception:
            pass
    xml_bytes = fetch_bytes(client_url + "figuremap.xml", timeout=20)
    root = ET.fromstring(xml_bytes.decode("utf-8-sig"))
    libs = {}
    for lib_el in root.findall("./lib"):
        lid = (lib_el.attrib.get("id") or "").strip()
        if not lid:
            continue
        parts = []
        for p in lib_el.findall("./part"):
            pt = (p.attrib.get("type") or "").strip()
            pid = (p.attrib.get("id") or "").strip()
            if pt and pid:
                parts.append(f"{pt}:{pid}")
        if parts:
            libs[lid] = parts
    cache_path.parent.mkdir(parents=True, exist_ok=True)
    cache_path.write_text(
        json.dumps({"url": client_url, "libs": libs}, ensure_ascii=False, separators=(",", ":")),
        encoding="utf8",
    )
    return libs


def parse_swf_lazy(raw, lib_id):
    if len(raw) < 8:
        raise ValueError("SWF too small")
    sig = raw[:3]
    if sig == b"CWS":
        body = zlib.decompress(raw[8:])
    elif sig == b"FWS":
        body = raw[8:]
    else:
        raise ValueError(f"Unsupported SWF signature: {sig!r}")

    nbits = body[0] >> 3
    rect_bytes = (5 + 4 * nbits + 7) // 8
    pos = rect_bytes + 4

    symbols = {}
    binaries = []
    bitmaps = {}

    blen = len(body)
    while pos + 2 <= blen:
        header = struct.unpack_from("<H", body, pos)[0]
        pos += 2
        tag_type = header >> 6
        tag_len = header & 0x3F
        if tag_len == 0x3F:
            if pos + 4 > blen:
                break
            tag_len = struct.unpack_from("<I", body, pos)[0]
            pos += 4
        if tag_type == 0:
            break
        end = pos + tag_len
        if end > blen:
            break

        if tag_type in (76, 56) and pos + 2 <= end:
            count = struct.unpack_from("<H", body, pos)[0]
            p = pos + 2
            for _ in range(count):
                if p + 2 > end:
                    break
                cid = struct.unpack_from("<H", body, p)[0]
                p += 2
                nul = body.find(b"\x00", p, end)
                if nul == -1:
                    break
                name = body[p:nul].decode("utf-8", "ignore")
                p = nul + 1
                if cid != 0:
                    symbols.setdefault(cid, []).append(name)
        elif tag_type == 87 and tag_len > 6:
            binaries.append(body[pos + 6:end])
        elif tag_type in (20, 36) and pos + 7 <= end:
            cid = struct.unpack_from("<H", body, pos)[0]
            fmt = body[pos + 2]
            w = struct.unpack_from("<H", body, pos + 3)[0]
            h = struct.unpack_from("<H", body, pos + 5)[0]
            dstart = pos + 7
            cts = 0
            if fmt == 3:
                if dstart >= end:
                    pos = end
                    continue
                cts = body[dstart] + 1
                dstart += 1
            if fmt in (3, 5) and 0 < w <= 2048 and 0 < h <= 2048:
                bitmaps[cid] = (tag_type, fmt, w, h, cts, body[dstart:end])
        pos = end

    offsets = {}
    aliases = {}
    manifest_name = lib_id
    animation_xml = None
    for b in binaries:
        txt = b.rstrip(b"\x00").strip().decode("utf-8", "ignore")
        if not txt.startswith("<") or "<!DOCTYPE" in txt.upper():
            continue
        try:
            root = ET.fromstring(txt)
        except ET.ParseError:
            continue
        root_tag = root.tag.split("}")[-1].lower()
        if root_tag == "animation":
            animation_xml = txt
            continue
        if root_tag != "manifest":
            continue
        lib_el = root.find(".//library")
        if lib_el is not None and lib_el.attrib.get("name"):
            manifest_name = lib_el.attrib["name"]
        for el in root.findall(".//asset"):
            name = el.attrib.get("name")
            if not name:
                continue
            ox = oy = 0
            for prm in el.findall("./param"):
                if prm.attrib.get("key") == "offset":
                    parts = (prm.attrib.get("value") or "0,0").split(",")
                    try:
                        ox = int(parts[0])
                        oy = int(parts[1])
                    except ValueError:
                        pass
                    break
            offsets[name] = (ox, oy)
        for el in root.findall(".//alias"):
            name = el.attrib.get("name")
            link = el.attrib.get("link")
            if name and link:
                aliases[name] = (
                    link,
                    el.attrib.get("fliph") in ("1", "true"),
                    el.attrib.get("flipv") in ("1", "true"),
                )

    def strip_prefix(sym):
        for pfx in (lib_id + "_", manifest_name + "_"):
            if sym.startswith(pfx):
                return sym[len(pfx):]
        idx = sym.find("_h_")
        if idx != -1:
            return sym[idx + 1:]
        return sym

    assets = {}
    for cid, desc in bitmaps.items():
        for sym in symbols.get(cid, ()):
            key = strip_prefix(sym)
            ox, oy = offsets.get(key) or offsets.get(sym) or (0, 0)
            assets[key] = (desc, ox, oy)

    return {"assets": assets, "aliases": aliases, "offsets": offsets, "decoded": {}, "animation_xml": animation_xml}


def decode_bitmap_pil(desc):
    tag_type, fmt, w, h, cts, zdata = desc
    is_l2 = tag_type == 36
    src = zlib.decompress(zdata)
    out = bytearray(w * h * 4)

    if fmt == 5:
        if len(src) < w * h * 4:
            return None
        for i in range(0, w * h * 4, 4):
            a = src[i] if is_l2 else 255
            if a == 0:
                continue
            if is_l2 and a < 255:
                out[i] = min(255, (src[i + 1] * 255 + a // 2) // a)
                out[i + 1] = min(255, (src[i + 2] * 255 + a // 2) // a)
                out[i + 2] = min(255, (src[i + 3] * 255 + a // 2) // a)
            else:
                out[i] = src[i + 1]
                out[i + 1] = src[i + 2]
                out[i + 2] = src[i + 3]
            out[i + 3] = a
    elif fmt == 3:
        es = 4 if is_l2 else 3
        pbytes = cts * es
        stride = (w + 3) & ~3
        if len(src) < pbytes + stride * h:
            return None
        pal = []
        for idx in range(cts):
            p = idx * es
            if is_l2:
                a = src[p + 3]
                if a == 0:
                    pal.append((0, 0, 0, 0))
                elif a < 255:
                    pal.append((
                        min(255, (src[p] * 255 + a // 2) // a),
                        min(255, (src[p + 1] * 255 + a // 2) // a),
                        min(255, (src[p + 2] * 255 + a // 2) // a),
                        a,
                    ))
                else:
                    pal.append((src[p], src[p + 1], src[p + 2], a))
            else:
                pal.append((src[p], src[p + 1], src[p + 2], 255))
        for y in range(h):
            roff = pbytes + y * stride
            doff = y * w * 4
            for x in range(w):
                idx = src[roff + x]
                if idx >= cts:
                    continue
                r, g, b, a = pal[idx]
                if a:
                    d = doff + x * 4
                    out[d] = r
                    out[d + 1] = g
                    out[d + 2] = b
                    out[d + 3] = a
    else:
        return None
    return Image.frombytes("RGBA", (w, h), bytes(out))


def resolve_asset(lib, name, depth=0):
    if not lib or depth > 5:
        return None
    if name in lib["decoded"]:
        return lib["decoded"][name]
    if name in lib["assets"]:
        desc, ox, oy = lib["assets"][name]
        try:
            im = decode_bitmap_pil(desc)
        except Exception:
            im = None
        val = (im, ox, oy, False, False) if im is not None else None
        lib["decoded"][name] = val
        return val
    alias = lib["aliases"].get(name)
    if alias:
        link, fh, fv = alias
        target = resolve_asset(lib, link, depth + 1)
        if target:
            im, tox, toy, tfh, tfv = target
            off = lib["offsets"].get(name)
            ox, oy = off if off is not None else (tox, toy)
            return (im, ox, oy, fh != tfh, fv != tfv)
    return None


def get_part_asset(lib, ptype, pid, back_view=False):
    if not back_view:
        for d in (2, 3):
            res = resolve_asset(lib, f"h_std_{ptype}_{pid}_{d}_0")
            if res:
                return res
        return None
    # Back-view (dir=6): prefer native unflipped dir=6 (keeps back numbers readable),
    # then mirror dir=0 horizontally, then fall back to dir=7.
    res = resolve_asset(lib, f"h_std_{ptype}_{pid}_6_0")
    if res:
        return res
    res0 = resolve_asset(lib, f"h_std_{ptype}_{pid}_0_0")
    if res0:
        im, ox, oy, fh, fv = res0
        return (im, ox, oy, not fh, fv)
    return resolve_asset(lib, f"h_std_{ptype}_{pid}_7_0")


def part_channel(ptype, colorable, colorindex):
    if not colorable or ptype in NO_TINT_TYPES:
        return 0
    return 2 if colorindex == 2 else 1


def _paste_layer_part(canvas, im, ox, oy, fh, fv, pad_x, origin_y):
    W, H = canvas.size
    if fh:
        im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    if fv:
        im = im.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
    dx = (pad_x + 64 - im.width + ox) if fh else (pad_x - ox)
    dy = origin_y - oy
    if 0 <= dx and 0 <= dy and dx + im.width <= W and dy + im.height <= H:
        canvas.alpha_composite(im, (dx, dy))
    else:
        canvas.paste(im, (dx, dy), im)


def resolve_set_fallback_lib(cat, parts, part_to_lib):
    for ptype, pid, _c, _ci, _i in parts:
        lid = part_to_lib.get(f"{ptype}:{pid}") or part_to_lib.get(f"{cat}:{pid}")
        if lid:
            return lid
    return None


def resolve_part_lib(ptype, pid, cat, part_to_lib, fallback_lib):
    lid = part_to_lib.get(f"{ptype}:{pid}")
    if not lid and ptype == "hrb":
        lid = part_to_lib.get(f"hr:{pid}")
    if not lid:
        lid = part_to_lib.get(f"{cat}:{pid}")
    if not lid and fallback_lib:
        lid = fallback_lib
    if not lid and ptype in ("bd", "hd", "fc", "ey", "lh", "rh", "ls", "rs") and pid <= 3:
        lid = "hh_human_body"
    return lid


BACK_PREFER_CATS = {"ca", "cc", "cp", "wa"}
BACK_RATIO_BY_CAT = {"ca": 1.14, "cp": 1.14, "wa": 1.14, "cc": 1.5}


def _opaque_pixels(im):
    hist = im.getchannel("A").histogram()
    return sum(hist[129:])


def render_dir_runs(cat, sorted_parts, part_to_lib, loaded_libs, fallback_lib, back_view=False):
    W, H = 96, 128
    pad_x = (W - 64) // 2
    origin_y = 112
    combined = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    runs = []
    for ptype, pid, colorable, colorindex, _idx in sorted_parts:
        if cat == "hd" and ptype not in HEAD_TYPES:
            continue
        lid = resolve_part_lib(ptype, pid, cat, part_to_lib, fallback_lib)
        lib = loaded_libs.get(lid) if lid else None
        if not lib:
            continue
        res = get_part_asset(lib, ptype, pid, back_view=back_view)
        if not res:
            continue
        im, ox, oy, fh, fv = res
        _paste_layer_part(combined, im, ox, oy, fh, fv, pad_x, origin_y)
        ch = part_channel(ptype, colorable, colorindex)
        if runs and runs[-1][0] == ch:
            runs[-1][1].append((im, ox, oy, fh, fv))
        else:
            runs.append((ch, [(im, ox, oy, fh, fv)]))
    px = _opaque_pixels(combined) if runs else 0
    return combined, runs, px


def render_set_layers(cat, parts, part_to_lib, loaded_libs):
    """Return ordered list of (channel, 56x56 RGBA Image) layers for a clothing set."""
    sorted_parts = sorted(parts, key=lambda p: (DRAW_ORDER_INDEX.get(p[0], 99), p[4]))
    fallback_lib = resolve_set_fallback_lib(cat, parts, part_to_lib)
    W, H = 96, 128
    pad_x = (W - 64) // 2
    origin_y = 112

    combined, runs, front_px = render_dir_runs(cat, sorted_parts, part_to_lib, loaded_libs, fallback_lib, back_view=False)
    if front_px == 0 or cat in BACK_PREFER_CATS:
        b_combined, b_runs, back_px = render_dir_runs(cat, sorted_parts, part_to_lib, loaded_libs, fallback_lib, back_view=True)
        ratio = BACK_RATIO_BY_CAT.get(cat, 1.5)
        if back_px > 0 and (front_px == 0 or (cat in BACK_PREFER_CATS and back_px > front_px * ratio)):
            combined, runs = b_combined, b_runs

    if not runs:
        return None
    bbox = combined.getbbox()
    if not bbox:
        return None

    cw = bbox[2] - bbox[0]
    ch_h = bbox[3] - bbox[1]
    if cw > MAX_INNER or ch_h > MAX_INNER:
        scale = min(MAX_INNER / cw, MAX_INNER / ch_h)
        nw = max(1, int(round(cw * scale)))
        nh = max(1, int(round(ch_h * scale)))
        need_resize = True
    else:
        nw, nh = cw, ch_h
        need_resize = False
    paste_x = (CELL - nw) // 2
    paste_y = (CELL - nh) // 2

    # Fast path: single layer reuses combined image directly
    if len(runs) == 1:
        cropped = combined.crop(bbox)
        if need_resize:
            cropped = cropped.resize((nw, nh), Image.Resampling.NEAREST)
        cell = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
        cell.paste(cropped, (paste_x, paste_y), cropped)
        return [(runs[0][0], cell)]

    out_layers = []
    for ch, items in runs:
        l_canvas = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        for im, ox, oy, fh, fv in items:
            _paste_layer_part(l_canvas, im, ox, oy, fh, fv, pad_x, origin_y)
        cropped = l_canvas.crop(bbox)
        if not cropped.getbbox():
            continue
        if need_resize:
            cropped = cropped.resize((nw, nh), Image.Resampling.NEAREST)
        cell = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
        cell.paste(cropped, (paste_x, paste_y), cropped)
        if not cell.getbbox():
            continue
        out_layers.append((ch, cell))

    return out_layers or None


def collect_sets_from_state():
    union = {c: {} for c in CATS}
    client_url = None
    for hotel in HOTELS:
        ev_path = STATE_DIR / hotel / "external_variables.json"
        if not client_url and ev_path.exists():
            ev = json.loads(ev_path.read_text(encoding="utf8"))
            client_url = parse_flash_client_url(ev)
        fd_path = STATE_DIR / hotel / "figurepartlist_json.json"
        if not fd_path.exists():
            continue
        fd = json.loads(fd_path.read_text(encoding="utf8"))
        for key, val in fd.items():
            if not key.startswith("settype:") or key.count(":") != 2:
                continue
            _, cat, _ = key.split(":", 2)
            if cat not in union:
                continue
            if int(val.get("selectable", 0) or 0) != 1:
                continue
            sid = int(val["id"])
            if sid in union[cat]:
                continue
            parts = [
                (
                    str(p["type"]),
                    int(p["id"]),
                    int(p.get("colorable", 0) or 0),
                    int(p.get("colorindex", 0) or 0),
                    int(p.get("index", 0) or 0),
                )
                for p in as_list(val.get("part"))
            ]
            union[cat][sid] = parts
    return client_url, union


def load_existing_index():
    empty = {"fmt": FMT_VERSION, "v": "", "cell": CELL, "cols": COLS, "cats": {}, "hi": None, "fx": None, "skip": []}
    if not INDEX_PATH.exists():
        return empty
    try:
        data = json.loads(INDEX_PATH.read_text(encoding="utf8"))
        if int(data.get("fmt") or 1) != FMT_VERSION:
            return empty
        cats = {}
        for cat, entries in (data.get("cats") or {}).items():
            # Format: { sid: [(slot, ch), ...] }
            m = {}
            for row in entries:
                if not isinstance(row, list) or len(row) < 3 or (len(row) - 1) % 2 != 0:
                    continue
                sid = int(row[0])
                pairs = [(int(row[i]), int(row[i + 1])) for i in range(1, len(row), 2)]
                m[sid] = pairs
            cats[cat] = m
        def _parse_simple_atlas(raw_obj, def_cell, def_cols):
            if isinstance(raw_obj, dict) and isinstance(raw_obj.get("ids"), list):
                out = {
                    "cell": int(raw_obj.get("cell") or def_cell),
                    "cols": int(raw_obj.get("cols") or def_cols),
                    "url": str(raw_obj.get("url") or ""),
                    "ids": [int(x) for x in raw_obj["ids"]],
                }
                if isinstance(raw_obj.get("big"), list):
                    out["big"] = [int(x) for x in raw_obj["big"]]
                return out
            return None
        hi = _parse_simple_atlas(data.get("hi"), HI_CELL, HI_COLS)
        fx = _parse_simple_atlas(data.get("fx"), FX_CELL, FX_COLS)
        return {
            "fmt": FMT_VERSION,
            "v": str(data.get("v") or ""),
            "cell": int(data.get("cell") or CELL),
            "cols": int(data.get("cols") or COLS),
            "cats": cats,
            "hi": hi,
            "fx": fx,
            "skip": [str(x) for x in (data.get("skip") or [])],
        }
    except Exception:
        return empty


def _analyze_alpha_mask(im):
    """Return (cropped_im, opaque_px, colored_px, components_8, enclosed_holes_4) or None if empty."""
    rgba = im.convert("RGBA")
    bbox = rgba.getbbox()
    if not bbox:
        return None
    cropped = rgba.crop(bbox)
    w, h = cropped.size
    raw = cropped.tobytes()
    n = w * h
    solid = [False] * n
    opaque = 0
    colored = 0
    for i in range(n):
        p = i * 4
        if raw[p + 3] >= 128:
            solid[i] = True
            opaque += 1
            if raw[p] > 10 or raw[p + 1] > 10 or raw[p + 2] > 10:
                colored += 1

    if opaque == 0:
        return None

    # Count 8-connected solid components (diagonal pixel-art strokes stay one piece).
    seen = [False] * (w * h)
    components = 0
    for idx in range(w * h):
        if not solid[idx] or seen[idx]:
            continue
        components += 1
        seen[idx] = True
        stack = [idx]
        while stack:
            cur = stack.pop()
            cy, cx = divmod(cur, w)
            for dy in (-1, 0, 1):
                ny = cy + dy
                if ny < 0 or ny >= h:
                    continue
                row = ny * w
                for dx in (-1, 0, 1):
                    if dx == 0 and dy == 0:
                        continue
                    nx = cx + dx
                    if 0 <= nx < w:
                        ni = row + nx
                        if solid[ni] and not seen[ni]:
                            seen[ni] = True
                            stack.append(ni)

    # Count enclosed transparent holes (4-connected regions not reaching the outer border).
    outside = [False] * (w * h)
    stack = []
    for x in range(w):
        top = x
        bot = (h - 1) * w + x
        if not solid[top] and not outside[top]:
            outside[top] = True
            stack.append(top)
        if not solid[bot] and not outside[bot]:
            outside[bot] = True
            stack.append(bot)
    for y in range(1, h - 1):
        left = y * w
        right = y * w + (w - 1)
        if not solid[left] and not outside[left]:
            outside[left] = True
            stack.append(left)
        if not solid[right] and not outside[right]:
            outside[right] = True
            stack.append(right)
    while stack:
        cur = stack.pop()
        cy, cx = divmod(cur, w)
        if cy > 0:
            ni = cur - w
            if not solid[ni] and not outside[ni]:
                outside[ni] = True
                stack.append(ni)
        if cy + 1 < h:
            ni = cur + w
            if not solid[ni] and not outside[ni]:
                outside[ni] = True
                stack.append(ni)
        if cx > 0:
            ni = cur - 1
            if not solid[ni] and not outside[ni]:
                outside[ni] = True
                stack.append(ni)
        if cx + 1 < w:
            ni = cur + 1
            if not solid[ni] and not outside[ni]:
                outside[ni] = True
                stack.append(ni)

    holes = sum(1 for i in range(w * h) if not solid[i] and not outside[i])
    return (cropped, opaque, colored, components, holes)


HI_DIR_OVERRIDES = {
    48: ("crr", 5),
}


def _pick_best_handitem(lib, rid):
    """Pick the cleanest, most colorful crr angle (ignoring black outlines, excluding dir=3)."""
    override = HI_DIR_OVERRIDES.get(rid)
    if override:
        ov_act, ov_d = override
        res = resolve_asset(lib, f"h_{ov_act}_ri_{rid}_{ov_d}_0")
        if res:
            im, _ox, _oy, fh, fv = res
            if fh:
                im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
            if fv:
                im = im.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
            stats = _analyze_alpha_mask(im)
            if stats:
                return (stats[0], ov_act, ov_d, ov_act, ov_d)

    candidates = []
    for dirs in ((2, 1, 0, 4, 5, 7, 6), (3,)):
        for act in ("crr", "drk"):
            for d in dirs:
                res = resolve_asset(lib, f"h_{act}_ri_{rid}_{d}_0")
                if not res:
                    continue
                im, _ox, _oy, fh, fv = res
                if fh:
                    im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
                if fv:
                    im = im.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
                stats = _analyze_alpha_mask(im)
                if not stats:
                    continue
                cropped, opaque, colored, components, holes = stats
                candidates.append((act, d, cropped, opaque, colored, components, holes))
            if candidates:
                break
        if candidates:
            break
    if not candidates:
        return None

    default_act, default_d = candidates[0][0], candidates[0][1]
    use_colored = max(c[4] for c in candidates) > 0
    max_metric = max((c[4] if use_colored else c[3]) for c in candidates)
    min_components = min(c[5] for c in candidates)

    best = None
    best_score = None
    for cand in candidates:
        act, d, _cropped, opaque, colored, components, holes = cand
        metric = colored if use_colored else opaque
        hole_penalty = holes * 4.0
        comp_penalty = (components - min_components) * max(12.0, max_metric * 0.15)
        dir_bonus = (0.03 * max_metric) if d == 2 else ((0.015 * max_metric) if d in (1, 0) else 0.0)
        score = metric - hole_penalty - comp_penalty + dir_bonus
        if best_score is None or score > best_score:
            best_score = score
            best = cand

    best_act, best_d, best_cropped = best[0], best[1], best[2]
    return (best_cropped, best_act, best_d, default_act, default_d)


def build_handitems_atlas(client_url):
    """Download hh_human_item.swf and pack all ri handitem icons into one lossless WebP."""
    raw = fetch_bytes(f"{client_url}hh_human_item.swf", timeout=20)
    lib = parse_swf_lazy(raw, "hh_human_item")
    ri_ids = set()
    for name in list(lib["assets"].keys()) + list(lib["aliases"].keys()):
        parts = name.split("_")
        if len(parts) >= 6 and parts[0] == "h" and parts[1] in ("crr", "drk") and parts[2] == "ri":
            if parts[3].isdigit():
                ri_ids.add(int(parts[3]))

    kept_ids = []
    big_ids = []
    cells = []
    switched_count = 0
    for rid in sorted(ri_ids):
        picked = _pick_best_handitem(lib, rid)
        if not picked:
            continue
        cropped, best_act, best_d, default_act, default_d = picked
        if (best_act, best_d) != (default_act, default_d):
            switched_count += 1
        cw, ch_h = cropped.size
        if cw > 28 or ch_h > 28:
            big_ids.append(rid)
        if cw > HI_MAX_INNER or ch_h > HI_MAX_INNER:
            scale = min(HI_MAX_INNER / cw, HI_MAX_INNER / ch_h)
            nw = max(1, int(round(cw * scale)))
            nh = max(1, int(round(ch_h * scale)))
            cropped = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
        else:
            nw, nh = cw, ch_h
        cell = Image.new("RGBA", (HI_CELL, HI_CELL), (0, 0, 0, 0))
        cell.paste(cropped, ((HI_CELL - nw) // 2, (HI_CELL - nh) // 2), cropped)
        if not cell.getbbox():
            continue
        kept_ids.append(rid)
        cells.append(cell)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    rows = (len(cells) + HI_COLS - 1) // HI_COLS
    out = Image.new("RGBA", (HI_COLS * HI_CELL, max(1, rows) * HI_CELL), (0, 0, 0, 0))
    for slot, cell in enumerate(cells):
        r, c = divmod(slot, HI_COLS)
        out.paste(cell, (c * HI_CELL, r * HI_CELL))
    tmp = HI_ATLAS_PATH.with_suffix(".tmp")
    out.save(tmp, format="WEBP", lossless=True, method=4)
    tmp.replace(HI_ATLAS_PATH)
    kb = HI_ATLAS_PATH.stat().st_size / 1024
    print(f"built handitems.webp: {len(kept_ids)} items ({len(big_ids)} big >28px, switched {switched_count} items to cleaner angle, {HI_COLS * HI_CELL}x{max(1, rows) * HI_CELL}), {kb:.1f} KB")
    return {"cell": HI_CELL, "cols": HI_COLS, "url": client_url, "ids": kept_ids, "big": big_ids}


def _apply_luma_alpha(im):
    rgba = im.convert("RGBA")
    px = rgba.load()
    w, h = rgba.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if a == 0:
                continue
            m = r if r >= g and r >= b else (g if g >= b else b)
            px[x, y] = (r, g, b, 0 if m == 0 else (a * m) // 255)
    return rgba


def _int_attr(el, name, default=0):
    try:
        return int(el.attrib.get(name, default))
    except (TypeError, ValueError):
        return default


def _extract_cross_fx_refs(lib):
    """Find cross-effect IDs referenced via base='fx{N}_...' or member='...fx{N}_...' inside animation XML."""
    refs = set()
    anim_xml = lib.get("animation_xml") if lib else None
    if not anim_xml:
        return refs
    for m in re.finditer(r'(?:\bbase="fx|\bmember="[^"]*?fx)(\d+)_', anim_xml, re.IGNORECASE):
        try:
            refs.add(int(m.group(1)))
        except ValueError:
            pass
    return refs


def _tint_sample(avatar):
    """Small neutral portrait using the same luminance mapping as applyAvatarTint."""
    im = Image.new("RGBA", (24, 24))
    pen = ImageDraw.Draw(im)
    pen.rounded_rectangle((3, 3, 20, 21), 7, "#b48164", "#15151c")
    pen.rounded_rectangle((4, 5, 18, 19), 5, "#ffdbab")
    pen.rounded_rectangle((2, 1, 21, 11), 4, "#503b32", "#16151b")
    pen.polygon([(4, 11), (10, 6), (17, 9), (18, 13), (4, 13)], "#ffdbab")
    pen.line([(5, 5), (8, 3), (16, 3)], "#936a4b")
    pen.rectangle((18, 12, 21, 15), "#c49370", "#25191a")
    for x in (5, 12):
        pen.rectangle((x, 11, x+2, 14), "white")
        pen.rectangle((x, 11, x+1, 14), "#19151b")
    pen.line([(8, 17), (11, 17), (12, 16)], "#59322a")
    if avatar.get("ink") == "37":
        im.putalpha(im.getchannel("A").point(lambda a: a // 2))
    else:
        def rgb(key):
            h = avatar.get(key, "").lstrip("#")[-6:]
            return bytes.fromhex(h) if re.fullmatch("[a-fA-F0-9]{6}", h) else None
        fg, bg = rgb("foreground"), rgb("background") or bytes(3)
        if not fg:
            return None
        def tint(r, g, b, a):
            lum = (77*r + 150*g + 29*b) >> 8
            return (*(lo + round((hi-lo)*lum/255) for lo, hi in zip(bg, fg)), a)
        im.putdata([tint(*im.getpixel((x, y))) for y in range(24) for x in range(24)])
    cell = Image.new("RGBA", (FX_CELL, FX_CELL))
    cell.paste(im.resize((48, 48), Image.Resampling.NEAREST), (4, 4))
    return cell


def _motion_sample(name):
    cell = Image.new("RGBA", (FX_CELL, FX_CELL))
    pen = ImageDraw.Draw(cell)
    ink, blue = "#98a5b9", "#6499ed"
    if name == "Spin":
        pen.arc((10, 17, 46, 39), 205, 510, blue, 3)
        pen.polygon([(8, 26), (19, 25), (13, 17)], blue)
        pen.ellipse((24, 24, 32, 32), ink)
    elif name == "Hide":
        pen.line([(8, 28), (18, 20), (28, 17), (38, 20), (48, 28),
                  (38, 36), (28, 39), (18, 36), (8, 28)], ink, 3)
        pen.ellipse((22, 22, 34, 34), outline=ink, width=3)
        pen.line((12, 12, 44, 44), blue, 4)
    elif name in ("HideBody", "HeadOnTheGround"):
        y = 34 if name == "HeadOnTheGround" else 17
        pen.ellipse((20, y-8, 36, y+8), outline=blue, width=3)
        if y == 17:
            pen.arc((13, 30, 43, 54), 180, 360, ink, 2)
            pen.line((15, 28, 41, 46), blue, 3)
        else:
            pen.line((10, 44, 46, 44), ink, 3)
    elif name in ("TrampolineJump", "Treadmill", "RollerSkatingSlide"):
        pen.ellipse((29, 8, 36, 15), blue)
        for pts in [[(31, 18), (25, 29), (33, 32), (36, 39)],
                    [(17, 23), (23, 17), (35, 23), (41, 18)],
                    [(25, 29), (20, 36), (12, 33)]]:
            pen.line(pts, ink, 3)
        if name == "Treadmill":
            pen.rounded_rectangle((9, 41, 47, 47), 3, outline=blue, width=2)
        elif name == "TrampolineJump":
            pen.arc((9, 37, 47, 47), 0, 180, blue, 3)
            pen.line([(9, 19), (9, 10), (13, 14)], blue, 2)
        else:
            for x in (28, 35, 42):
                pen.ellipse((x, 42, x+4, 46), blue)
    else:
        return None
    return cell


def _focus_particles(im):
    # Ignore distant faint pixels, then focus the densest cluster of sparse effects.
    alpha = im.getchannel("A")
    peak = alpha.getextrema()[1]
    mask = alpha.point(lambda a: 255 if a >= max(1, peak // 3) else 0)
    box = mask.getbbox()
    if not box:
        return im
    mask = mask.crop(box)
    w, h = mask.size
    density = mask.histogram()[255] / (w*h)
    if density > .18 and max(im.size) <= 2*max(w, h) and peak >= 180:
        return im
    im = im.crop(box)
    window = 23 if density < .08 else 48
    if max(w, h) > window:
        def starts(n):
            end = max(0, n - window)
            return [*range(0, end, 8), end]
        boxes = [(x, y, min(x+window, w), min(y+window, h)) for x in starts(w) for y in starts(h)]
        def score(b):
            tile = mask.crop(b)
            tw, th = tile.size
            weight = tile.histogram()[255]
            if min(tw, th) > 6:
                weight += tile.crop((3, 3, tw-3, th-3)).histogram()[255]
            return weight
        im = im.crop(max(boxes, key=score))
        im = im.crop(im.getbbox())
    if peak < 180:
        im.putalpha(im.getchannel("A").point(lambda a: min(255, a * min(3, 220/peak))))
        if max(hi for lo, hi in im.getextrema()[:3]) < 100:
            im = im.point([min(255, i*3) for i in range(256)]*3 + list(range(256)))
    return im


def render_effect_thumb(lib, extra_libs=None, sample=0):
    """Render only the effect's own layers (no avatar body) cropped tight into a 56x56 cell."""
    extra_libs = extra_libs or {}
    if not lib:
        return None

    cw = ch = 360
    pad_x = 148
    origin_y = 220
    canvas = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
    draw_list = []

    def _find_part_res(base_name, pref_dirs, acts):
        libs_to_try = [lib]
        m = re.match(r"fx(\d+)_", base_name, re.IGNORECASE)
        if m:
            ref_id = int(m.group(1))
            if ref_id in extra_libs and extra_libs[ref_id] is not lib:
                libs_to_try.insert(0, extra_libs[ref_id])
        for target_lib in libs_to_try:
            for d in pref_dirs:
                for act in acts:
                    res = resolve_asset(target_lib, f"h_{act}_{base_name}_1_{d}_0")
                    if res:
                        return res
        return None

    def _paste_res(res, dx=0, dy=0, additive=False):
        im, ox, oy, fh, fv = res
        im = im.convert("RGBA")
        if additive:
            im = _apply_luma_alpha(im)
        if fh:
            im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        if fv:
            im = im.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        px = pad_x + dx - ox
        py = origin_y + dy - oy
        layer = Image.new("RGBA", (cw, ch), (0, 0, 0, 0))
        layer.paste(im, (px, py))
        canvas.alpha_composite(layer)

    anim_xml = lib.get("animation_xml")
    if anim_xml:
        try:
            root = ET.fromstring(anim_xml)
        except ET.ParseError:
            root = None
        if root is not None:
            avatar = root.find("./avatar")
            if avatar is not None and len(lib.get("assets", {})) <= 1:
                portrait = _tint_sample(avatar)
                if portrait is not None:
                    return portrait
            dir_el = root.find("./direction[@offset]")
            pref_dir = (2 + _int_attr(dir_el, "offset", 0)) % 8 if dir_el is not None else 2
            pref_dirs = (pref_dir, 2, 0, 3, 1, 7)

            # Select best frame: main <frame>, else override="std", else first override
            frames = root.findall("./frame")
            if not frames:
                std_ov = root.find('./override[@override="std"]')
                if std_ov is not None:
                    frames = std_ov.findall("./frame")
            if not frames:
                first_ov = root.find("./override")
                if first_ov is not None:
                    frames = first_ov.findall("./frame")
            frame_el = frames[len(frames) // 2] if len(frames) > 2 else (frames[0] if frames else None)
            if sample and frames:
                frame_el = frames[(len(frames)-1)*sample//4]
            frame_fxs = {}
            bp_items = []
            if frame_el is not None:
                for fx_el in frame_el.findall("./fx"):
                    fid = (fx_el.attrib.get("id") or "").strip()
                    if fid:
                        frame_fxs[fid] = fx_el
                for bp_el in frame_el.findall("./bodypart"):
                    for it_el in bp_el.findall("./item"):
                        base = (it_el.attrib.get("base") or it_el.attrib.get("id") or "").strip()
                        if base:
                            bp_items.append(base)
            # Some effects (e.g. Tagged*) put replaced <item> only inside <override override="mv">
            if not bp_items:
                mv_ov = root.find('./override[@override="mv"]')
                if mv_ov is not None:
                    for it_el in mv_ov.findall(".//item"):
                        base = (it_el.attrib.get("base") or it_el.attrib.get("id") or "").strip()
                        if base and base not in bp_items:
                            bp_items.append(base)

            sprite_ids = set()
            for idx, sp in enumerate(root.findall("./sprite")):
                sid = (sp.attrib.get("id") or "").strip()
                if not sid or sid == "avatar":
                    continue
                sprite_ids.add(sid)
                member = (sp.attrib.get("member") or "").strip()
                ink = _int_attr(sp, "ink", 0)
                has_dirs = _int_attr(sp, "directions", 0) != 0
                d_off = (0, 0, 0)
                for d_el in sp.findall("./direction"):
                    if _int_attr(d_el, "id", -1) == pref_dir:
                        d_off = (_int_attr(d_el, "dx"), _int_attr(d_el, "dy"), _int_attr(d_el, "dz"))
                        break
                f_el = frame_fxs.get(sid)
                f_dx = _int_attr(f_el, "dx") if f_el is not None else 0
                f_dy = _int_attr(f_el, "dy") if f_el is not None else 0
                f_dz = _int_attr(f_el, "dz") if f_el is not None else 0
                f_dd = _int_attr(f_el, "dd") if f_el is not None else 0
                f_fr = _int_attr(f_el, "frame") if f_el is not None else 0
                sdir = (pref_dir + f_dd) % 8 if has_dirs else 0
                keys = [
                    f"h_{member}_{sdir}_{f_fr}",
                    f"h_{member}_0_{f_fr}",
                    f"h_{member}_{sdir}_0",
                    f"h_{member}_0_0",
                    f"h_std_{sid}_1_{sdir}_{f_fr}",
                    f"h_std_{sid}_1_0_{f_fr}",
                ]
                res = None
                spr_libs = [lib]
                mm = re.search(r"fx(\d+)_", member, re.IGNORECASE)
                if mm:
                    m_ref = int(mm.group(1))
                    if m_ref in extra_libs and extra_libs[m_ref] is not lib:
                        spr_libs.append(extra_libs[m_ref])
                for tlib in spr_libs:
                    for k in keys:
                        res = resolve_asset(tlib, k)
                        if res:
                            break
                    if res:
                        break
                if res:
                    draw_list.append((d_off[2] + f_dz, idx, res, d_off[0] + f_dx, d_off[1] + f_dy, ink == 33))

            added_bases = set()
            for add_el in root.findall("./add"):
                aid = (add_el.attrib.get("id") or "").strip()
                base = (add_el.attrib.get("base") or aid).strip()
                align = (add_el.attrib.get("align") or "").strip()
                if not base or base in sprite_ids or base in bp_items or base in added_bases:
                    continue
                added_bases.add(base)
                res = _find_part_res(base, pref_dirs, ("std", "wlk", "sit", "crr"))
                if res:
                    dz = -0.5 if align in ("bottom", "behind") else (0.5 if align == "top" else 0.0)
                    draw_list.append((dz, 100 + len(added_bases), res, 0, 0, False))

            for bi, base in enumerate(bp_items):
                if base in sprite_ids or base in added_bases:
                    continue
                added_bases.add(base)
                res = _find_part_res(base, pref_dirs, ("std", "wlk", "sit"))
                if res:
                    draw_list.append((0.2, 200 + bi, res, 0, 0, False))

    if draw_list:
        draw_list.sort(key=lambda t: (t[0], t[1]))
        # Prefer solid layers first if an effect has solid + glow layers
        has_solid = any(not t[5] for t in draw_list)
        for _dz, _i, res, dx, dy, additive in draw_list:
            # Skip purely huge full-screen glow if needed; luma-alpha already cleans black
            _paste_res(res, dx, dy, additive and (has_solid or True))
    else:
        # Fallback: pick the most representative non-empty asset from the library
        best_key = None
        best_score = (-1, -1)
        for k, (desc, _ox, _oy) in lib["assets"].items():
            w, h = desc[2], desc[3]
            pref = 2 if "_2_0" in k else (1 if "_0_0" in k else 0)
            score = (pref, w * h)
            if score > best_score:
                best_score = score
                best_key = k
        if best_key:
            res = resolve_asset(lib, best_key)
            if res:
                _paste_res(res, 0, 0, False)

    bbox = canvas.getbbox()
    if not bbox:
        return None
    cropped = canvas.crop(bbox)
    if not sample and anim_xml and anim_xml.count("<frame") > 2 and cropped.getchannel("A").histogram()[0] > cropped.width*cropped.height*.82:
        candidates = [cropped]
        for index in (1, 3, 4):
            candidate = render_effect_thumb(lib, extra_libs, index)
            if candidate is not None:
                candidates.append(candidate)
        cropped = max(candidates, key=lambda im: sum(i*n for i,n in enumerate(im.getchannel("A").histogram())))
    if sample:
        return cropped
    cropped = _focus_particles(cropped)
    w, h = cropped.size
    if w <= 0 or h <= 0:
        return None
    if w > FX_MAX_INNER or h > FX_MAX_INNER:
        scale = min(FX_MAX_INNER / w, FX_MAX_INNER / h)
        nw = max(1, int(round(w * scale)))
        nh = max(1, int(round(h * scale)))
        resample = Image.Resampling.LANCZOS if scale < 0.65 else Image.Resampling.NEAREST
        cropped = cropped.resize((nw, nh), resample)
    else:
        nw, nh = w, h
    cell = Image.new("RGBA", (FX_CELL, FX_CELL), (0, 0, 0, 0))
    if max(nw, nh) <= 24:
        factor = min(3, FX_MAX_INNER // max(nw, nh))
        nw, nh = nw*factor, nh*factor
        cropped = cropped.resize((nw, nh), Image.Resampling.NEAREST)
    cell.paste(cropped, ((FX_CELL - nw) // 2, (FX_CELL - nh) // 2))
    return cell if cell.getbbox() else None


def _load_effectmap_entries(client_url):
    xml_bytes = fetch_bytes(f"{client_url}effectmap.xml", timeout=20)
    root = ET.fromstring(xml_bytes.decode("utf-8", "ignore"))
    out = {}
    for el in root.findall(".//effect"):
        eid = (el.attrib.get("id") or "").strip()
        lib_name = (el.attrib.get("lib") or "").strip()
        etype = (el.attrib.get("type") or "").strip().lower()
        if not eid or not lib_name or etype == "dance" or eid.startswith("dance."):
            continue
        try:
            id_num = int(eid)
        except ValueError:
            continue
        out[id_num] = lib_name
    return out


def build_effects_atlas(client_url, workers=8, patch_ids=None, existing_fx_meta=None):
    """Download effectmap.xml and build or selectively patch effects.webp."""
    id_to_lib = _load_effectmap_entries(client_url)
    is_patch = bool(patch_ids and existing_fx_meta and FX_ATLAS_PATH.exists())
    target_ids = sorted(i for i in patch_ids if i in id_to_lib) if is_patch else sorted(id_to_lib)
    mode_lbl = f"patching {len(target_ids)}" if is_patch else f"downloading {len(target_ids)}"
    print(f"Effects atlas ({mode_lbl} SWFs) with {workers} workers...")

    loaded = {}

    def _dl(id_num):
        lib_name = id_to_lib[id_num]
        raw = fetch_bytes(f"{client_url}{lib_name}.swf", timeout=15)
        return id_num, parse_swf_lazy(raw, lib_name)

    t0 = time.time()
    with ThreadPoolExecutor(max_workers=workers) as pool:
        futs = {pool.submit(_dl, i): i for i in target_ids}
        for f in as_completed(futs):
            try:
                eid, lib = f.result()
                loaded[eid] = lib
            except Exception:
                pass

    # Fetch any cross-referenced sibling effect SWFs (e.g. fx45 -> fx38, fx49 -> fx40)
    missing_refs = set()
    for eid, lib in loaded.items():
        for ref_id in _extract_cross_fx_refs(lib):
            if ref_id != eid and ref_id not in loaded and ref_id in id_to_lib:
                missing_refs.add(ref_id)
    if missing_refs:
        print(f"  fetching {len(missing_refs)} cross-referenced sibling SWFs: {sorted(missing_refs)}")
        with ThreadPoolExecutor(max_workers=workers) as pool:
            futs = {pool.submit(_dl, i): i for i in sorted(missing_refs)}
            for f in as_completed(futs):
                try:
                    eid, lib = f.result()
                    loaded[eid] = lib
                except Exception:
                    pass

    results = {}
    if is_patch:
        sheet = Image.open(FX_ATLAS_PATH).convert("RGBA")
        old_cell = int(existing_fx_meta.get("cell") or FX_CELL)
        old_cols = int(existing_fx_meta.get("cols") or FX_COLS)
        for slot, old_id in enumerate(existing_fx_meta.get("ids") or []):
            if old_id in target_ids:
                continue
            r, c = divmod(slot, old_cols)
            results[old_id] = sheet.crop((c * old_cell, r * old_cell, (c + 1) * old_cell, (r + 1) * old_cell))

    rendered_count = 0
    for id_num in target_ids:
        lib = loaded.get(id_num)
        if not lib:
            continue
        cell = render_effect_thumb(lib, extra_libs=loaded)
        if cell is None:
            cell = _motion_sample(id_to_lib[id_num])
        if cell is not None:
            results[id_num] = cell
            rendered_count += 1
    print(f"Rendered {rendered_count}/{len(target_ids)} effect thumbs in {time.time() - t0:.1f}s")

    kept_ids = sorted(results)
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    rows = (len(kept_ids) + FX_COLS - 1) // FX_COLS
    out = Image.new("RGBA", (FX_COLS * FX_CELL, max(1, rows) * FX_CELL), (0, 0, 0, 0))
    for slot, id_num in enumerate(kept_ids):
        r, c = divmod(slot, FX_COLS)
        out.paste(results[id_num], (c * FX_CELL, r * FX_CELL))
    tmp = FX_ATLAS_PATH.with_suffix(".tmp")
    out.save(tmp, format="WEBP", lossless=True, method=4)
    tmp.replace(FX_ATLAS_PATH)
    kb = FX_ATLAS_PATH.stat().st_size / 1024
    print(f"built effects.webp: {len(kept_ids)} effects ({FX_COLS * FX_CELL}x{max(1, rows) * FX_CELL}), {kb:.1f} KB")
    return {"cell": FX_CELL, "cols": FX_COLS, "url": client_url, "ids": kept_ids}


def compute_atlas_version(cats_present, hi_meta=None, fx_meta=None):
    h = sha256()
    for cat in CATS:
        if cat not in cats_present:
            continue
        p = OUT_DIR / f"{cat}.webp"
        if p.exists():
            h.update(p.read_bytes())
    if hi_meta and HI_ATLAS_PATH.exists():
        h.update(HI_ATLAS_PATH.read_bytes())
    if fx_meta and FX_ATLAS_PATH.exists():
        h.update(FX_ATLAS_PATH.read_bytes())
    return h.hexdigest()[:12]


def patch_category_atlas(cat, existing_map, new_layers_by_sid, cell, cols):
    """Merge existing (slot, ch) slices from disk with new layer lists into one lossless WebP."""
    by_sid = {}
    atlas_path = OUT_DIR / f"{cat}.webp"
    if existing_map and atlas_path.exists():
        sheet = Image.open(atlas_path).convert("RGBA")
        for sid, pairs in existing_map.items():
            if sid in new_layers_by_sid:
                continue
            sliced = []
            for slot, ch in pairs:
                r, c = divmod(slot, cols)
                x, y = c * cell, r * cell
                sliced.append((ch, sheet.crop((x, y, x + cell, y + cell))))
            if sliced:
                by_sid[sid] = sliced
    for sid, layer_list in new_layers_by_sid.items():
        by_sid[sid] = layer_list

    # Flatten sequentially sorted by sid
    flat = []
    out_map = {}
    for sid in sorted(by_sid):
        pairs = []
        for ch, im in by_sid[sid]:
            slot = len(flat)
            flat.append(im)
            pairs.append((slot, ch))
        out_map[sid] = pairs

    rows = (len(flat) + cols - 1) // cols
    out = Image.new("RGBA", (cols * cell, max(1, rows) * cell), (0, 0, 0, 0))
    for slot, im in enumerate(flat):
        r, c = divmod(slot, cols)
        out.paste(im, (c * cell, r * cell))
    tmp = atlas_path.with_suffix(".tmp")
    out.save(tmp, format="WEBP", lossless=True, method=4)
    tmp.replace(atlas_path)
    kb = atlas_path.stat().st_size / 1024
    print(f"patched {cat}.webp: +{len(new_layers_by_sid)} sets -> {len(out_map)} sets ({len(flat)} layers), {kb:.1f} KB")
    return out_map


def serialize_index_cats(cats_dict):
    out = {}
    for cat in CATS:
        m = cats_dict.get(cat)
        if not m:
            continue
        rows = []
        for sid in sorted(m):
            row = [sid]
            for slot, ch in m[sid]:
                row.append(slot)
                row.append(ch)
            rows.append(row)
        out[cat] = rows
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--workers", type=int, default=8)
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--retry-skip", action="store_true")
    ap.add_argument("--rebuild", default="", help="Comma-separated categories to rebuild from scratch (e.g. hr)")
    ap.add_argument("--patch-effects", default="", help="Comma-separated effect IDs to re-render in place inside effects.webp")
    args = ap.parse_args()

    client_url, union = collect_sets_from_state()
    if not client_url:
        raise SystemExit("Missing flash.client.url in state/*/external_variables.json")

    idx = load_existing_index()
    cell = idx["cell"]
    cols = idx["cols"]
    existing_cats = idx["cats"]
    hi_meta = idx["hi"]
    fx_meta = idx["fx"]
    rebuild_raw = {c.strip() for c in args.rebuild.split(",") if c.strip()}
    rebuild_set = {c for c in rebuild_raw if c in CATS}
    patch_fx_ids = set()
    for tok in args.patch_effects.split(","):
        tok = tok.strip()
        if tok.isdigit():
            patch_fx_ids.add(int(tok))
    need_hi = (
        ("handitems" in rebuild_raw)
        or (not HI_ATLAS_PATH.exists())
        or (not hi_meta)
        or (hi_meta.get("url") != client_url)
    )
    need_fx = (
        ("effects" in rebuild_raw)
        or bool(patch_fx_ids)
        or (not FX_ATLAS_PATH.exists())
        or (not fx_meta)
        or (fx_meta.get("url") != client_url)
    )
    for rc in rebuild_set:
        existing_cats.pop(rc, None)
    skip_set = set() if args.retry_skip else {s for s in idx["skip"] if s.split(":", 1)[0] not in rebuild_set}
    have = {cat: set(m.keys()) for cat, m in existing_cats.items()}

    missing = []
    for cat in CATS:
        cat_have = have.get(cat, set())
        for sid in sorted(union[cat]):
            if sid in cat_have or f"{cat}:{sid}" in skip_set:
                continue
            missing.append((cat, sid, union[cat][sid]))

    stats = dict(total=sum(map(len, union.values())), updated=0, failed=0,
                 pending=max(0, len(missing)-args.limit) if args.limit else 0,
                 handitems=need_hi, effects=need_fx)
    if args.limit and len(missing) > args.limit:
        missing = missing[:args.limit]

    if not missing and not need_hi and not need_fx:
        record("clothes", **stats)
        print("Avatar atlases v2 up to date (0 missing sets).")
        return

    new_by_cat = {}
    new_skips = set(skip_set)
    skipped_changed = False

    if missing:
        print(f"Missing sets to patch (v2 layered): {len(missing)}")
        libs_obj = load_figuremap(client_url)
        part_to_lib = {}
        for lid, parts in libs_obj.items():
            for pk in parts:
                part_to_lib.setdefault(pk, lid)

        needed_libs = set()
        for cat, _sid, parts in missing:
            fallback_lib = resolve_set_fallback_lib(cat, parts, part_to_lib)
            for ptype, pid, _c, _ci, _i in parts:
                if cat == "hd" and ptype not in HEAD_TYPES:
                    continue
                lid = resolve_part_lib(ptype, pid, cat, part_to_lib, fallback_lib)
                if lid:
                    needed_libs.add(lid)

        print(f"Downloading {len(needed_libs)} unique SWF libs with {args.workers} workers...")
        loaded_libs = {}
        failed_libs = set()

        def dl_and_parse(lid):
            raw = fetch_bytes(f"{client_url}{lid}.swf", timeout=15)
            return lid, parse_swf_lazy(raw, lid)

        t0 = time.time()
        with ThreadPoolExecutor(max_workers=args.workers) as pool:
            futs = {pool.submit(dl_and_parse, lid): lid for lid in sorted(needed_libs)}
            for done, fut in enumerate(as_completed(futs), 1):
                lid = futs[fut]
                try:
                    _, parsed = fut.result()
                    loaded_libs[lid] = parsed
                except Exception:
                    failed_libs.add(lid)
                if done % 250 == 0 or done == len(needed_libs):
                    print(f"  SWFs: {done}/{len(needed_libs)} ({time.time() - t0:.1f}s, err={len(failed_libs)})", flush=True)

        for cat, sid, parts in missing:
            had_net_fail = False
            fallback_lib = resolve_set_fallback_lib(cat, parts, part_to_lib)
            for ptype, pid, _c, _ci, _i in parts:
                if cat == "hd" and ptype not in HEAD_TYPES:
                    continue
                lid = resolve_part_lib(ptype, pid, cat, part_to_lib, fallback_lib)
                if lid in failed_libs:
                    had_net_fail = True
                    break
            if had_net_fail:
                stats["failed"] += 1
                continue
            layers = render_set_layers(cat, parts, part_to_lib, loaded_libs)
            if layers:
                stats["updated"] += 1
                new_by_cat.setdefault(cat, {})[sid] = layers
                if f"{cat}:{sid}" in new_skips:
                    new_skips.discard(f"{cat}:{sid}")
                    skipped_changed = True
            else:
                stats["failed"] += 1
                key = f"{cat}:{sid}"
                if key not in new_skips:
                    new_skips.add(key)
                    skipped_changed = True

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    updated_cats = dict(existing_cats)
    for cat in sorted(new_by_cat):
        updated_cats[cat] = patch_category_atlas(cat, existing_cats.get(cat, {}), new_by_cat[cat], cell, cols)

    hi_changed = False
    if need_hi:
        hi_meta = build_handitems_atlas(client_url)
        hi_changed = True

    fx_changed = False
    if need_fx:
        use_patch = patch_fx_ids if (patch_fx_ids and "effects" not in rebuild_raw) else None
        fx_meta = build_effects_atlas(client_url, workers=max(1, args.workers), patch_ids=use_patch, existing_fx_meta=fx_meta)
        fx_changed = True

    if not new_by_cat and not skipped_changed and not hi_changed and not fx_changed and new_skips == set(idx["skip"]):
        record("clothes", **stats)
        print("No atlas changes written.")
        return

    version = compute_atlas_version(updated_cats, hi_meta, fx_meta)
    payload = {
        "fmt": FMT_VERSION,
        "v": version,
        "cell": cell,
        "cols": cols,
        "cats": serialize_index_cats(updated_cats),
        "skip": sorted(new_skips),
    }
    if hi_meta:
        payload["hi"] = hi_meta
    if fx_meta:
        payload["fx"] = fx_meta
    tmp = INDEX_PATH.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf8")
    tmp.replace(INDEX_PATH)
    record("clothes", **stats)
    print(f"index.json (v2) updated: v={version}, patched_cats={len(new_by_cat)}, hi={len(hi_meta['ids']) if hi_meta else 0}, fx={len(fx_meta['ids']) if fx_meta else 0}, skip={len(new_skips)}")


if __name__ == "__main__":
    main()
