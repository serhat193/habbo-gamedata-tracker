"""Generate read-only furniture and text lookups for the Pages artifact after scanning."""
import json
from pathlib import Path


def read(path):
    return json.loads(Path(path).read_text(encoding="utf8"))


def write(path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(rows, ensure_ascii=False, separators=(",", ":")), encoding="utf8")


def build(output):
    for hotel in read("site/index.json"):
        state = Path("state") / hotel
        write(output / "texts" / f"{hotel}.json", read(state / "external_texts.json"))
        products = read(state / "productdata.json")
        targets = set(products) | {key[:-3] for key in products if key.lower().endswith("_bd")}
        icons = {}
        buckets = {f"{i:02}": {} for i in range(100)}
        for key, item in read(state / "furnidata.json").items():
            bucket = key.split(":")[-1][-2:].zfill(2)
            buckets[bucket][key] = item
            code = item.get("classname") or ""
            if code in targets and "roomdeal" not in code.lower():
                icons[code] = [item.get("revision"), key]
        write(output / "icons" / f"{hotel}.json", icons)
        for bucket, rows in buckets.items():
            write(output / "furni" / hotel / f"{bucket}.json", rows)


if __name__ == "__main__":
    build(Path("site"))
