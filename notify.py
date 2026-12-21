"""One Discord digest per hotel, restricted to the current scan."""
import json
import os
import re
import sys
from collections import Counter
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.request import Request, urlopen
from urllib.error import HTTPError

SITE = "https://serhat193.github.io/habbo-gamedata-tracker/"
NAMES = {"external_texts": "External Texts", "furnidata": "Furnidata",
         "external_variables": "External Variables", "productdata": "Productdata",
         "figurepartlist_json": "Figuredata"}
HOTELS = {"TR": "🇹🇷 TR", "COM": "🌐 COM", "Sandbox": "🧪 Sandbox"}
TSI = timezone(timedelta(hours=3))


def fresh(previous, current, hotel):
    result = {}
    for source in NAMES:
        groups = current.get(hotel, {}).get(source, {}).get("history", [])
        prior = previous.get(hotel, {}).get(source, {}).get("history", [])
        if groups and groups[:1] != prior[:1] and len(groups) > len(prior):
            result[source] = [row for page in groups[0]["pages"]
                              for row in json.loads((Path("site") / page).read_text("utf8"))]
    return result


def kind(row):
    return 0 if row[1] is None else 2 if row[2] is None else 1


def priority(source, row):
    key, old, new = row[:3]
    if source == "external_texts":
        if key.startswith("badge_"):
            return 0
        if key.startswith("quests."):
            return 1
        return 4
    if source == "furnidata":
        return 2 if old is None else 5
    if source == "external_variables":
        return 3 if key.startswith("landing.view.") else 7
    return 6


def clean(text, limit=115):
    text = " ".join(str(text).split()).replace(chr(96), "'").replace("@", "＠")
    return text if len(text) <= limit else text[:limit-1] + "…"


def preview(source, row):
    key, old, new = row[:3]
    if len(row) == 4:
        info = row[3]
        lines = []
        for field in info["keys"]:
            a,b = (old or {}).get(field), (new or {}).get(field)
            if a == b:
                continue
            for sign, val in [("-", a), ("+", b)]:
                if val is not None:
                    lines.append(sign+" "+clean(val, 80))
        return "  "+clean(info["label"]+" · "+info["code"],55)+"\n"+"\n".join(lines[:4])
    if source == "external_variables":
        if key.startswith("landing.view.dynamic.slot.") and isinstance(new or old, str):
            before = (old or "").split(";") if isinstance(old, str) else []
            after = (new or "").split(";") if isinstance(new, str) else []
            changes = [sign + " " + clean(s.replace(",", " → ", 1), 75)
                       for sign, items, other in [("+", after, before), ("-", before, after)]
                       for s in items if s and s not in other]
            if changes:
                return "\n".join(changes[:3])
        if key in ("external.override.texts.txt", "external.texts.txt"):
            return "  " + key + " · Kaynak adresi güncellendi"
    if isinstance(old, dict) and isinstance(new, dict):
        fields = sorted(k for k in old.keys() | new.keys() if old.get(k) != new.get(k))
        if fields == ["revision"]:
            return "  " + clean(new.get("name") or key) + " · Revision güncellendi"
        def describe(obj):
            return clean(obj.get("classname") or key, 35) + " · " + clean(", ".join(
                f"{k}={obj.get(k)}" for k in fields), 85)
    else:
        def describe(obj):
            if isinstance(obj, dict):
                return clean(obj.get("name") or key, 70) + " (" + clean(obj.get("classname") or key, 40) + ")"
            return clean(key, 55) + "=" + clean(obj, 90)
    return "\n".join(sign + " " + describe(obj) for sign, obj in
                     [("-", old), ("+", new)] if obj is not None)


def units(text):
    return len(text.encode("utf-16-le")) // 2


def payload(hotel, sources, stamp, test=False):
    counts = Counter(kind(row) for rows in sources.values() for row in rows)
    color = [0x25A76B, 0xEB9B32, 0xD24B51][next(iter(counts))] if len(counts) == 1 else 0x3479D8
    order = sorted(sources, key=lambda s: min(priority(s, r) for r in sources[s]))
    def link(s):
        return SITE + "?hotel=" + hotel + "&source=" + s
    desc = [f"🟢 {counts[0]} eklendi   🟠 {counts[1]} değiştirildi   🔴 {counts[2]} silindi"]
    if test:
        desc.insert(0, "**TEST · Örnek kayıtlar, gerçek güncelleme yok.**")
    fence = chr(96)*3
    for source in order:
        rows = sources[source]
        lines = []
        for row in sorted(rows, key=lambda r: (priority(source, r), kind(r))):
            line = preview(source, row)
            if len(lines) >= 5 or units("\n".join(lines+[line])) > 2650//len(order):
                break
            lines.append(line)
        part = f"**[{NAMES[source]}]({link(source)})** · {len(rows)} değişiklik"
        if lines:
            part += "\n" + fence + "diff\n" + "\n".join(lines) + "\n" + fence
        if len(rows) > len(lines):
            part += f"\n*{len(rows)-len(lines)} değişiklik daha*"
        desc.append(part)
    desc.append(stamp.astimezone(TSI).strftime("%d.%m.%Y · %H:%M TSİ") +
                f"\n**[Sitede görüntüle ↗]({link(order[0])})**")
    title = ("TEST · " if test else "") + HOTELS[hotel] + " · Gamedata"
    return {"allowed_mentions": {"parse": []}, "embeds": [
        {"title": title, "color": color, "description": "\n\n".join(desc)}]}


def send(hotel, body):
    url = os.environ.get("DISCORD_WEBHOOK_" + hotel.upper(), "").strip()
    if not re.fullmatch(r"https://(?:canary\.|ptb\.)?discord(?:app)?\.com/api/(?:v\d+/)?webhooks/\d+/[\w.-]+", url):
        raise ValueError("Invalid webhook")
    req = Request(url + "?wait=true", json.dumps(body).encode(), headers={
        "Content-Type": "application/json", "User-Agent": "GamedataTracker/1.0"})
    with urlopen(req, timeout=15) as response:
        reply = json.load(response)
        if not reply.get("id") or not reply.get("channel_id"):
            raise ValueError("Missing confirmation")
        return reply["channel_id"]


def main(test=False):
    if not test:
        previous = json.loads(Path(sys.argv[1]).read_text("utf8"))
        current = json.loads(Path("site/index.json").read_text("utf8"))
        for data, path in [(previous, sys.argv[2]), (current, "site/important.json")]:
            for hotel, sources in json.loads(Path(path).read_text("utf8")).items():
                data[hotel].update(sources)
    channels = set()
    failed = False
    for hotel in HOTELS:
        try:
            if test:
                sources = {"external_texts": [["badge_name_TEST", None, "Örnek rozet"],
                           ["quests.test.name", "Eski görev", "Yeni görev"]],
                           "furnidata": [["room:test", {"name":"Örnek mobi","classname":"demo"}, None]]}
                stamp = datetime.now(TSI)
            else:
                sources = fresh(previous, current, hotel)
                if not sources:
                    continue
                stamp = datetime.fromisoformat(current[hotel][next(iter(sources))]["history"][0]["time"].replace("Z","+00:00"))
            channel = send(hotel, payload(hotel, sources, stamp, test))
            channels.add(channel)
            print(hotel, "Discord confirmed")
        except Exception as exc:
            failed = True
            print(hotel, "Discord failure", exc.code if isinstance(exc, HTTPError) else type(exc).__name__)
    if test:
        print("Distinct channels:",len(channels))
        failed |= len(channels) != len(HOTELS)
    return failed


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:] == ["--test"]))
