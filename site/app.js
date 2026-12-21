"use strict";
const $ = id => document.getElementById(id);
const names = {furnidata:"Furnidata",external_texts:"External Texts",external_variables:"External Variables",productdata:"Productdata",figurepartlist_json:"Figuredata"};
const date = value => value ? new Date(value).toLocaleString("tr-TR",{timeZone:"Europe/Istanbul"}) : "—";
const value = v => v === undefined ? "(alan yok)" : JSON.stringify(v,null,2);
const fold = s => s.toLowerCase().replaceAll("ı","i").replaceAll("i̇","i");
let hotel="TR", source="furnidata", data, generation=0, pages, last, timer;

function add(parent, tag, content, cls=""){
  const el=document.createElement(tag);
  el.textContent=content;
  el.className=cls;
  parent.append(el);
  return el;
}

async function get(url){
  const response=await fetch(url,{cache:"no-cache"});
  if(!response.ok) throw Error(response.status);
  return response.json();
}

function row(key,old,next,type){
  const article=add($("list"),"article","");
  const obj=next ?? old;
  if(source==="furnidata"){
    const icon=add(article,"span","◇","icon");
    if(obj.classname){
      const img=new Image();
      img.alt="";
      img.loading="lazy";
      img.onerror=()=>icon.textContent="◇";
      img.src="https://images.habbo.com/dcr/hof_furni/"+encodeURIComponent(obj.revision)+"/"+encodeURIComponent(obj.classname.replaceAll("*","_"))+"_icon.png";
      icon.replaceChildren(img);
    }
  }
  const body=add(article,"div","");
  add(body,"strong",obj.name || key);
  if(obj.description) add(body,"div",obj.description);
  if(source==="furnidata") add(body,"small",obj.classname+" · ID "+obj.id+" · Revision "+obj.revision);
  else if(obj.name) add(body,"small",key);
  if(old!==null && next!==null && typeof old==="object" && typeof next==="object" && !Array.isArray(old) && !Array.isArray(next)){
    for(const field of new Set([...Object.keys(old),...Object.keys(next)])){
      const a=Object.hasOwn(old,field)?old[field]:undefined;
      const b=Object.hasOwn(next,field)?next[field]:undefined;
      if(value(a)===value(b)) continue;
      add(body,"div",field);
      add(body,"code","Eski  "+value(a),"Silinen");
      add(body,"code","Yeni  "+value(b),"Eklenen");
    }
  }else if(old===null || next===null){
    let target=body;
    if(typeof obj==="object"){
      target=add(body,"details","");
      add(target,"summary","Kayıt ayrıntıları");
    }
    add(target,"code",(old===null?"Yeni  ":"Eski  ")+value(obj),type);
  }else{
    add(body,"code","Eski  "+value(old),"Silinen");
    add(body,"code","Yeni  "+value(next),"Eklenen");
  }
  add(article,"b",type,type);
}

function empty(title,note){
  const box=add($("list"),"div","","empty");
  add(box,"span","≡","mark");
  add(box,"strong",title);
  add(box,"span",note);
}

async function more(){
  const id=++generation;
  $("more").hidden=true;
  const query=fold($("search").value.trim()), filter=$("filter").value;
  let found=0;
  try{
    while(pages.length && found<40){
      const [time,path]=pages[0];
      const entries=await get(path);
      if(id!==generation) return;
      pages.shift();
      for(const entry of entries){
        const [,before,after]=entry;
        const type=before===null?"Eklenen":after===null?"Silinen":"Değiştirilen";
        if(filter && type!==filter || query && !fold(JSON.stringify(entry)).includes(query)) continue;
        if(last!==time) add($("list"),"time",date(last=time)+" · TSİ");
        row(...entry,type);
        found++;
      }
    }
    if(!$("list").children.length) empty("Eşleşme bulunamadı","Aramayı veya işlem filtresini değiştirin.");
    $("more").textContent="Daha eski kayıtları yükle";
    $("more").hidden=!pages.length;
  }catch{
    if(id!==generation) return;
    $("more").textContent="Geçmiş yüklenemedi · Yeniden dene";
    $("more").hidden=false;
  }
}

function draw(){
  if(!data) return;
  generation++;
  for(const id of ["hotels","tabs","list"]) $(id).replaceChildren();
  $("more").hidden=true;
  for(const key of [...new Set(["TR","COM","Sandbox",...Object.keys(data)])].filter(k=>data[k])){
    const b=add($("hotels"),"button",key);
    b.setAttribute("aria-pressed",key===hotel);
    b.onclick=()=>{hotel=key;draw()};
  }
  for(const [key,name] of Object.entries(names)){
    const b=add($("tabs"),"button",name);
    add(b,"strong",data[hotel][key]?.count.toLocaleString("tr-TR") ?? "—");
    b.setAttribute("aria-pressed",key===source);
    b.onclick=()=>{source=key;draw()};
  }
  const item=data[hotel][source];
  $("latest").textContent=date(item?.history[0]?.time);
  $("info").textContent=item?"Takip başlangıcı "+date(item.since)+" · TSİ   /   Hash "+item.hash:"";
  if(!item) return empty("Kaynak bekleniyor","Henüz başarılı bir indirme yok.");
  if(!item.history.length) return empty("Henüz değişiklik yok",names[source]+" için "+item.count.toLocaleString("tr-TR")+" kayıt referans alındı. İlk değişiklik burada görünecek.");
  pages=item.history.flatMap(group=>group.pages.map(path=>[group.time,path]));
  last=null;
  more();
}

async function load(){
  $("refresh").disabled=true;
  try{
    data=await get("index.json");
    draw();
    const local=["127.0.0.1","localhost"].includes(location.hostname);
    const stamp=local?await get("local.json"):(await get("https://api.github.com/repos/serhat193/habbo-gamedata-tracker/actions/workflows/track.yml/runs?status=success&per_page=1")).workflow_runs[0]?.updated_at;
    $("check").textContent=date(stamp);
  }catch{
    $("check").textContent="Alınamadı";
    if(!data) $("list").textContent="Veriler yüklenemedi. Yenile düğmesini kullanın.";
  }finally{$("refresh").disabled=false}
}
function theme(dark){
  document.documentElement.classList.toggle("dark",dark);
  $("theme").textContent=dark?"☀":"☾";
  localStorage.theme=dark?"dark":"light";
}
theme(localStorage.theme==="dark");
$("theme").onclick=()=>theme(localStorage.theme!=="dark");
$("refresh").onclick=load;
$("filter").onchange=draw;
$("search").oninput=()=>{clearTimeout(timer);timer=setTimeout(draw,250)};
$("more").onclick=more;
setInterval(()=>{if(!document.hidden && !$("search").value && window.scrollY===0) load()},300000);
load();

