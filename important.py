"""Incremental, derived feed. Raw history and reference snapshots are read-only."""
import json
import re
from pathlib import Path

TECH = {"external.figurepartlist.txt", "external.override.texts.txt",
        "external.texts.txt", "furnidata.load.url", "productdata.load.url"}
OFFERS = ("offerid", "bcofferid", "bc", "buyout")


def identity(key):
    badge = re.fullmatch(r"badge_(name|desc)_(.+)", key)
    if badge:
        code = badge[2]
        return "Rozet", code, {k: f"badge_{k}_{code}" for k in ("name", "desc")}
    match = re.fullmatch(r"(quests\..+\.\d+)\.(name|desc|hint|completed|chaincaption|chaininfo)", key)
    if match:
        chain = match[2].startswith("chain")
        fields = ("chaincaption", "chaininfo") if chain else ("name", "desc", "hint", "completed")
        return ("Görev zinciri" if chain else "Görev"), match[1], {k: match[1]+"."+k for k in fields}


def grouped(rows, snapshot):
    changes = {key: (old, new) for key, old, new in rows}
    seen = set()
    for row in rows:
        spec = identity(row[0])
        if not spec:
            yield row
            continue
        title, code, keys = spec
        if (title, code) in seen:
            continue
        seen.add((title, code))
        before, after = {}, {}
        for field, key in keys.items():
            old, new = changes.get(key, (snapshot.get(key), snapshot.get(key)))
            if old is not None:
                before[field] = old
            if new is not None:
                after[field] = new
        yield [next(iter(keys.values())), before or None, after or None,
               {"label": title, "code": code, "keys": keys}]


def stable(source, rows, memory, success=True):
    """Count only successful polls, including unchanged hashes. Keep last accepted pair."""
    out = []
    changed = {r[0]: r for r in rows}
    for key in list(changed) + [k for k,v in memory.items() if v.get("hits") and k not in changed]:
        if source == "external_variables" and key in TECH:
            continue
        record = memory.get(key)
        if key in changed:
            _, old, new = changed[key]
            if old is None or new is None:
                memory.pop(key, None)
                out.append(changed[key])
                continue
        else:
            old = new = record["pending"]
        furni = source == "furnidata"
        def part(obj):
            return {k: obj[k] for k in OFFERS if k in obj} if furni else obj

        def replace(obj, values):
            if not furni:
                return values
            return {**{k:v for k,v in obj.items() if k not in OFFERS}, **values}

        if record is None and part(old) == part(new):
            out.append(changed[key])
            continue
        record = memory.setdefault(key, {"current":part(old)})
        accepted, actual = record["current"], part(new)
        if actual == accepted:
            record.pop("pending", None)
            record.pop("hits", None)
        elif "previous" in record and actual == record["previous"]:
            record["pending"] = new
            record["hits"] = record.get("hits", 0) + int(success)
            if record["hits"] >= 3:
                memory[key] = {"previous":accepted, "current":actual}
        else:
            memory[key] = {"previous":accepted, "current":actual}
        a, b = replace(old, accepted), replace(new, memory[key]["current"])
        if a != b:
            out.append([key, a, b])
    return out


def build(index, load, save, cache, feed, stamp=None, successful=()):
    for hotel, items in index.items():
        for source, item in items.items():
            if source not in ("external_texts", "external_variables", "furnidata"):
                continue
            state = cache.setdefault(hotel, {}).setdefault(source, {})
            history = feed.setdefault(hotel, {}).setdefault(source, {"history":[]})["history"]
            unseen = []
            for group in item["history"]:
                if group["time"] == state.get("cursor"):
                    break
                unseen.append(group)
            def emit(when, rows):
                if not rows:
                    return
                pages = []
                for i in range(0, len(rows), 100):
                    name = f"important/{hotel}/{source}/{when.replace(':','')}-{i//100}.json"
                    save("site/"+name, rows[i:i+100])
                    pages.append(name)
                history.insert(0, dict(time=when, pages=pages, size=len(rows)))

            def read_rows(g):
                return [r for page in g["pages"] for r in load("site/"+page)]

            if source == "external_texts":
                if not unseen:
                    continue
                # Rewind from the current snapshot to recover unchanged fields at each date.
                snapshot = load(f"state/{hotel}/{source}.json")
                for g in unseen:
                    rows = read_rows(g)
                    g["derived"] = list(grouped(rows, snapshot))
                    for key, old, _ in rows:
                        snapshot[key] = old
                for g in reversed(unseen):
                    emit(g["time"], g.pop("derived"))
            else:
                memory = state.setdefault("records", {})
                for g in reversed(unseen):
                    emit(g["time"], stable(source, read_rows(g), memory))
                if stamp and (hotel, source) in successful and not unseen:
                    emit(stamp, stable(source, [], memory))
            if unseen:
                state["cursor"] = unseen[0]["time"]


def update(index, stamp=None, successful=()):
    from tracker import read, save
    state, output = Path("state/filter.json"), Path("site/important.json")
    cache = read(state) if state.exists() and output.exists() else {}
    feed = read(output) if cache else {}
    build(index, lambda p: read(Path(p)), lambda p,d: save(Path(p),d),
          cache, feed, stamp, successful)
    save(state, cache)
    save(output, feed)


if __name__ == "__main__":
    update(json.loads(Path("site/index.json").read_text("utf8")))
