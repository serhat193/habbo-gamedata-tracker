"""Compact archive for Pages. Full records stay in the existing furni buckets."""
from pathlib import Path
import json
from hashlib import sha256

columns = ("id classname name category furniline environment revision xdim ydim height "
           "defaultdir specialtype customparams offerid bcofferid rentofferid "
           "statecount maxstate states dircount dirs layercount maxframes tags swfkb logic vis").split()
flags = ("rare cansiton canlayon canstandon canputstuffon tradeable recyclable "
         "canrelink buyout bc rentbuyout excludeddynamic hastransition animated idleanimated "
         "hasshadow hasglow hasalpha hascolor").split()

SWF_STATES_PATH = Path("state/furnistatedata.json")

VIS_SHADOW = 1
VIS_GLOW = 2
VIS_ALPHA = 4
VIS_COLOR = 8

def load_swf_states(path=SWF_STATES_PATH):
    path = Path(path)
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf8"))

def _state_fields(item, swf_states):
    empty = {
        "statecount": None, "maxstate": None, "states": None,
        "hastransition": None, "animated": None, "idleanimated": None,
        "dircount": None, "dirs": None, "layercount": None,
        "maxframes": None, "tags": None, "swfkb": None,
        "logic": None, "vis": None,
        "hasshadow": None, "hasglow": None, "hasalpha": None, "hascolor": None,
    }
    if not swf_states:
        return empty
    classname = item.get("classname")
    revision = item.get("revision")
    if not classname or revision is None:
        return empty
    base = str(classname).split("*", 1)[0]
    entry = swf_states.get(f"{base}:{revision}")
    if not isinstance(entry, (list, tuple)) or len(entry) < 3:
        return empty
    main_states, trans_states, animated_int = entry[:3]
    main_states = main_states or []
    trans_states = trans_states or []
    all_states = sorted(set(main_states) | set(trans_states))
    anim_bits = int(animated_int) if animated_int else 0
    out = {
        **empty,
        "statecount": len(main_states),
        "maxstate": max(all_states) if all_states else None,
        "states": ",".join(str(s) for s in all_states) if all_states else None,
        "hastransition": bool(trans_states),
        "animated": bool(anim_bits),
        "idleanimated": bool(anim_bits & 1),
    }
    if len(entry) >= 9:
        directions, visual_bits, layer_count, max_frames, tags, swf_kb = entry[3:9]
        dirs_list = directions or []
        tags_list = tags or []
        vb = int(visual_bits) if visual_bits else 0
        out.update({
            "dircount": len(dirs_list) if dirs_list else None,
            "dirs": ",".join(str(d) for d in dirs_list) if dirs_list else None,
            "layercount": int(layer_count) if layer_count is not None else None,
            "maxframes": int(max_frames) if max_frames is not None else None,
            "tags": ",".join(str(t) for t in tags_list) if tags_list else None,
            "swfkb": int(swf_kb) if swf_kb is not None else None,
            "hasshadow": bool(vb & VIS_SHADOW),
            "hasglow": bool(vb & VIS_GLOW),
            "hasalpha": bool(vb & VIS_ALPHA),
            "hascolor": bool(vb & VIS_COLOR),
        })
    if len(entry) >= 11:
        logic_val, vis_val = entry[9], entry[10]
        out["logic"] = str(logic_val).strip() if logic_val else None
        out["vis"] = str(vis_val).strip() if vis_val else None
    return out

def compact(items, swf_states=None):
    rows=[]
    for key,item in items.items():
        merged={**item, **_state_fields(item,swf_states)}
        mask=known=0
        for bit,name in enumerate(flags):
            if isinstance(merged.get(name),bool):
                known |= 1<<bit
                if merged[name]: mask |= 1<<bit
        colors=(item.get("partcolors") or {}).get("color") or []
        rows.append([key,mask,known,len(colors),*(merged.get(k) for k in columns)])
    return dict(columns=columns,flags=flags,rows=rows)

def write_archive(out,hotel,items,swf_states=None):
    path=Path(out)/"archive"/(hotel+".json")
    path.parent.mkdir(exist_ok=True,parents=True)
    path.write_text(json.dumps(compact(items,swf_states),ensure_ascii=False,separators=(",",":")),encoding="utf8")

if __name__=="__main__":
    swf_states=load_swf_states()
    index_path = Path("site/index.json")
    index = json.loads(index_path.read_text("utf8"))
    for hotel in index:
        write_archive("site",hotel,json.loads(Path("state",hotel,"furnidata.json").read_text("utf8")),swf_states)
        # Only the published index carries this per-hotel cache key.
        content = Path("site/archive", hotel + ".json").read_bytes()
        index[hotel]["furnidata"]["archiveHash"] = sha256(content).hexdigest()[:16]
    index_path.write_text(json.dumps(index, ensure_ascii=False, separators=(",", ":")), encoding="utf8")
