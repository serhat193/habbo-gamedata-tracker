"""Build compact avatar data bundles (figuredata, figuremap, handitems, client URL) per hotel."""
from pathlib import Path
import ast
import json
import re
from scan_status import record
import xml.etree.ElementTree as ET
from urllib.request import Request, urlopen

HOTELS = ("TR", "COM", "Sandbox")
STATE = Path("state")
OUT = Path("site/avatar")

RE_LTD = re.compile(r"(?:^|_)ltd\d*(?:_|$)", re.I)
RE_RARE = re.compile(r"(?:^|_)(?:rare|r\d{2})(?:_|$)", re.I)
RE_NFT = re.compile(r"(?:^|_)nft", re.I)
RE_LIB_NFT = re.compile(r"_[UMF]_nft|_nft$", re.I)
RE_LIB_LTD = re.compile(r"_[UMF]_ltd", re.I)
TAG_PRIORITY = {"ltd": 3, "rare": 2, "nft": 1}

# Habbo's figuredata JSON endpoint turns 6-char hex codes matching scientific notation
# (e.g. "4481e5", "096e16", "795e53", "9830e3") into floats/ints.
KNOWN_HEX_FIXES = {
    "2:1354": "4481E5",
    "3:1185": "096E16",
    "3:1224": "795E53",
    "3:1240": "9830E3",
}


def normalize_hex(palette_id, color_id, raw):
    key = f"{palette_id}:{color_id}"
    if key in KNOWN_HEX_FIXES:
        return KNOWN_HEX_FIXES[key]
    if isinstance(raw, bool) or raw is None:
        return "FFFFFF"
    if isinstance(raw, int):
        s = str(raw).zfill(6)
        if re.fullmatch(r"[0-9A-Fa-f]{6}", s):
            return s.upper()
    if isinstance(raw, float):
        # Best-effort fallback if a new scientific-notation hex appears offline.
        s = str(int(round(raw))).zfill(6)
        if re.fullmatch(r"[0-9A-Fa-f]{6}", s):
            return s.upper()
    s = str(raw).strip().lstrip("#").upper()
    if re.fullmatch(r"[0-9A-F]{3}", s):
        s = "".join(c * 2 for c in s)
    if re.fullmatch(r"[0-9A-F]{6}", s):
        return s
    return "FFFFFF"


def as_list(x):
    if x is None:
        return []
    return x if isinstance(x, list) else [x]


def fetch_text(url, timeout=10):
    req = Request(url, headers={"User-Agent": "HabboGamedataTracker/1.0"})
    with urlopen(req, timeout=timeout) as resp:
        if resp.status != 200:
            raise ValueError(f"HTTP {resp.status}")
        return resp.read().decode("utf-8-sig")


def parse_flash_client_url(ext_vars):
    raw = str(ext_vars.get("flash.client.url") or "").strip()
    if raw.startswith("//"):
        raw = "https:" + raw
    elif raw.startswith("http://"):
        raw = "https://" + raw[len("http://"):]
    if raw and not raw.endswith("/"):
        raw += "/"
    return raw


def palette_url(ext_vars):
    raw = ext_vars.get("external.figurepartlist.txt")
    if not raw:
        return None
    if isinstance(raw, list):
        raw = sorted(raw, key=lambda s: not bool(re.search(r"/[a-fA-F0-9]{40}$", str(s))))
    url = None
    try:
        parsed = ast.literal_eval(str(raw))
        if isinstance(parsed, (list, tuple)):
            for candidate in parsed:
                c = str(candidate).strip()
                if c.startswith("https://"):
                    url = c
                    break
            if not url and parsed:
                url = str(parsed[0]).strip().replace("http://", "https://", 1)
    except Exception:
        c = str(raw).strip()
        if c.startswith("http"):
            url = c.replace("http://", "https://", 1)
    return url


def parse_figuredata_xml_colors(ext_vars, stats):
    """Share a validated palette across hotels only for a versioned Figuredata URL."""
    url = palette_url(ext_vars)
    if not url:
        raise ValueError("Missing palette URL")
    match = re.fullmatch(r"https://(?:www\.habbo\.com(?:\.tr)?|sandbox\.habbo\.com)/gamedata/figuredata/([a-fA-F0-9]{40})", url)
    path = STATE / "palettes" / (match[1].lower() + ".json") if match else None
    if path and path.exists():
        try:
            colors = json.loads(path.read_text("utf8"))
            if isinstance(colors, dict) and colors and all(
                re.fullmatch(r"\d+:\d+", k) and isinstance(v, str) and re.fullmatch(r"[0-9A-F]{6}", v)
                for k, v in colors.items()
            ):
                stats["hits"] += 1
                return colors
        except (ValueError, OSError):
            pass
    xml_text = fetch_text(url, timeout=10)
    root = ET.fromstring(xml_text)
    colors = {}
    for pal in root.findall("./colors/palette"):
        pid = str(pal.attrib.get("id", "")).strip()
        for col in pal.findall("./color"):
            cid = str(col.attrib.get("id", "")).strip()
            hx = (col.text or "").strip().lstrip("#").upper()
            if pid and cid and re.fullmatch(r"[0-9A-F]{6}", hx):
                colors[f"{pid}:{cid}"] = hx
    if not colors:
        raise ValueError("Empty palette")
    stats["downloads"] += 1
    if path:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(".tmp")
        tmp.write_text(json.dumps(colors, sort_keys=True, separators=(",", ":")), encoding="utf8")
        tmp.replace(path)
    return colors


def parse_figuremap_xml(xml_text):
    root = ET.fromstring(xml_text)
    libs = {}
    for lib in root.findall("./lib"):
        lib_id = str(lib.attrib.get("id", "")).strip()
        if not lib_id:
            continue
        parts = []
        for part in lib.findall("./part"):
            ptype = str(part.attrib.get("type", "")).strip()
            pid = str(part.attrib.get("id", "")).strip()
            if ptype and pid:
                parts.append(f"{ptype}:{pid}")
        if parts:
            libs[lib_id] = parts
    return libs


def load_figuremap(hotel, flash_client_url):
    cache_path = STATE / hotel / "figuremap.json"
    cached = None
    if cache_path.exists():
        try:
            cached = json.loads(cache_path.read_text(encoding="utf8"))
        except Exception:
            cached = None
    if cached and cached.get("url") == flash_client_url and cached.get("libs"):
        return cached["libs"]
    if flash_client_url:
        try:
            xml_text = fetch_text(flash_client_url + "figuremap.xml", timeout=10)
            libs = parse_figuremap_xml(xml_text)
            if libs:
                cache_path.parent.mkdir(parents=True, exist_ok=True)
                cache_path.write_text(
                    json.dumps({"url": flash_client_url, "libs": libs}, ensure_ascii=False, separators=(",", ":")),
                    encoding="utf8",
                )
                print(f"{hotel} figuremap fetched: {len(libs)} libs")
                return libs
        except Exception as exc:
            print(f"{hotel} figuremap fetch skipped ({exc})")
    if cached and cached.get("libs"):
        return cached["libs"]
    return None


def clothing_catalog(hotel):
    furni_meta = {}
    fu_path = STATE / hotel / "furnidata.json"
    if fu_path.exists():
        try:
            furni = json.loads(fu_path.read_text(encoding="utf8"))
            for val in furni.values():
                if not isinstance(val, dict) or val.get("specialtype") != 23:
                    continue
                cp = str(val.get("customparams") or "").strip()
                if not cp:
                    continue
                cn = str(val.get("classname") or "")
                fl = str(val.get("furniline") or "")
                tag = None
                if RE_LTD.search(cn) or RE_LTD.search(fl):
                    tag = "ltd"
                elif RE_NFT.search(cn) or "nft" in fl.lower():
                    tag = "nft"
                elif RE_RARE.search(cn) or RE_RARE.search(fl):
                    tag = "rare"
                fname = str(val.get("name") or "").strip()
                if re.fullmatch(r"\S+ name|\$.*\$", fname, re.I):
                    fname = ""
                for tok in cp.split(","):
                    tok = tok.strip()
                    if not tok.isdigit():
                        continue
                    sid = int(tok)
                    cur = furni_meta.get(sid)
                    if not cur:
                        furni_meta[sid] = {"t": tag, "n": fname or None}
                    else:
                        if tag and (not cur["t"] or TAG_PRIORITY.get(tag, 0) > TAG_PRIORITY.get(cur["t"], 0)):
                            cur["t"] = tag
                        if not cur["n"] and fname:
                            cur["n"] = fname
        except Exception:
            furni_meta = {}

    return furni_meta


def library_label(lid):
    parts = re.split(r"_[UMF]_", lid, maxsplit=1, flags=re.I)
    if len(parts) != 2:
        return ""
    stem = re.sub(r"^nft|_nft$", "", parts[1], flags=re.I)
    return " ".join(word.capitalize() for word in stem.split("_") if word)


def build_hotel(hotel, stats, catalogs):
    fd_path = STATE / hotel / "figurepartlist_json.json"
    ev_path = STATE / hotel / "external_variables.json"
    et_path = STATE / hotel / "external_texts.json"
    if not fd_path.exists():
        stats["errors"].append(hotel)
        print(f"{hotel} skipped (missing figurepartlist_json.json)")
        return

    fd = json.loads(fd_path.read_text(encoding="utf8"))
    ext_vars = json.loads(ev_path.read_text(encoding="utf8")) if ev_path.exists() else {}
    ext_texts = json.loads(et_path.read_text(encoding="utf8")) if et_path.exists() else {}

    flash_client_url = parse_flash_client_url(ext_vars)

    xml_colors = {}
    try:
        xml_colors = parse_figuredata_xml_colors(ext_vars, stats)
    except Exception as exc:
        stats["errors"].append(hotel)
        print(f"{hotel}: palette fallback to JSON ({exc})")
        xml_colors = {}

    palettes = {}
    for key, val in fd.items():
        if not key.startswith("palette:") or key.count(":") != 2:
            continue
        _, pid, _ = key.split(":", 2)
        cid = val["id"]
        hx = xml_colors.get(f"{pid}:{cid}") or normalize_hex(pid, cid, val.get("content"))
        palettes.setdefault(pid, []).append({
            "id": int(cid),
            "hex": hx,
            "club": int(val.get("club", 0) or 0),
            "idx": int(val.get("index", 0) or 0),
            "sel": int(val.get("selectable", 1) or 0),
        })
    for pid in palettes:
        palettes[pid].sort(key=lambda c: (c["idx"], c["id"]))

    settypes = {}
    for key, val in fd.items():
        if not key.startswith("settype:") or key.count(":") != 1:
            continue
        stype = str(val["type"])
        settypes[stype] = {
            "palette": str(val["paletteid"]),
            "mand_m": int(val.get("mand_m_0", 0) or 0),
            "mand_f": int(val.get("mand_f_0", 0) or 0),
            "sets": [],
        }

    for key, val in fd.items():
        if not key.startswith("settype:") or key.count(":") != 2:
            continue
        _, stype, _ = key.split(":", 2)
        if stype not in settypes:
            continue
        parts = []
        for p in as_list(val.get("part")):
            parts.append([
                str(p["type"]),
                int(p["id"]),
                int(p.get("colorable", 0) or 0),
                int(p.get("colorindex", 0) or 0),
                int(p.get("index", 0) or 0),
            ])
        hidden_raw = val.get("hiddenlayers")
        hidden = []
        if isinstance(hidden_raw, dict):
            for hl in as_list(hidden_raw.get("layer")):
                pt = hl.get("parttype") if isinstance(hl, dict) else None
                if pt:
                    hidden.append(str(pt))
        entry = {
            "id": int(val["id"]),
            "g": str(val.get("gender", "U") or "U"),
            "c": int(val.get("club", 0) or 0),
            "col": int(val.get("colorable", 0) or 0),
            "sel": int(val.get("selectable", 0) or 0),
            "p": parts,
        }
        if int(val.get("sellable", 0) or 0):
            entry["s"] = 1
        if hidden:
            entry["h"] = hidden
        settypes[stype]["sets"].append(entry)

    for stype in settypes:
        settypes[stype]["sets"].sort(key=lambda s: s["id"])

    handitems = {}
    for k, v in ext_texts.items():
        if not k.startswith("handitem"):
            continue
        suffix = k[len("handitem"):]
        if suffix.isdigit() and int(suffix) > 0:
            handitems[str(int(suffix))] = str(v)
    handitems = dict(sorted(handitems.items(), key=lambda kv: int(kv[0])))

    libs = load_figuremap(hotel, flash_client_url)

    part_to_lib = {}
    if libs:
        for lid, plist in libs.items():
            for pk in plist:
                part_to_lib.setdefault(pk, lid)

    furni_meta = catalogs[hotel]
    alternatives = [catalogs[h] for h in ("COM", "Sandbox", "TR") if h != hotel and h in catalogs]
    for stype, st_info in settypes.items():
        for entry in st_info["sets"]:
            sid = entry["id"]
            meta = furni_meta.get(sid)
            tag = meta["t"] if meta else None
            inferred = ""
            if part_to_lib:
                for p in entry["p"]:
                    lid = part_to_lib.get(f"{p[0]}:{p[1]}") or part_to_lib.get(f"{stype}:{p[1]}")
                    if not lid:
                        continue
                    if (not meta or not meta["t"]) and RE_LIB_LTD.search(lid):
                        tag = "ltd"
                    if RE_LIB_NFT.search(lid):
                        tag = tag or "nft"
                        inferred = inferred or library_label(lid)
            if tag:
                entry["t"] = tag
            name = (meta or {}).get("n") or next(
                (catalog[sid]["n"] for catalog in alternatives if catalog.get(sid, {}).get("n")), None)
            if name:
                entry["n"] = name
            elif inferred and tag == "nft":
                entry["n"] = inferred
                entry["inferred"] = True

    payload = {
        "clientUrl": flash_client_url,
        "palettes": palettes,
        "settypes": settypes,
        "handitems": handitems,
    }
    if libs:
        payload["map"] = libs

    OUT.mkdir(parents=True, exist_ok=True)
    out_path = OUT / f"{hotel}.json"
    tmp = out_path.with_suffix(".tmp")
    tmp.write_text(
        json.dumps(payload, ensure_ascii=False, separators=(",", ":")),
        encoding="utf8",
    )
    tmp.replace(out_path)
    total_sets = sum(len(st["sets"]) for st in settypes.values())
    size_kb = out_path.stat().st_size / 1024
    print(f"{hotel}: {total_sets} sets, {len(handitems)} handitems, map={'yes' if libs else 'no'}, {size_kb:.1f} KB")


def main():
    stats = dict(hits=0, downloads=0, errors=[])
    catalogs = {h: clothing_catalog(h) for h in HOTELS}
    for hotel in HOTELS:
        build_hotel(hotel, stats, catalogs)
    print("Palette cache:", stats)
    record("palettes", **stats)


if __name__ == "__main__":
    main()
