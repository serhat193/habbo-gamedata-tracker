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
import struct
import time
import xml.etree.ElementTree as ET
import zlib

from PIL import Image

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
HI_CELL = 32
HI_COLS = 16
HI_MAX_INNER = 28
HOTELS = ("TR", "COM", "Sandbox")
STATE_DIR = Path("state")
OUT_DIR = Path("site/avatar/thumbs")
HI_ATLAS_PATH = OUT_DIR / "handitems.webp"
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
    for b in binaries:
        txt = b.rstrip(b"\x00").strip().decode("utf-8", "ignore")
        if not txt.startswith("<") or "<!DOCTYPE" in txt.upper():
            continue
        try:
            root = ET.fromstring(txt)
        except ET.ParseError:
            continue
        if root.tag.split("}")[-1].lower() != "manifest":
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

    return {"assets": assets, "aliases": aliases, "offsets": offsets, "decoded": {}}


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
    empty = {"fmt": FMT_VERSION, "v": "", "cell": CELL, "cols": COLS, "cats": {}, "hi": None, "skip": []}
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
        raw_hi = data.get("hi")
        hi = None
        if isinstance(raw_hi, dict) and isinstance(raw_hi.get("ids"), list):
            hi = {
                "cell": int(raw_hi.get("cell") or HI_CELL),
                "cols": int(raw_hi.get("cols") or HI_COLS),
                "url": str(raw_hi.get("url") or ""),
                "ids": [int(x) for x in raw_hi["ids"]],
            }
        return {
            "fmt": FMT_VERSION,
            "v": str(data.get("v") or ""),
            "cell": int(data.get("cell") or CELL),
            "cols": int(data.get("cols") or COLS),
            "cats": cats,
            "hi": hi,
            "skip": [str(x) for x in (data.get("skip") or [])],
        }
    except Exception:
        return empty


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
    cells = []
    for rid in sorted(ri_ids):
        res = None
        for act in ("crr", "drk"):
            for d in (2, 3, 1, 0, 4, 5, 7):
                res = resolve_asset(lib, f"h_{act}_ri_{rid}_{d}_0")
                if res:
                    break
            if res:
                break
        if not res:
            continue
        im, _ox, _oy, fh, fv = res
        if fh:
            im = im.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
        if fv:
            im = im.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
        bbox = im.getbbox()
        if not bbox:
            continue
        cropped = im.crop(bbox)
        cw, ch_h = cropped.size
        if cw > HI_MAX_INNER or ch_h > HI_MAX_INNER:
            scale = min(HI_MAX_INNER / cw, HI_MAX_INNER / ch_h)
            nw = max(1, int(round(cw * scale)))
            nh = max(1, int(round(ch_h * scale)))
            cropped = cropped.resize((nw, nh), Image.Resampling.NEAREST)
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
    print(f"built handitems.webp: {len(kept_ids)} items ({HI_COLS * HI_CELL}x{max(1, rows) * HI_CELL}), {kb:.1f} KB")
    return {"cell": HI_CELL, "cols": HI_COLS, "url": client_url, "ids": kept_ids}


def compute_atlas_version(cats_present, hi_meta=None):
    h = sha256()
    for cat in CATS:
        if cat not in cats_present:
            continue
        p = OUT_DIR / f"{cat}.webp"
        if p.exists():
            h.update(p.read_bytes())
    if hi_meta and HI_ATLAS_PATH.exists():
        h.update(HI_ATLAS_PATH.read_bytes())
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
    args = ap.parse_args()

    client_url, union = collect_sets_from_state()
    if not client_url:
        raise SystemExit("Missing flash.client.url in state/*/external_variables.json")

    idx = load_existing_index()
    cell = idx["cell"]
    cols = idx["cols"]
    existing_cats = idx["cats"]
    hi_meta = idx["hi"]
    rebuild_raw = {c.strip() for c in args.rebuild.split(",") if c.strip()}
    rebuild_set = {c for c in rebuild_raw if c in CATS}
    need_hi = (
        ("handitems" in rebuild_raw)
        or (not HI_ATLAS_PATH.exists())
        or (not hi_meta)
        or (hi_meta.get("url") != client_url)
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

    if args.limit and len(missing) > args.limit:
        missing = missing[:args.limit]

    if not missing and not need_hi:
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
            layers = render_set_layers(cat, parts, part_to_lib, loaded_libs)
            if layers:
                new_by_cat.setdefault(cat, {})[sid] = layers
                if f"{cat}:{sid}" in new_skips:
                    new_skips.discard(f"{cat}:{sid}")
                    skipped_changed = True
            elif not had_net_fail:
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

    if not new_by_cat and not skipped_changed and not hi_changed:
        print("No atlas changes written.")
        return

    version = compute_atlas_version(updated_cats, hi_meta)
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
    tmp = INDEX_PATH.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf8")
    tmp.replace(INDEX_PATH)
    print(f"index.json (v2) updated: v={version}, patched_cats={len(new_by_cat)}, hi={len(hi_meta['ids']) if hi_meta else 0}, skip={len(new_skips)}")


if __name__ == "__main__":
    main()
