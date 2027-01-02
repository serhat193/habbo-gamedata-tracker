import json
import re
import os
import time
import random
import ssl
from scan_status import record
from http.client import IncompleteRead
from urllib.error import HTTPError
from pathlib import Path
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor
from urllib.request import Request, urlopen

HOTELS = {"TR": "www.habbo.com.tr", "COM": "www.habbo.com", "Sandbox": "sandbox.habbo.com"}
SITE = Path("site")


def array(x):
    return x if isinstance(x, list) else [x]


def furniture(data):
    for group in ("room", "wall"):
        for item in data[group + "itemtypes"]["furnitype"]:
            if not isinstance(item["classname"], str) or not isinstance(item["revision"], int):
                raise ValueError("Geçersiz mobi")
            yield f'{group}:{int(item["id"])}', item


def products(data):
    for item in data["productdata"]["product"]:
        yield str(item["code"]) if item["code"] != "" else "[code boş]", item


def figures(data):
    root = data["figuredata"]
    for section, group, child, key in (("sets", "settype", "set", "type"),
                                       ("colors", "palette", "color", "id")):
        for parent in array(root[section][group]):
            prefix = f'{group}:{parent[key]}'
            yield prefix, {k: v for k, v in parent.items() if k != child}
            for row in array(parent[child]):
                if "part" in row:
                    row["part"] = sorted(array(row["part"]), key=lambda p: json.dumps(p, sort_keys=True))
                yield f'{prefix}:{row["id"]}', row


def properties(raw):
    for line in raw.split("\n"):
        if not line.strip():
            continue
        key, sep, value = line.rstrip("\r").partition("=")
        if not sep:
            value = {"satır": line}
        yield key, value


PARSERS = {"furnidata": furniture, "external_texts": properties,
           "external_variables": properties, "productdata": products,
           "figurepartlist_json": figures}


def parse(source, raw):
    parser = PARSERS[source]
    grouped = {}
    for key, value in parser(raw if parser is properties else json.loads(raw)):
        if not isinstance(key, str) or not key.strip():
            raise ValueError("Boş anahtar")
        grouped.setdefault(key, []).append(value)
    rows = {k: v[0] if len(v) == 1 else sorted(v, key=lambda x: json.dumps(x, sort_keys=True))
            for k, v in grouped.items()}
    if parser is properties and raw.count("=") < len(rows) * .95:
        raise ValueError("Eksik ayırıcılar")
    if not rows:
        raise ValueError("Boş kaynak")
    return rows


def changes(old, new):
    if len(old.keys() - new.keys()) > max(5, len(old) * .2):
        raise ValueError("Toplu silme koruması")
    return [[k, old.get(k), new.get(k)] for k in sorted(old.keys() | new.keys())
            if old.get(k) != new.get(k)]


def fetch(url):
    for attempt in range(3):
        start = time.monotonic()
        try:
            with urlopen(Request(url, headers={"User-Agent": "HabboGamedataTracker/1.0"}), timeout=25) as response:
                if response.status != 200:
                    raise ValueError(response.status)
                return response.read().decode("utf-8-sig")
        except (OSError, IncompleteRead) as exc:
            reason = getattr(exc, "reason", exc)
            transient = not isinstance(reason, ssl.SSLCertVerificationError)
            if isinstance(exc, HTTPError):
                transient = exc.code in (408, 429, 500, 502, 503, 504)
                exc.close()
            print(f"GET {url} attempt={attempt+1}/3 elapsed={time.monotonic()-start:.2f}s "
                  f"{type(exc).__name__}: {exc}", flush=True)
            if attempt == 2 or not transient:
                raise
            delay = 2 ** attempt + random.uniform(0, 1)
            if isinstance(exc, HTTPError) and exc.headers:
                wait = exc.headers.get("Retry-After", "").strip()
                if wait:
                    # Avoid both early retries and blocking the next scheduled scan.
                    if not wait.isdecimal() or int(wait) > 30:
                        raise
                    delay = max(delay, int(wait))
            time.sleep(delay)


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, sort_keys=True, separators=(",", ":")),
                   encoding="utf8")
    tmp.replace(path)


def read(path):
    return json.loads(path.read_text(encoding="utf8"))


def update(hotel, source, info, previous, stamp):
    token = info["hash"]
    if not re.fullmatch("[0-9a-f]{40}", token) or not info["url"].startswith(
            "https://" + HOTELS[hotel] + "/gamedata/"):
        raise ValueError("Geçersiz kaynak adresi veya hash")
    if previous.get("hash") == token:
        return previous
    path = Path("state", hotel, source + ".json")
    rows = parse(source, fetch(info["url"].rstrip("/") + "/" + token))
    events = changes(read(path), rows) if previous else []
    history = previous.get("history", [])
    if events:
        base = f"history/{hotel}/{source}/{stamp.replace(':','')}"
        pages = []
        for i in range(0, len(events), 100):
            name = f"{base}-{i//100}.json"
            save(SITE / name, events[i:i+100])
            pages.append(name)
        history = [{"time": stamp, "pages": pages, "size": len(events)}] + history
    if not previous or events:
        save(path, rows)
    print(hotel, source, len(rows), "records,", len(events), "changes")
    return dict(hash=token, count=len(rows), since=previous.get("since", stamp), history=history)


def scan():
    stamp = datetime.now(timezone.utc).isoformat(timespec="seconds").replace("+00:00", "Z")
    index = SITE / "index.json"
    data = read(index) if index.exists() else {}
    errors = []
    successful = set()
    def hotel_scan(hotel):
        current = data.setdefault(hotel, {})
        try:
            listing = json.loads(fetch("https://" + HOTELS[hotel] + "/gamedata/hashes2"))["hashes"]
            available = {x["name"]: x for x in listing if isinstance(x, dict) and "name" in x}
        except Exception as exc:
            errors.append((hotel, str(exc)))
            return
        for source in PARSERS:
            try:
                current[source] = update(hotel, source, available[source], current.get(source, {}), stamp)
                successful.add((hotel, source))
            except Exception as exc:
                errors.append((hotel, source, str(exc)))

    with ThreadPoolExecutor(3) as pool:
        list(pool.map(hotel_scan, HOTELS))
    save(index, data)
    import important
    important.update(data, stamp, successful)
    record("scan", hotels={h: [s for s in PARSERS if (h, s) in successful] for h in HOTELS},
           errors=[list(e[:-1]) for e in errors])
    for error in errors:
        print("ERROR", ascii(error))
    print(f"Scan complete: {len(successful)}/{len(HOTELS)*len(PARSERS)} sources at "
          f"{datetime.now(timezone.utc).isoformat(timespec='seconds')}")
    if not os.getenv("GITHUB_ACTIONS") and not errors:
        save(SITE / "local.json", stamp)
    return bool(errors)


if __name__ == "__main__":
    raise SystemExit(scan())

