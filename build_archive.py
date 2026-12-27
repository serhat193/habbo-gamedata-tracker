"""Compact archive for Pages. Full records stay in the existing furni buckets."""
from pathlib import Path
import json
from hashlib import sha256

columns = ("id classname name category furniline environment revision xdim ydim height "
           "defaultdir specialtype customparams offerid bcofferid rentofferid "
           "statecount maxstate states").split()
flags = ("rare cansiton canlayon canstandon canputstuffon tradeable recyclable "
         "canrelink buyout bc rentbuyout excludeddynamic hastransition animated idleanimated").split()

SWF_STATES_PATH = Path("state/furnistatedata.json")

def load_swf_states(path=SWF_STATES_PATH):
    path = Path(path)
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf8"))

def _state_fields(item, swf_states):
    if not swf_states:
        return None, None, None, None, None, None
    classname = item.get("classname")
    revision = item.get("revision")
    if not classname or revision is None:
        return None, None, None, None, None, None
    base = str(classname).split("*", 1)[0]
    entry = swf_states.get(f"{base}:{revision}")
    if not isinstance(entry, (list, tuple)) or len(entry) != 3:
        return None, None, None, None, None, None
    main_states, trans_states, animated_int = entry
    main_states = main_states or []
    trans_states = trans_states or []
    all_states = sorted(set(main_states) | set(trans_states))
    statecount = len(main_states)
    maxstate = max(all_states) if all_states else None
    states = ",".join(str(s) for s in all_states) if all_states else None
    anim_bits = int(animated_int) if animated_int else 0
    return statecount, maxstate, states, bool(trans_states), bool(anim_bits), bool(anim_bits & 1)

def compact(items, swf_states=None):
    rows=[]
    for key,item in items.items():
        statecount,maxstate,states,hastransition,animated,idleanimated=_state_fields(item,swf_states)
        merged={**item,"statecount":statecount,"maxstate":maxstate,"states":states,
                "hastransition":hastransition,"animated":animated,"idleanimated":idleanimated}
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
