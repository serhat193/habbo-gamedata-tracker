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
  const both=a!=null&&b!=null;
  for(const [v,style,mark,label] of [[a,"removed","−","Eski"],[b,"added","+","Yeni"]]){
    if(v==null)continue;
    const line=add(parent,"div","",cls+style+(both?" difference":""));
    if(both){
      const sign=add(line,"span",mark,"sign");
      sign.setAttribute("aria-label",label);
    }
    add(line,"span",displayValue(v));
  }
}
function technical(body,key,obj){
  const panel=add(body,"details","","tech");
  const summary=add(panel,"summary");
  add(summary,"span",key);
  summary.title="Teknik ayrıntılar";
  add(panel,"code",value(obj));
}
function showGroup(body,old,next,meta){
  const labels={desc:"Açıklama",hint:"İpucu",completed:"Tamamlanınca",chaininfo:"Açıklama"};
  const keys={};
  for(const field of ["name","chaincaption","desc","chaininfo","hint","completed"]){
    const a=old?.[field], b=next?.[field];
    if(a===undefined&&b===undefined)continue;
    keys[meta.keys[field]]={eski:a,yeni:b};
    const line=add(body,"div","","pair grouped");
    add(line,"span",labels[field]||"Ad","caption");
    compare(add(line,"div"),a,b,!labels[field]);
  }
  technical(body,meta.code,keys);
}
function productKind(key){
  if(/roomdeal/i.test(key))return "Oda paketi";
  if(/_bd$/i.test(key))return "Olası özel teklif";
  return "Ürün";
}
function row(key,old,next,type,meta){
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
    technical(body,key,{eski:old,yeni:next});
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
    technical(body,key,{eski:old,yeni:next});
    return body.querySelector(".tech");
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
    technical(body,[obj.classname,"ID "+obj.id,"Rev "+obj.revision].filter(Boolean).join(" · "),{eski:old,yeni:next});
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
    technical(body,key,{eski:old,yeni:next});
  }
}
function begin(time){
  const block=add($("list"),"section");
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
async function more(){
  const id=++generation;
  $("more").hidden=true;
  const query=fold($("search").value.trim());
  let found=0;
  try{
    while(pages.length&&found<40){
      const [time,path]=pages[0];
      const entries=await get(path);
      if(id!==generation)return;
      pages.shift();
      for(const entry of entries){
        const [,before,after]=entry;
        const index=before===null?0:after===null?2:1;
        if(filter&&types[index]!==filter||query&&!fold(JSON.stringify(entry)).includes(query))continue;
        if(last!==time)begin(time);
        const n=group.counts[index];
        n.hidden=false;
        n.dataset.total=Number(n.dataset.total||0)+1;
        n.textContent=n.dataset.total+" "+types[index].toLocaleLowerCase("tr-TR");
        if(source==="productdata"&&productKind(entry[0])==="Oda paketi"){
          const base=entry[0].replace(/_(10c|d)$/i,"");
          const sig=JSON.stringify([base,index,before?.name,before?.description,after?.name,after?.description]);
          group.bundles??=new Map();
          let bundle=group.bundles.get(sig);
          if(!bundle){
            const panel=row(entry[0],before,after,types[index]);
            bundle={panel,items:[]};
            group.bundles.set(sig,bundle);
            found++;
          }
          bundle.items.push({kod:entry[0],eski:before,yeni:after});
          if(bundle.items.length>1){
            bundle.panel.querySelector("summary span").textContent=base+" · "+bundle.items.length+" varyant";
            bundle.panel.querySelector("code").textContent=value(bundle.items);
          }
        }else{
          row(entry[0],before,after,types[index],entry[3]);found++;
        }
      }
    }
    if(!$("list").children.length)$("list").textContent="Eşleşme bulunamadı.";
    $("more").textContent="Daha eski kayıtları yükle";
    $("more").hidden=!pages.length;
  }catch{
    if(id!==generation)return;
    $("more").textContent="Geçmiş yüklenemedi · Yeniden dene";
    $("more").hidden=false;
  }
}
function draw(){
  if(!data)return;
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
  if(!item?.history.length){
    $("list").textContent=!item?"Kaynak bekleniyor.":base.history.length?
      "Önemli değişiklik yok. Teknik kayıtları görmek için Tüm değişiklikler’i seçin.":"Henüz değişiklik yok.";
    return;
  }
  pages=item.history.flatMap(g=>g.pages.map(p=>[g.time,p]));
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

