"use strict";
const $=id=>document.getElementById(id);
const names={external_texts:"External Texts",furnidata:"Furnidata",external_variables:"External Variables",productdata:"Productdata",figurepartlist_json:"Figuredata"};
const types=["Eklendi","Değiştirildi","Silindi"];
const fold=s=>s.toLowerCase().replaceAll("ı","i").replaceAll("i̇","i");
const value=v=>v===undefined?"(alan yok)":typeof v==="string"?v||"(boş)":JSON.stringify(v,null,2);
const date=v=>v?new Date(v).toLocaleString("tr-TR",{timeZone:"Europe/Istanbul",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}):"—";
let hotel="TR",source="external_texts",filter="",data,pages,last,group,generation=0,timer;
const params=new URLSearchParams(location.search);
let raw=params.get("view")==="all",feed={};
if(Object.hasOwn(names,params.get("source")))source=params.get("source");
if(["TR","COM","Sandbox"].includes(params.get("hotel")))hotel=params.get("hotel");
function add(parent,tag,content="",cls=""){
  const el=document.createElement(tag);
  el.textContent=content;
  el.className=cls;
  parent.append(el);
  return el;
}
async function get(url){
  const r=await fetch(url,{cache:"no-cache"});
  if(!r.ok) throw Error(r.status);
  return r.json();
}
function move(bar){
  const b=bar.querySelector('[aria-pressed=true]');
  if(!b)return;
  bar.style.setProperty("--offset",b.offsetLeft+"px");
  bar.style.setProperty("--size",b.offsetWidth+"px");
}
function controls(id,options,current,select){
  const bar=$(id);
  if(bar.childElementCount!==options.length){
    bar.replaceChildren();
    for(const [key,label] of options){
      const b=add(bar,"button",label);
      b.dataset.key=key;
      b.onclick=()=>{
        if(b.matches('[aria-pressed=true]'))return;
        select(key);
        if(id!=="filters")history.replaceState(null,"","?"+new URLSearchParams({hotel,source,...(raw?{view:"all"}:{})}));
        draw();
        if(id==="tabs")b.scrollIntoView({inline:"nearest",block:"nearest"});
      };
    }
  }
  for(const b of bar.children)b.setAttribute("aria-pressed",b.dataset.key===current);
  move(bar);
}
window.addEventListener("resize",()=>["hotels","tabs","filters","views"].forEach(id=>move($(id))));
function variable(body,key,v,old,state){
  if(typeof v!=="string")return false;
  if(/^landing\.view\.dynamic\.slot\.\d+\.conf$/.test(key)){
    const entries=v.split(";").filter(Boolean).map(s=>s.match(/^(\d{4})-(\d\d)-(\d\d) (\d\d:\d\d),(.+)$/));
    if(!entries.length||entries.some(e=>!e))return false;
    add(body,"strong","Ana sayfa · Slot "+key.split(".")[4]);
    const prior=state===1&&typeof old==="string"?old.split(";").filter(Boolean):[];
    const current=entries.map(e=>e[0]);
    for(const [raw,y,m,d,t,code] of entries){
      const line=add(body,"div","","slot "+(state===2?"removed":prior.includes(raw)?"":"added"));
      add(line,"span",d+"."+m+"."+y+"  "+t);
      add(line,"b",code);
    }
    for(const raw of prior.filter(s=>!current.includes(s))){
      const match=raw.match(/^(\d{4})-(\d\d)-(\d\d) (\d\d:\d\d),(.+)$/);
      const line=add(body,"div","","slot removed");
      if(!match){line.textContent=raw;continue}
      const [,y,m,d,t,code]=match;
      add(line,"span",d+"."+m+"."+y+"  "+t);
      add(line,"b",code);
    }
    return true;
  }
  const path=v.match(/\$\{image\.library\.url\}([\w/-]+\.(?:png|gif|jpe?g|webp))(?=;|$)/i);
  if(path){
    const a=add(body,"a",path[1].split("/").pop()+" ↗");
    a.href="https://images.habbo.com/c_images/"+path[1];
    a.target="_blank";a.rel="noopener noreferrer";
    a.className=state===2?"removed":"added";
    if(state===1){
      add(body,"div",v,"added");
      add(body,"div",value(old),"removed");
    }
    return true;
  }
  return false;
}
function displayValue(input){
  const text=value(input);
  if(typeof input==="string"&&!input.trim())return "—";
  return /^[.·…!?-]{1,3}$/.test(text.trim())?"“"+text+"”":text;
}
function compare(parent,a,b,main=false){
  const cls=main?"main ":"";
  if(value(a)===value(b)){
    add(parent,"div",displayValue(b),cls+"unchanged");
    return;
  }
  for(const [v,style,label] of [[a,"removed","Eski"],[b,"added","Yeni"]]){
    if(v==null)continue;
    const line=add(parent,"div",displayValue(v),cls+style);line.title=label;line.setAttribute("aria-label",label+" "+line.textContent);
  }
}
function renderJson(code,rows){
  code.replaceChildren();
  function write(v,other,depth,key,comma,tone="",label="",root=false){
    const array=Array.isArray(v);
    const nested=v!==null&&typeof v==="object";
    const keys=nested?Object.keys(v):[];
    const span=add(code,"span","  ".repeat(depth),"json-line "+tone);
    span.style.setProperty("--indent",depth*2+"ch");
    if(label)span.dataset.label=label;
    if(key!==null){
      add(span,"span",JSON.stringify(key),"json-key");
      span.append(": ");
    }
    if(nested){
      span.append(array?"[":"{");
      if(keys.length){
        code.append("\n");
        for(const [i,k] of keys.entries()){
          const peer=other!=null&&typeof other==="object"&&Object.hasOwn(other,k)?other[k]:undefined;
          write(v[k],peer,depth+1,array?null:k,i<keys.length-1?",":"",tone);
        }
        const end=add(code,"span","  ".repeat(depth)+(array?"]":"}")+comma,"json-line");
        end.style.setProperty("--indent",depth*2+"ch");
        code.append("\n");
        return;
      }
      span.append(array?"]":"}");
    }else{
      const cls=v===null?"json-null":root?"json-key":v===other||!tone?"json-same":"json-"+tone;
      add(span,"span",JSON.stringify(v),cls);
    }
    span.append(comma);
    code.append("\n");
  }
  function bracket(text){
    add(code,"span",text,"json-line").style.setProperty("--indent",text.startsWith(" ")?"2ch":"0ch");
    code.append("\n");
  }
  bracket("[");
  rows.forEach((row,i)=>{
    bracket("  [");
    row.forEach((v,j)=>write(v??null,row[3-j],2,null,j<row.length-1?",":"",
      j===1?"before":j===2?"after":"",j===1?"Eski":j===2?"Yeni":"",j===0));
    bracket(i<rows.length-1?"  ],":"  ]");
  });
  bracket("]");
}
function technical(body,obj){
  const panel=add(body,"details","","tech");
  add(panel,"summary","JSON");
  const code=add(panel,"code");
  code.tabIndex=0;
  panel.rows=obj;
  panel.addEventListener("toggle",()=>{
    if(panel.open&&!code.childNodes.length)renderJson(code,panel.rows);
  });
  return panel;
}
function showGroup(body,old,next,meta){
  const labels={desc:"Açıklama",hint:"İpucu",completed:"Tamamlanınca",chaininfo:"Açıklama"};
  for(const field of ["name","chaincaption","desc","chaininfo","hint","completed"]){
    const a=old?.[field], b=next?.[field];
    if(a===undefined&&b===undefined)continue;
    const line=add(body,"div","","pair grouped");
    add(line,"span",labels[field]||"Ad","caption");
    compare(add(line,"div"),a,b,!labels[field]);
  }
}
function productKind(key){
  if(/roomdeal/i.test(key))return "Oda paketi";
  if(/_bd$/i.test(key))return "Olası özel teklif";
  return "Ürün";
}
function row(entry,type){
  const [key,old,next,meta]=entry;
  const article=add(group,"article");
  const obj=next??old;
  const state=types.indexOf(type);
  article.dataset.state=state;
  const kind=meta?.label||(source==="external_texts"?
    key.startsWith("badge_")?"Rozet":key.startsWith("quests.")?
    key.includes(".chain")?"Görev zinciri":"Görev":"Oyun metni":
    ({furnidata:"Mobi",external_variables:"Oyun ayarı",productdata:productKind(key),figurepartlist_json:"Figür"})[source]);
  artwork.mount(article,key,obj,source,kind+" · "+(meta?.code||obj.classname||key));
  const head=add(article,"div","","rowhead");
  add(head,"span",kind,"kind");
  add(head,"span",type,"tag");
  const body=add(article,"div","","body");
  if(meta)showGroup(body,old,next,meta);
  else if(source==="external_texts"||source==="external_variables"){
    if(source!=="external_variables"||!variable(body,key,obj,old,state)){
      if(source==="external_texts"){
        const line=add(body,"div","","pair grouped");
        add(line,"span","Metin","caption");
        compare(add(line,"div"),old,next,true);
      }else compare(body,old,next,true);
    }
  }else if(source==="productdata"){
    const title=item=>item?(item.name?.trim()||key):undefined;
    compare(body,title(old),title(next),true);
    const desc=item=>{
      const text=item?.description?.trim();
      return text===key+" desc"?undefined:text||undefined;
    };
    const a=desc(old),b=desc(next);
    if(a||b){
      const line=add(body,"div","","pair grouped");
      add(line,"span","Açıklama","caption");
      compare(add(line,"div"),a,b);
    }
  }else if(source==="furnidata"){
    const labels={name:"Ad",description:"Açıklama",revision:"Revizyon",buyout:"Satın alınabilirlik",offerid:"Teklif ID",bc:"BC",bcofferid:"BC Teklif ID"};
    const description=item=>{
      const text=item?.description?.trim();
      return text && text!==(item.classname||key).split("*")[0]+" desc"?text:undefined;
    };
    const fields=new Set(["name","description"]);
    if(state===1)for(const k of [...Object.keys(old),...Object.keys(next)])fields.add(k);
    for(const k of fields){
      let a=old?.[k],b=next?.[k];
      if(k==="name"){
        if(old)a=a||old.classname||key;
        if(next)b=b||next.classname||key;
      }else if(k==="description"){
        a=description(old);b=description(next);
        if(!a&&!b)continue;
      }else if(value(a)===value(b))continue;
      const line=add(body,"div","","pair grouped");
      add(line,"span",Object.hasOwn(labels,k)?labels[k]:k,"caption");
      compare(add(line,"div"),a,b,k==="name");
    }
    if(state===1&&old.offerid!==next.offerid){
      add(body,"div",next.offerid===-1?"Teklif bağlantısı kaldırıldı":old.offerid===-1?"Yeni teklif tanımlandı":"Teklif numarası değişti","offer");
    }
  }else{
    add(body,"strong",obj.name||obj.classname||key,state===0?"added":state===2?"removed":"");
    if(obj.description)add(body,"div",obj.description,"desc");
    if(state===1){
      for(const k of new Set([...Object.keys(old),...Object.keys(next)])){
        const a=value(Object.hasOwn(old,k)?old[k]:undefined),b=value(Object.hasOwn(next,k)?next[k]:undefined);
        if(a===b)continue;
        const line=add(body,"div","","pair");
        add(line,"span",k,"caption");
        const diff=add(line,"div");
        add(diff,"span",a,"removed");add(diff,"span"," → ");add(diff,"span",b,"added");
      }
    }
  }
  return technical(body,[entry]);
}
function begin(time){
  const block=add($("list"),"section");
  block.dataset.day=dayKey(time);
  const h=add(block,"div","","stamp");
  add(h,"time",date(time)+" · TSİ").dateTime=time;
  group=add(block,"div","",source);
  group.counts=types.map((t,i)=>{
    const n=add(h,"span","","count");
    n.dataset.state=i;n.title=t;n.hidden=true;
    return n;
  });
  last=time;
}
function families(entries){
  const root=new Map(), result=new Map();
  for(const entry of entries){
    if(entry[3]||/^(quests\.|badge_)/.test(entry[0]))continue;
    let node=root;
    for(const part of entry[0].split(".")){
      if(!node.has(part))node.set(part,new Map());
      node=node.get(part);
    }
    node.entry=entry;
  }
  function visit(node,path){
    const rows=[];
    for(const [part,child] of node)rows.push(...visit(child,[...path,part]));
    if(node.entry)rows.push(node.entry);
    if(path.length<2||rows.length<2||(node.entry&&rows.length===2&&path.length>2))return rows;
    const family={prefix:path.join("."),rows};
    rows.sort((a,b)=>a[0].localeCompare(b[0],"en",{numeric:true}));
    for(const entry of rows)result.set(entry,family);
    return [];
  }
  visit(root,[]);
  return result;
}
function familyCard({prefix,rows}){
  const article=add(group,"article","","family");
  artwork.mount(article,prefix,{},source,"Oyun metinleri");
  const head=add(article,"div","","rowhead");
  add(head,"span",prefix,"kind");
  const stats=add(head,"div","","family-stats");
  const body=add(article,"div","","body");
  const counts=[0,0,0];
  for(const [key,a,b] of rows){
    counts[a===null?0:b===null?2:1]++;
    const line=add(body,"div","","pair grouped");
    const label=key.slice(prefix.length+1)||"Ana metin";
    if(label.length>11){
      const param=add(line,"button",label,"caption param");
      param.type="button";
      param.title=key;
      param.setAttribute("aria-expanded","false");
      param.onclick=()=>param.setAttribute("aria-expanded",String(param.getAttribute("aria-expanded")!=="true"));
    }else add(line,"span",label,"caption").title=key;
    compare(add(line,"div"),a,b);
  }
  counts.forEach((n,i)=>{
    if(n)add(stats,"span",n+" "+types[i].toLocaleLowerCase("tr-TR"),"count").dataset.state=i;
  });
  technical(body,rows);
}
const dayFmt=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Istanbul"});
const dayKey=t=>dayFmt.format(new Date(t));
const dayName=(d,opts)=>new Date(d+"T12:00:00Z").toLocaleDateString("tr-TR",opts);
const wide=matchMedia("(min-width:1210px) and (hover:hover) and (pointer:fine)");
const tip=add($("rail"),"div","","date-tip");
tip.hidden=true;
function previewDay(b){
  if(!wide.matches)return;
  const rect=b.getBoundingClientRect();
  tip.replaceChildren();
  add(tip,"strong",b.getAttribute("aria-label"));
  add(tip,"span",b.dataset.stats);
  tip.style.top=Math.max(42,Math.min(innerHeight-42,rect.top+rect.height/2))+"px";
  tip.hidden=false;
}
function hidePreview(){tip.hidden=true}
$("dates").addEventListener("pointerleave",hidePreview);
$("dates").addEventListener("scroll",hidePreview);
let selected="",active="",context="",days=[],controller,links=new Map();
const cache=new Map();
async function historyPage(path,signal){
  if(cache.has(path))return cache.get(path);
  const res=await fetch(path,{signal,cache:"no-cache"});
  if(!res.ok)throw Error(res.status);
  const rows=await res.json();
  if(!signal.aborted){
    cache.set(path,rows);
    if(cache.size>24)cache.delete(cache.keys().next().value);
  }
  return rows;
}
function highlight(d){
  if(!links.has(d))return;
  links.get(active)?.removeAttribute("aria-current");
  active=d;
  const b=links.get(d);
  b.setAttribute("aria-current","date");
  b.closest("details").open=true;
  $("currentDay").textContent=dayName(d,{day:"numeric",month:"short",year:"numeric"});
  $("newer").disabled=d===days[0];
  $("older").disabled=d===days.at(-1);
  const box=$("dates");
  if(box.clientHeight&&(wide.matches||$("sheet").open)){
    const y=b.getBoundingClientRect().top-box.getBoundingClientRect().top;
    if(y<0||y+b.offsetHeight>box.clientHeight)box.scrollTop+=y-box.clientHeight/2;
  }
}
function layoutDates(){
  hidePreview();
  if($("sheet").open)$("sheet").close();
  $(wide.matches?"rail":"sheet").append($("dates"));
  for(const block of $("dates").children)block.open=wide.matches||days.length<32||block.contains(links.get(active)||null);
  $("rail").hidden=!days.length||!wide.matches;
  $("daybar").hidden=!days.length||(wide.matches&&!selected);
  $("backAll").hidden=!selected;
  $("pick").disabled=wide.matches;
  if(active)highlight(active);
}
wide.onchange=layoutDates;
$("dismiss").onclick=()=>$("sheet").close();
$("pick").onclick=()=>{$("sheet").showModal();highlight(active)};
$("sheet").onclick=e=>{if(e.target===$("sheet")&&e.clientY<$("sheet").getBoundingClientRect().top)$("sheet").close()};
function jump(d){
  hidePreview();
  if($("sheet").open)$("sheet").close();
  selected=d;
  draw();
  $("historyLayout").scrollIntoView({behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth",block:"start"});
}
$("backAll").onclick=()=>jump("");
$("newer").onclick=()=>jump(days[days.indexOf(active)-1]);
$("older").onclick=()=>jump(days[days.indexOf(active)+1]);
function timeline(history){
  const key=[hotel,source,raw].join("/");
  if(context!==key)selected="";
  context=key;
  const byDay=new Map();
  for(const g of history){
    if(!g.pages.length||g.size===0)continue;
    const d=dayKey(g.time);
    if(!byDay.has(d))byDay.set(d,[]);
    byDay.get(d).push(g);
  }
  days=[...byDay.keys()].sort().reverse();
  if(!byDay.has(selected))selected="";
  links.clear();
  $("dates").replaceChildren();
  let month,block;
  for(const d of days){
    if(month!==d.slice(0,7)){
      month=d.slice(0,7);
      block=add($("dates"),"details");
      block.open=days.length<32||month===(selected||days[0]).slice(0,7);
      add(block,"summary",dayName(d,{month:"long",year:"numeric"}));
    }
    const b=add(block,"button",dayName(d,{day:"numeric",month:"short"}));
    const batches=byDay.get(d);
    b.dataset.stats=batches.reduce((n,g)=>n+g.size,0)+" kayıt · "+batches.length+" güncelleme";
    b.setAttribute("aria-label",dayName(d,{day:"numeric",month:"long",year:"numeric",weekday:"short"}));
    b.onpointerenter=()=>previewDay(b);
    b.onfocus=()=>previewDay(b);
    b.onblur=hidePreview;
    b.onkeydown=e=>{if(e.key==="Escape")hidePreview()};
    add(b,"small",dayName(d,{weekday:"short"}));
    b.onclick=()=>jump(d);
    links.set(d,b);
  }
  active="";
  layoutDates();
  highlight(selected||days[0]);
  return selected?byDay.get(selected):history;
}
let tick=false;
window.addEventListener("scroll",()=>{
  if(selected||tick)return;
  tick=true;
  requestAnimationFrame(()=>{
    tick=false;
    if(selected)return;
    const blocks=$("list").children;
    let lo=0,hi=blocks.length;
    while(lo<hi){
      const mid=(lo+hi)>>1;
      if(blocks[mid].getBoundingClientRect().top<100)lo=mid+1;
      else hi=mid;
    }
    const d=blocks[Math.max(0,lo-1)]?.dataset.day;
    if(d&&d!==active)highlight(d);
  });
},{passive:true});

async function more(){
  const id=++generation;
  const signal=controller.signal;
  $("more").hidden=true;
  const query=fold($("search").value.trim());
  let found=0;
  try{
    let fetched=0;
    while(pages.length&&found<40&&fetched<8){
      const [time,path]=pages[0];
      const paths=[path];
      while(source==="external_texts"&&pages[paths.length]?.[0]===time)paths.push(pages[paths.length][1]);
      const batches=[];
      for(let i=0;i<paths.length;i+=4){
        if(signal.aborted)return;
        batches.push(...await Promise.all(paths.slice(i,i+4).map(p=>historyPage(p,signal))));
      }
      fetched+=paths.length;
      const entries=batches.flat().filter(entry=>{
        const index=entry[1]===null?0:entry[2]===null?2:1;
        return (!filter||types[index]===filter)&&(!query||fold(JSON.stringify(entry)).includes(query));
      });
      if(id!==generation)return;
      pages.splice(0,paths.length);
      const groups=source==="external_texts"?families(entries):new Map();
      for(const entry of entries){
        const [,before,after]=entry;
        const index=before===null?0:after===null?2:1;
        if(last!==time)begin(time);
        const n=group.counts[index];
        n.hidden=false;
        n.dataset.total=Number(n.dataset.total||0)+1;
        n.textContent=n.dataset.total+" "+types[index].toLocaleLowerCase("tr-TR");
        const family=groups.get(entry);
        if(family){
          if(!family.shown){familyCard(family);family.shown=true;found++;}
        }else if(source==="productdata"&&productKind(entry[0])==="Oda paketi"){
          const base=entry[0].replace(/_(10c|d)$/i,"");
          const sig=JSON.stringify([base,index,before?.name,before?.description,after?.name,after?.description]);
          group.bundles??=new Map();
          let bundle=group.bundles.get(sig);
          if(!bundle){
            const panel=row(entry,types[index]);
            bundle={panel,items:[]};
            group.bundles.set(sig,bundle);
            found++;
          }
          bundle.items.push(entry);
          if(bundle.items.length>1){
            bundle.panel.rows=bundle.items;
            bundle.panel.querySelector("code").replaceChildren();
          }
        }else{
          row(entry,types[index]);found++;
        }
      }
    }
    if(!$("list").children.length)$("list").textContent=pages.length?"Yüklenen kayıtlarda eşleşme yok.":"Eşleşme bulunamadı.";
    $("more").textContent=selected?"Bu günün devamını yükle":"Daha eski kayıtları yükle";
    $("more").hidden=!pages.length;
  }catch{
    if(id!==generation)return;
    $("more").textContent="Geçmiş yüklenemedi · Yeniden dene";
    $("more").hidden=false;
  }
}
function draw(){
  if(!data)return;
  controller?.abort();
  controller=new AbortController();
  generation++;
  controls("hotels",[...new Set(["TR","COM","Sandbox",...Object.keys(data)])].filter(k=>data[k]).map(k=>[k,k]),hotel,k=>hotel=k);
  controls("tabs",Object.entries(names),source,k=>source=k);
  controls("views",[["important","Önemli değişiklikler"],["all","Tüm değişiklikler"]],raw?"all":"important",k=>raw=k==="all");
  controls("filters",[["","Tümü"],...types.map(t=>[t,t])],filter,k=>filter=k);
  artwork.reset();
  $("list").replaceChildren();
  $("more").hidden=true;
  const base=data[hotel][source];
  const item=base && !raw?{...base,...feed[hotel]?.[source]}:base;
  $("info").textContent=item?[item.count.toLocaleString("tr-TR")+" kayıt","Son değişiklik "+date(item.history[0]?.time),"Takip başlangıcı "+date(item.since),"Hash "+item.hash].join("   ·   "):"";
  const visibleHistory=timeline(item?.history||[]);
  if(!item?.history.length){
    $("list").textContent=!item?"Kaynak bekleniyor.":base.history.length?
      "Önemli değişiklik yok. Teknik kayıtları görmek için Tüm değişiklikler’i seçin.":"Henüz değişiklik yok.";
    return;
  }
  pages=visibleHistory.flatMap(g=>g.pages.map(p=>[g.time,p]));
  last=null;
  more();
}
let checkedAt=0;
async function load(){
  if($("refresh").disabled)return;
  $("refresh").disabled=true;
  try{
    const local=["127.0.0.1","localhost"].includes(location.hostname);
    const version=local?"":"?v="+Math.floor(Date.now()/60000);
    const [current,summary]=await Promise.all([get("index.json"+version),get("important.json"+version)]);
    if(!data||JSON.stringify(data)!==JSON.stringify(current)||JSON.stringify(feed)!==JSON.stringify(summary)){
      data=current;
      feed=summary;
      cache.clear();
      draw();
    }
    const stamp=local?await get("local.json"):(await get("status.json"+version)).checked;
    $("check").textContent=stamp?date(stamp)+" TSİ":"Tarama eksik";
    if(stamp) localStorage.setItem("lastScan",stamp);
  }catch{
    const saved=localStorage.getItem("lastScan");
    $("check").textContent=saved?date(saved)+" TSİ (son bilinen)":"Alınamadı";
    if(!data)$("list").textContent="Veriler yüklenemedi.";
  }finally{checkedAt=Date.now();$("refresh").disabled=false}
}
function theme(dark){
  document.documentElement.classList.toggle("dark",dark);
  $("theme").innerHTML=dark?'<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>':'<svg viewBox="0 0 24 24"><path d="M21 14A9 9 0 0 1 10 3a9 9 0 0 0 11 11Z"/></svg>';
  localStorage.theme=dark?"dark":"light";
}
theme(localStorage.theme==="dark");
$("theme").onclick=()=>theme(localStorage.theme!=="dark");
$("refresh").onclick=load;
$("search").oninput=()=>{clearTimeout(timer);timer=setTimeout(draw,200)};
$("more").onclick=more;
function refreshIfStale(){
  if(!document.hidden && Date.now()-checkedAt>=120000)load();
}
document.addEventListener("visibilitychange",refreshIfStale);
setInterval(refreshIfStale,30000);
load();

