"""Compact archive for Pages. Full records stay in the existing furni buckets."""
from pathlib import Path
import json

columns = ("id classname name category furniline environment revision xdim ydim height "
           "defaultdir specialtype customparams offerid bcofferid rentofferid").split()
flags = ("rare cansiton canlayon canstandon canputstuffon tradeable recyclable "
         "canrelink buyout bc rentbuyout excludeddynamic").split()

def compact(items):
    rows=[]
    for key,item in items.items():
        mask=known=0
        for bit,name in enumerate(flags):
            if isinstance(item.get(name),bool):
                known |= 1<<bit
                if item[name]: mask |= 1<<bit
        colors=(item.get("partcolors") or {}).get("color") or []
        rows.append([key,mask,known,len(colors),*(item.get(k) for k in columns)])
    return dict(columns=columns,flags=flags,rows=rows)

def write_archive(out,hotel,items):
    path=Path(out)/"archive"/(hotel+".json")
    path.parent.mkdir(exist_ok=True,parents=True)
    path.write_text(json.dumps(compact(items),ensure_ascii=False,separators=(",",":")),encoding="utf8")

if __name__=="__main__":
    for hotel in json.loads(Path("site/index.json").read_text("utf8")):
        write_archive("site",hotel,json.loads(Path("state",hotel,"furnidata.json").read_text("utf8")))
