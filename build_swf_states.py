"""Incremental SWF state metadata indexer for Habbo furni.

Scans unique ``base_classname:revision`` SWF files referenced by the hotels in
``site/index.json``, reads only ``DefineBinaryData`` (tag 87) XML definitions,
and caches compact state/transition/animation metadata in
``state/furnistatedata.json``.

Entry format::

    "base_classname:revision": [
        main_states, trans_states, anim_bits,
        directions, visual_bits, layer_count, max_frames, tags, swf_kb
    ]
    # anim_bits: 0=static, 1=main/idle animated, 2=transition-only animated, 3=both
    # visual_bits: 1=shadow, 2=glow(ADD), 4=alpha(<255), 8=colorLayer
    # or null when the SWF returns 404/403 or has no valid visualization XML.

Transient errors (429 / 5xx / network timeouts) are NOT written to the cache
so subsequent runs automatically retry them.
"""
from __future__ import annotations

import argparse
import http.client
from scan_status import record
import json
import math
import os
import re
import struct
import sys
import threading
import time
import urllib.parse
import xml.etree.ElementTree as ET
import zlib
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

ROOT = Path(__file__).resolve().parent
INDEX_PATH = ROOT / "site" / "index.json"
STATE_DIR = ROOT / "state"
OUTPUT_PATH = STATE_DIR / "furnistatedata.json"

CDN_HOST = "images.habbo.com"
CDN_PREFIX = "/dcr/hof_furni/"
USER_AGENT = "HabboGamedataTracker/1.0"

MAX_SWF_BYTES = 16 * 1024 * 1024
MAX_INFLATED_BYTES = 64 * 1024 * 1024
MAX_BINARY_BYTES = 8 * 1024 * 1024
REQUEST_TIMEOUT = 15
CHECKPOINT_EVERY = 500
ENTRY_LEN = 11
VIS_SHADOW = 1
VIS_GLOW = 2
VIS_ALPHA = 4
VIS_COLOR = 8
# Exact legacy revisions only. Later revisions must still be discovered.
SKIP_REVISIONS = frozenset({
    "BattleShip:0", "Chess:0", "Poker:0", "TicTacToe:0",
    "ads_clwall3:34082", "floortile:0", "h25_monkeybzn_pole:73253",
    "horse_hairdye_04_horsesho:40239", "kinkysofa:11551",
    "nft_china_light:70317", "post.it.vd:0", "post.it:0",
    "poster:56783", "soft_jaggara_norja:437", "ticket:0",
})
RETRY_DELAYS = (1.5, 3.0, 6.0)
RATE_LIMIT_PAUSE = 2.0

_ASSET_KEY_RE = re.compile(r"_(\d+)_([a-z]+)_(\d+)_(\d+)$", re.IGNORECASE)
_DOCTYPE_RE = re.compile(r"<!DOCTYPE", re.IGNORECASE)

_thread_local = threading.local()
_throttle_lock = threading.Lock()
_throttle_until = 0.0


def _local_name(tag: str) -> str:
    return tag.split("}", 1)[-1].lower() if "}" in tag else tag.lower()


def _parse_int(value: str | None) -> int | None:
    if value is None:
        return None
    s = value.strip()
    if not s:
        return None
    try:
        return int(s)
    except ValueError:
        try:
            f = float(s)
        except ValueError:
            return None
        if not math.isfinite(f) or not f.is_integer():
            return None
        return int(f)


def _direct_children(elem: ET.Element, tag_name: str) -> list[ET.Element]:
    target = tag_name.lower()
    return [child for child in elem if _local_name(child.tag) == target]


def _extract_binary_tags(body: bytes) -> list[bytes]:
    if len(body) < 9:
        return []
    nbits = body[0] >> 3
    rect_bytes = math.ceil((5 + 4 * nbits) / 8)
    pos = rect_bytes + 4  # frameRate (2) + frameCount (2)
    out: list[bytes] = []
    total = len(body)

    while pos + 2 <= total:
        tag_header = struct.unpack_from("<H", body, pos)[0]
        pos += 2
        tag_type = tag_header >> 6
        tag_len = tag_header & 0x3F
        if tag_len == 0x3F:
            if pos + 4 > total:
                break
            tag_len = struct.unpack_from("<I", body, pos)[0]
            pos += 4
        if tag_type == 0:
            break
        end = pos + tag_len
        if end > total:
            break
        if tag_type == 87 and 6 < tag_len <= MAX_BINARY_BYTES:
            out.append(body[pos + 6 : end])
        pos = end

    return out


def parse_swf_states(raw_bytes: bytes) -> list | None:
    """Extract compact 9-field SWF metadata list from SWF bytes.

    Returns ``[main_states, trans_states, anim_bits, directions, visual_bits,
    layer_count, max_frames, tags, swf_kb]`` or ``None`` if the data is not a
    valid CWS/FWS SWF or lacks a valid ``<visualization>`` definition.
    """
    if not raw_bytes or len(raw_bytes) < 8 or len(raw_bytes) > MAX_SWF_BYTES:
        return None

    sig = raw_bytes[:3]
    if sig == b"CWS":
        try:
            decomp = zlib.decompressobj()
            body = decomp.decompress(raw_bytes[8:], MAX_INFLATED_BYTES)
            if decomp.unconsumed_tail:
                return None
        except zlib.error:
            return None
    elif sig == b"FWS":
        body = raw_bytes[8:]
    else:
        return None

    xml_docs: list[ET.Element] = []
    for payload in _extract_binary_tags(body):
        text = payload.decode("utf-8", errors="ignore").rstrip("\x00").strip()
        if not text.startswith("<") or _DOCTYPE_RE.search(text):
            continue
        try:
            root = ET.fromstring(text)
        except ET.ParseError:
            continue
        if _local_name(root.tag) == "manifest":
            continue
        xml_docs.append(root)

    if not xml_docs:
        return None

    # Gather visualization elements with size > 1 and asset layer keys.
    vis_elements: list[tuple[int, ET.Element]] = []
    # Maps (size, letter) -> set of frame ids present in asset definitions.
    asset_frames: dict[tuple[int, str], set[int]] = {}
    asset_dirs: dict[int, set[int]] = {}
    shadow_sizes: set[int] = set()
    asset_sizes: set[int] = set()
    logic_type = ""
    vis_type = ""

    for doc in xml_docs:
        for elem in doc.iter():
            tag = _local_name(elem.tag)
            if tag == "object":
                if not logic_type and elem.attrib.get("logic"):
                    logic_type = elem.attrib.get("logic", "").strip()
                if not vis_type and elem.attrib.get("visualization"):
                    vis_type = elem.attrib.get("visualization", "").strip()
            elif tag == "visualization":
                size = _parse_int(elem.attrib.get("size"))
                if size is not None and size > 1:
                    vis_elements.append((size, elem))
            elif tag == "asset":
                if "mimeType" in elem.attrib:
                    continue
                name = elem.attrib.get("name", "")
                match = _ASSET_KEY_RE.search(name)
                if match:
                    a_size = int(match.group(1))
                    letter = match.group(2).lower()
                    a_dir = int(match.group(3))
                    frame_id = int(match.group(4))
                    asset_sizes.add(a_size)
                    if letter == "sd":
                        shadow_sizes.add(a_size)
                    elif 0 <= a_dir <= 7:
                        asset_dirs.setdefault(a_size, set()).add(a_dir)
                    asset_frames.setdefault((a_size, letter), set()).add(frame_id)

    if not vis_elements:
        return None

    # Choose size 64 if available, otherwise largest size > 1.
    chosen_size, chosen_vis = max(
        vis_elements,
        key=lambda item: (1 if item[0] == 64 else 0, item[0]),
    )

    # Layer count mirrors swf-viewer.js: clamp [1, 26], fallback to <layers>/<layer> count.
    base_layers: list[ET.Element] = []
    for container in _direct_children(chosen_vis, "layers"):
        base_layers.extend(_direct_children(container, "layer"))
    parsed_layer_count = _parse_int(chosen_vis.attrib.get("layerCount"))
    raw_layer_count = parsed_layer_count if parsed_layer_count is not None else (len(base_layers) or 1)
    layer_count = min(26, max(1, raw_layer_count))

    # Animation elements.
    anim_els: list[ET.Element] = []
    for container in _direct_children(chosen_vis, "animations"):
        anim_els.extend(_direct_children(container, "animation"))
    if not anim_els:
        anim_els = [el for el in chosen_vis.iter() if _local_name(el.tag) == "animation"]

    main_ids: set[int] = set()
    trans_ids: set[int] = set()
    anim_by_id: dict[int, ET.Element] = {}

    for anim_el in anim_els:
        anim_id = _parse_int(anim_el.attrib.get("id"))
        if anim_id is None:
            continue
        anim_by_id[anim_id] = anim_el
        trans_to = _parse_int(anim_el.attrib.get("transitionTo")) if "transitionTo" in anim_el.attrib else None
        if trans_to is not None:
            trans_ids.add(anim_id)
        else:
            main_ids.add(anim_id)

    # Ensure state 0 is included unless explicitly defined with all layers empty/hidden
    # AND at least one other main state exists.
    if 0 not in main_ids and 0 not in trans_ids:
        main_ids.add(0)
    elif 0 in main_ids and len(main_ids) > 1 and 0 in anim_by_id:
        if _is_state_empty(anim_by_id[0], chosen_size, layer_count, asset_frames, chosen_size in asset_sizes):
            main_ids.discard(0)

    main_anim = 1 if any(aid in anim_by_id and _anim_has_multi_frame(anim_by_id[aid]) for aid in main_ids) else 0
    trans_anim = 2 if any(aid in anim_by_id and _anim_has_multi_frame(anim_by_id[aid]) for aid in trans_ids) else 0

    # Directions: prefer <directions><direction id="..."/>, fall back to asset dirs.
    dir_ids: set[int] = set()
    dir_els: list[ET.Element] = []
    for container in _direct_children(chosen_vis, "directions"):
        for d_el in _direct_children(container, "direction"):
            dir_els.append(d_el)
            d_id = _parse_int(d_el.attrib.get("id"))
            if d_id is not None and 0 <= d_id <= 7:
                dir_ids.add(d_id)
    directions = sorted(dir_ids) if dir_ids else sorted(asset_dirs.get(chosen_size, set()))

    # Visual flags & custom tags from base layers and direction layer overrides.
    visual_bits = VIS_SHADOW if chosen_size in shadow_sizes else 0
    tags: set[str] = set()
    inspect_layers: list[ET.Element] = list(base_layers)
    for d_el in dir_els:
        inspect_layers.extend(_direct_children(d_el, "layer"))
    for l_el in inspect_layers:
        ink = (l_el.attrib.get("ink") or "").strip().upper()
        if ink in ("ADD", "33"):
            visual_bits |= VIS_GLOW
        alpha = _parse_int(l_el.attrib.get("alpha"))
        tag_val = (l_el.attrib.get("tag") or "").strip()
        if alpha is not None and 0 <= alpha < 255 and tag_val.lower() != "shadow":
            visual_bits |= VIS_ALPHA
        if tag_val:
            tags.add(tag_val)

    # Color layers under <colors><color><colorLayer>.
    has_color = False
    for c_container in _direct_children(chosen_vis, "colors"):
        for c_el in _direct_children(c_container, "color"):
            if _direct_children(c_el, "colorLayer"):
                has_color = True
                break
        if has_color:
            break
    if has_color:
        visual_bits |= VIS_COLOR

    # Longest frameSequence length across all animations (min 1).
    max_frames = 1
    for anim_el in anim_by_id.values():
        for anim_layer in _direct_children(anim_el, "animationLayer"):
            for seq in _direct_children(anim_layer, "frameSequence"):
                cnt = len(_direct_children(seq, "frame"))
                if cnt > max_frames:
                    max_frames = cnt

    swf_kb = max(1, round(len(raw_bytes) / 1024))

    return [
        sorted(main_ids),
        sorted(trans_ids),
        main_anim | trans_anim,
        directions,
        visual_bits,
        layer_count,
        max_frames,
        sorted(tags),
        swf_kb,
        logic_type,
        vis_type,
    ]


def _anim_has_multi_frame(anim_el: ET.Element) -> bool:
    for anim_layer in _direct_children(anim_el, "animationLayer"):
        for seq in _direct_children(anim_layer, "frameSequence"):
            if len(_direct_children(seq, "frame")) > 1:
                return True
    return False


def _is_state_empty(
    anim_el: ET.Element,
    vis_size: int,
    layer_count: int,
    asset_frames: dict[tuple[int, str], set[int]],
    has_size_assets: bool,
) -> bool:
    """Return True when every non-shadow layer in ``anim_el`` is hidden or missing."""
    overrides: dict[int, ET.Element] = {}
    for al in _direct_children(anim_el, "animationLayer"):
        lid = _parse_int(al.attrib.get("id"))
        if lid is not None:
            overrides[lid] = al

    for lid in range(layer_count):
        letter = chr(ord("a") + lid)
        frames = asset_frames.get((vis_size, letter))
        al = overrides.get(lid)
        if al is not None:
            frame_els: list[ET.Element] = []
            for seq in _direct_children(al, "frameSequence"):
                frame_els.extend(_direct_children(seq, "frame"))
            if frame_els:
                for fr in frame_els:
                    fid = _parse_int(fr.attrib.get("id"))
                    if fid is not None:
                        if not has_size_assets or (frames and fid in frames):
                            return False
                continue
        # Layer not overridden (or empty frameSequence) defaults to frame 0.
        if not has_size_assets or (frames and 0 in frames):
            return False

    return True


def collect_active_keys(index_path: Path | None = None, state_dir: Path | None = None) -> list[str]:
    """Collect unique ``base_classname:revision`` keys across all configured hotels."""
    index_path = index_path if index_path is not None else INDEX_PATH
    state_dir = state_dir if state_dir is not None else STATE_DIR
    hotels = json.loads(index_path.read_text(encoding="utf-8"))
    keys: set[str] = set()
    for hotel in hotels:
        furni_path = state_dir / hotel / "furnidata.json"
        if not furni_path.exists():
            continue
        items = json.loads(furni_path.read_text(encoding="utf-8"))
        for item in items.values():
            classname = item.get("classname")
            revision = item.get("revision")
            if not classname or revision is None:
                continue
            base = str(classname).split("*", 1)[0]
            if base:
                keys.add(f"{base}:{revision}")
    return sorted(keys)


def _get_conn() -> http.client.HTTPSConnection:
    conn = getattr(_thread_local, "conn", None)
    if conn is None:
        conn = http.client.HTTPSConnection(CDN_HOST, timeout=REQUEST_TIMEOUT)
        _thread_local.conn = conn
    return conn


def _reset_conn() -> None:
    conn = getattr(_thread_local, "conn", None)
    if conn is not None:
        try:
            conn.close()
        except OSError:
            pass
        _thread_local.conn = None


def _wait_throttle() -> None:
    while True:
        with _throttle_lock:
            wait = _throttle_until - time.monotonic()
        if wait <= 0:
            return
        time.sleep(min(wait, 0.5))


def _bump_throttle(seconds: float) -> None:
    global _throttle_until
    with _throttle_lock:
        target = time.monotonic() + seconds
        if target > _throttle_until:
            _throttle_until = target


def fetch_and_parse(key: str, delay: float = 0.0) -> tuple[str, str, list | None]:
    """Fetch a single SWF and parse its states.

    Returns ``(key, status, value)`` where status is one of:
    - ``"ok"``: valid parsed metadata list
    - ``"null"``: definitive 404/403 or invalid SWF content (cache as null)
    - ``"error"``: transient 429/5xx/network failure (do not cache)
    - ``"rate_limited"``: transient failure caused by 429 (do not cache)
    """
    base, rev = key.rsplit(":", 1)
    path = f"{CDN_PREFIX}{urllib.parse.quote(rev, safe='')}/{urllib.parse.quote(base, safe='')}.swf"
    headers = {"User-Agent": USER_AGENT, "Connection": "keep-alive"}
    saw_429 = False

    for attempt in range(len(RETRY_DELAYS)):
        _wait_throttle()
        if delay > 0:
            time.sleep(delay)
        try:
            conn = _get_conn()
            conn.request("GET", path, headers=headers)
            resp = conn.getresponse()
            status = resp.status
            if status in (404, 403):
                resp.read()
                return (key, "null", None)
            if status == 429:
                resp.read()
                saw_429 = True
                _bump_throttle(RATE_LIMIT_PAUSE)
                if attempt < len(RETRY_DELAYS) - 1:
                    time.sleep(RETRY_DELAYS[attempt])
                    continue
                return (key, "rate_limited", None)
            if status >= 500:
                resp.read()
                if attempt < len(RETRY_DELAYS) - 1:
                    time.sleep(RETRY_DELAYS[attempt])
                    continue
                return (key, "error", None)
            if status != 200:
                resp.read()
                return (key, "null", None)

            raw = resp.read(MAX_SWF_BYTES + 1)
            if len(raw) > MAX_SWF_BYTES:
                return (key, "null", None)
            parsed = parse_swf_states(raw)
            if parsed is None:
                return (key, "null", None)
            return (key, "ok", parsed)
        except (http.client.HTTPException, OSError, TimeoutError):
            _reset_conn()
            if attempt < len(RETRY_DELAYS) - 1:
                time.sleep(RETRY_DELAYS[attempt])
                continue
            return (key, "rate_limited" if saw_429 else "error", None)

    return (key, "rate_limited" if saw_429 else "error", None)


def load_cache(path: Path = OUTPUT_PATH) -> dict[str, list | None]:
    if not path.exists():
        return {}
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else {}
    except (OSError, json.JSONDecodeError):
        return {}


def save_cache(data: dict[str, list | None], path: Path = OUTPUT_PATH) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, separators=(",", ":"), sort_keys=True), encoding="utf-8")
    os.replace(tmp, path)


def _render_progress(done: int, total: int, rate: float, elapsed: float, width: int = 20) -> str:
    ratio = done / total if total > 0 else 1.0
    filled = min(width, int(round(ratio * width)))
    bar = "\u2588" * filled + "\u2591" * (width - filled)
    remaining = int(round((total - done) / rate)) if rate > 0 and done < total else 0
    return f"\r[{bar}] {ratio * 100:5.1f}% ({done}/{total}) · {rate:.0f}/sn · kalan {remaining}sn"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build incremental state/furnistatedata.json from Habbo SWFs.")
    parser.add_argument("--workers", type=int, default=16, help="Concurrent HTTP workers (default: 16)")
    parser.add_argument("--limit", type=int, default=0, help="Max missing items to fetch (0 = all)")
    parser.add_argument("--retry-errors", action="store_true", help="Retry entries currently cached as null")
    parser.add_argument("--delay", type=float, default=0.0, help="Optional per-request delay in seconds")
    parser.add_argument("--output", type=Path, default=OUTPUT_PATH, help="Output JSON path")
    args = parser.parse_args(argv)

    start = time.monotonic()
    active_keys = collect_active_keys()
    active_set = set(active_keys)
    cache = load_cache(args.output)

    # Prune stale keys only on full runs.
    pruned = 0
    if not args.limit:
        stale = [k for k in cache if k not in active_set]
        for k in stale:
            del cache[k]
        pruned = len(stale)

    eligible = [k for k in active_keys if k not in SKIP_REVISIONS]
    missing = [
        k for k in eligible
        if k not in cache or (isinstance(cache[k], list) and len(cache[k]) < ENTRY_LEN)
    ]
    if args.retry_errors:
        missing.extend(k for k in eligible if k in cache and cache[k] is None)
    queued = max(0, len(missing) - args.limit) if args.limit else 0
    if args.limit > 0:
        missing = missing[: args.limit]

    if not missing:
        record("furni", total=len(active_keys), updated=0, failed=0, pending=0)
        if pruned > 0 or not args.output.exists():
            save_cache(cache, args.output)
        elapsed = time.monotonic() - start
        print(
            f"Up to date: {len(cache)} cached, {len(active_keys)} active, "
            f"{pruned} pruned, 0 downloaded ({elapsed:.2f}s)."
        )
        return 0

    print(
        f"Scanning {len(missing)} SWFs ({len(cache)} cached, {len(active_keys)} active, "
        f"workers={args.workers}, delay={args.delay})...",
        flush=True,
    )

    ok = null_count = err_count = rl_count = processed = since_save = 0
    dirty = pruned > 0
    interrupted = False
    is_tty = sys.stdout.isatty()
    last_bar = 0.0

    try:
        with ThreadPoolExecutor(max_workers=max(1, args.workers)) as pool:
            futures = {pool.submit(fetch_and_parse, k, args.delay): k for k in missing}
            for fut in as_completed(futures):
                key, status, value = fut.result()
                processed += 1
                if status == "ok":
                    cache[key] = value
                    ok += 1
                    since_save += 1
                    dirty = True
                elif status == "null":
                    null_count += 1
                    if key not in cache:
                        cache[key] = None
                        since_save += 1
                        dirty = True
                elif status == "rate_limited":
                    rl_count += 1
                    err_count += 1
                else:
                    err_count += 1

                if since_save >= (10 if args.limit else CHECKPOINT_EVERY):
                    save_cache(cache, args.output)
                    since_save = 0
                    dirty = False

                now = time.monotonic()
                elapsed = max(0.001, now - start)
                rate = processed / elapsed
                if is_tty:
                    if processed == len(missing) or now - last_bar >= 0.2:
                        sys.stdout.write(_render_progress(processed, len(missing), rate, elapsed))
                        sys.stdout.flush()
                        last_bar = now
                elif processed % CHECKPOINT_EVERY == 0 or processed == len(missing):
                    print(
                        f"  [{processed}/{len(missing)}] ok={ok} null={null_count} "
                        f"err={err_count} (429={rl_count}) rate={rate:.1f}/s elapsed={elapsed:.1f}s",
                        flush=True,
                    )
    except KeyboardInterrupt:
        interrupted = True
        if is_tty:
            sys.stdout.write("\n")
            sys.stdout.flush()
        print("Interrupted; saving checkpoint...", flush=True)
    else:
        if is_tty and processed > 0:
            sys.stdout.write("\n")
            sys.stdout.flush()
    finally:
        if dirty:
            save_cache(cache, args.output)

    elapsed = time.monotonic() - start
    print(
        f"Done{' (interrupted)' if interrupted else ''}: processed={processed} ok={ok} "
        f"null={null_count} err={err_count} (429={rl_count}) pruned={pruned} "
        f"total_cached={len(cache)} elapsed={elapsed:.1f}s"
    )
    record("furni", total=len(active_keys), updated=ok, failed=err_count+null_count, pending=queued)
    return 130 if interrupted else 0


if __name__ == "__main__":
    raise SystemExit(main())
