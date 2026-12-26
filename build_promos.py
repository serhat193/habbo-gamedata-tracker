import json, re
from datetime import datetime, timedelta, timezone
from pathlib import Path


def build(variables, texts):
    result = {}
    def string(source, key):
        value = source.get(key)
        if isinstance(value, list):
            value = value[-1] if value else ""
        return value if isinstance(value, str) else ""
    for i in range(2, 6):
        entries = []
        raw = string(variables, f"landing.view.dynamic.slot.{i}.conf")
        for part in raw.split(";"):
            date, _, code = part.strip().partition(",")
            code = code.strip()
            if not code:
                continue
            try:
                # 12:00 in a slot is 14:00 in Turkey, including date rollover.
                start = datetime.strptime(date.strip(), "%Y-%m-%d %H:%M").replace(tzinfo=timezone(timedelta(hours=1)))
            except ValueError:
                continue
            prefix = "landing.view." + code + "."
            conf = string(variables, prefix+"conf")
            fields = dict(entry.split(",",1) for entry in conf.split(";") if "," in entry)
            title = string(texts, fields.get("caption","")) or string(texts, prefix+"header")
            body = string(texts, fields.get("bodytext","")) or string(texts, prefix+"body")
            if body.strip() == ".":
                body = ""
            layout = string(variables, prefix+"layout")
            match = re.search(r"(?:\$\{image\.library\.url\}|https?://images\.habbo\.com/c_images/)([\w/-]+\.(?:png|gif|jpe?g|webp))(?=;|$)",layout,re.I)
            image = "https://images.habbo.com/c_images/"+match[1] if match else None
            entries.append(dict(at=int(start.timestamp()*1000),code=code,body=body,title=title or code,image=image))
        result[str(i)] = sorted(entries,key=lambda e:e["at"])
    return result


if __name__ == "__main__":
    for hotel in ("TR", "COM", "Sandbox"):
        def snapshot(key):
            return json.loads(Path("state", hotel, key + ".json").read_text(encoding="utf8"))
        slots = build(snapshot("external_variables"), snapshot("external_texts"))
        Path("site", f"promos-{hotel}.json").write_text(
            json.dumps(dict(slots=slots, live=True), ensure_ascii=False), encoding="utf8")
