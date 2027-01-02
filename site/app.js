"use strict";
const $=id=>document.getElementById(id);
const names={external_texts:"External Texts",furnidata:"Furnidata",external_variables:"External Variables",productdata:"Productdata",figurepartlist_json:"Figuredata"};
const types=["Eklendi","Değiştirildi","Silindi"];
const fold=s=>s.toLowerCase().replaceAll("ı","i").replaceAll("i̇","i");
const value=v=>v===undefined?"(alan yok)":typeof v==="string"?v||"(boş)":JSON.stringify(v,null,2);
const date=v=>v?new Date(v).toLocaleString("tr-TR",{timeZone:"Europe/Istanbul",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}):"—";
let hotel="TR",source="external_texts",filter="",data,group,timer;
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
  if(!bar.dataset.wired||bar.childElementCount!==options.length){
    bar.replaceChildren();
    bar.dataset.wired="1";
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
const dictionary={
  "prefixes": {
    "badge_name_": "Rozet",
    "badge_desc_": "Rozet",
    "quests.": "Görev",
    "landing.view.": "Ana sayfa",
    "featured.offer.": "Öne çıkan teklif",
    "targeted.offer.": "Özel teklif",
    "wiredfurni.params.": "Düzenek › Parametreler",
    "wiredfurni.": "Düzenek",
    "wired.ui.safety.ignore.": "Düzenekli Arayüzü › Uyarıları kapatma",
    "wired.ui.editor.": "Düzenekli Arayüzü › Düzenleyici",
    "wired.ui.error.": "Düzenekli Arayüzü › Hatalar",
    "wired.ui.": "Düzenekli Arayüzü",
    "pet.breed.": "Evcil hayvan › Tür",
    "pet.": "Evcil hayvan",
    "catalog.": "Mağaza",
    "navigator.roomsettings.": "Gezgin › Oda ayarları",
    "navigator.": "Gezgin",
    "inventory.": "Envanter",
    "collectibles.set.": "Koleksiyonluklar › Set",
    "dailytask.": "Günlük görev",
    "help.": "Yardım",
    "memenu.settings.other.": "Ayarlar › Diğer Ayarlar",
    "memenu.settings.accounts.": "Ayarlar › Bağlı hesaplar",
    "memenu.settings.chat.": "Ayarlar › Sohbet Ayarları",
    "memenu.settings.audio.": "Ayarlar › Ses ve grafik",
    "memenu.settings.graphics.": "Ayarlar › Ses ve grafik",
    "memenu.settings.": "Ayarlar"
  },
  "terms": {
    "default": "Varsayılan"
  },
  "fields": {
    "name": "Ad",
    "desc": "Açıklama",
    "hint": "İpucu",
    "completed": "Tamamlanınca",
    "chaincaption": "Ad",
    "chaininfo": "Açıklama",
    "title": "Başlık",
    "header": "Başlık",
    "body": "Metin",
    "button": "Buton",
    "message": "Mesaj",
    "note": "Not",
    "cancel": "İptal",
    "confirm": "Onay",
    "countdown": "Sayaç"
  },
  "questTypes": {
    "chaincaption": "Görev zinciri",
    "chaininfo": "Görev zinciri"
  },
  "months": {
    "jan": "Ocak",
    "feb": "Şubat",
    "mar": "Mart",
    "apr": "Nisan",
    "may": "Mayıs",
    "jun": "Haziran",
    "jul": "Temmuz",
    "aug": "Ağustos",
    "sep": "Eylül",
    "oct": "Ekim",
    "nov": "Kasım",
    "dec": "Aralık"
  }
};
const prefixes=Object.keys(dictionary.prefixes).sort((a,b)=>b.length-a.length);
function readable(part){
  if(Object.hasOwn(dictionary.terms||{},part))return dictionary.terms[part];
  const date=/^([a-z]{3})(\d{2}|20\d{2})$/i.exec(part);
  const month=date&&dictionary.months[date[1].toLowerCase()];
  if(month)return month+" "+(date[2].length===2?"20":"")+date[2];
  return part.charAt(0).toUpperCase()+part.slice(1);
}
function fieldTitle(field){
  return field.split(".").map(x=>Object.hasOwn(dictionary.fields,x)?dictionary.fields[x]:x.split("_").map(readable).join(" ")).join(" › ");
}
function textTitle(key,kind="",group=false){
  const prefix=prefixes.find(p=>key.startsWith(p)||key+"."===p);
  const category=dictionary.prefixes[prefix];
  const rest=key.slice(prefix?.length||0);
  if(category==="Rozet")return category+" › "+rest.trim();
  if(prefix==="quests."){
    const campaign=rest.split(".")[0].split("_").filter(x=>x!=="quests"&&!/^\d{9,}$/.test(x));
    const type=dictionary.questTypes[key.split(".").at(-1)]||kind||category;
    return [type,...campaign.map(readable)].join(" › ");
  }
  if(!group&&prefix?.startsWith("memenu.settings."))return category;
  const parts=rest.split(".").filter(Boolean);
  if(!group&&Object.hasOwn(dictionary.fields,parts.at(-1)))parts.pop();
  return [category,...parts.map(x=>x.split("_").map(readable).join(" "))].filter(Boolean).join(" › ")||fieldTitle(key);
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
const furniModal=$("furniModal");
$("furniClose").onclick=()=>furniModal.close();
furniModal.onclose=()=>$("furniView").replaceChildren();
furniModal.onclick=e=>{if(e.target===furniModal)furniModal.close()};
function showFurniture(entry){
  const [key,old,next]=entry;
  const currentHotel=hotel;
  const bucket=String(key).slice(-2).replace(/^.*:/,"").padStart(2,"0");
  const latest=get("furni/"+encodeURIComponent(currentHotel)+"/"+encodeURIComponent(bucket)+".json?v="+data[currentHotel].furnidata.hash)
    .then(items=>items[key]).catch(()=>null);
  $("furniName").textContent="Mobi ayrıntıları";
  $("furniInfo").textContent="Yükleniyor…";
  const frame=document.createElement("iframe");
  frame.title="Mobi görseli ve özellikleri";
  frame.style.visibility="hidden";
  frame.onload=async()=>{
    const current=await latest;
    if(!frame.isConnected)return;
    if(!frame.contentWindow?.showItem){
      $("furniInfo").textContent="Görüntüleyici yüklenemedi. Kapatıp yeniden dene.";
      return;
    }
    const item=current??next??old;
    if(!item){
      $("furniInfo").textContent="Mobi bilgileri alınamadı. Kapatıp yeniden dene.";
      return;
    }
    $("furniName").textContent=item.name||item.classname;
    $("furniInfo").textContent=[currentHotel,item.classname,"ID "+item.id,"Rev "+item.revision].join(" · ");
    frame.contentWindow.showItem(item,currentHotel,!!current);
    requestAnimationFrame(()=>requestAnimationFrame(()=>{frame.style.visibility="visible"}));
  };
  frame.src="imager.html?embed=1";
  $("furniView").replaceChildren(frame);
  furniModal.showModal();
}
function bindFurniture(article,title,entry){
  title.setAttribute("aria-haspopup","dialog");
  title.title="Mobi ayrıntılarını aç";
  article.onclick=e=>{
    if(e.target.closest("details, .art button")||window.getSelection()?.toString())return;
    e.preventDefault();
    showFurniture(entry);
  };
}
const figureCategories={hd:"Yüz",hr:"Saç",ha:"Şapka",he:"Aksesuar",ea:"Gözlük",fa:"Maske",ch:"Üst",cp:"Baskı",cc:"Ceket",ca:"Kolye",lg:"Alt",sh:"Ayakkabı",wa:"Kemer",pt:"Evcil",mc:"Çeşitli"};
const figureNames=new Map(),figureRequests=new Map();
function loadFigureNames(h){
  if(figureNames.has(h))return;
  if(!figureRequests.has(h)){
    figureRequests.set(h,get("avatar/"+encodeURIComponent(h)+".json").then(data=>{
      const names=new Map();
      for(const [cat,group] of Object.entries(data.settypes||{})){
        for(const set of group.sets||[]){
          const name=set.n?.trim();
          if(name&&!/^(?:\S+ name|\$.*\$)$/i.test(name))names.set("settype:"+cat+":"+set.id,set.inferred?"≈ "+name:name);
        }
      }
      figureNames.set(h,names);
    }).catch(()=>{}).finally(()=>figureRequests.delete(h)));
  }
  return figureRequests.get(h);
}
function row(entry,type){
  const [key,old,next,meta]=entry;
  const article=add(group,"article");
  const obj=next??old;
  const state=types.indexOf(type);
  article.dataset.state=state;
  const outfit=source==="figurepartlist_json"&&/^settype:([a-z]{2,3}):(\d+)$/i.exec(key);
  const category=outfit?(figureCategories[outfit[1]]||"Kıyafet"):null;
  const kind=category||meta?.label||(source==="external_texts"?
    key.startsWith("badge_")?"Rozet":key.startsWith("quests.")?
    key.includes(".chain")?"Görev zinciri":"Görev":"Oyun metni":
    ({furnidata:"Mobi",external_variables:"Oyun ayarı",productdata:productKind(key),figurepartlist_json:"Figür"})[source]);
  const icons=source==="productdata"&&kind!=="Oda paketi"?productIcons.get(hotel):null;
  const classname=icons?.has(key)?key:key.replace(/_bd$/i,"");
  const match=icons?.get(classname);
  const [revision,furniKey]=Array.isArray(match)?match:[match];
  artwork.mount(article,key,Number.isInteger(revision)?{classname,revision}:obj,source,kind+" · "+(meta?.code||obj.classname||key));
  const head=add(article,"div","","rowhead");
  add(head,"span",source==="external_texts"?textTitle(key,kind):kind,"kind").title=key;
  add(head,"span",type,"tag");
  const body=add(article,"div","","body");
  if(meta)showGroup(body,old,next,meta);
  else if(source==="external_texts"||source==="external_variables"){
    if(source!=="external_variables"||!variable(body,key,obj,old,state)){
      if(source==="external_texts"){
        const line=add(body,"div","","pair grouped");
        const field=key.split(".").at(-1);
        add(line,"span",Object.hasOwn(dictionary.fields,field)?dictionary.fields[field]:"Metin","caption");
        compare(add(line,"div"),old,next,true);
      }else compare(body,old,next,true);
    }
  }else if(source==="productdata"){
    if(furniKey){
      const title=document.createElement("button");
      title.className="kind";
      title.textContent=kind;
      head.querySelector(".kind").replaceWith(title);
      article.classList.add("linked-product");
      bindFurniture(article,title,[furniKey]);
    }
    const productFields=item=>{
      if(!item)return undefined;
      const text=item.description?.trim();
      return {name:item.name?.trim()||key,desc:text===key+" desc"?undefined:text||undefined};
    };
    showGroup(body,productFields(old),productFields(next));
  }else if(source==="furnidata"){
    const labels={name:"Ad",description:"Açıklama",revision:"Revizyon",buyout:"Satın alınabilirlik",offerid:"Teklif ID",bc:"BC",bcofferid:"BC Teklif ID"};
    const description=item=>{
      const text=item?.description?.trim();
      return text && text!==(item.classname||key).split("*")[0]+" desc"?text:undefined;
    };
    const renamed=state===1&&old.name!==next.name;
    const title=document.createElement("button");
    head.querySelector(".kind").replaceWith(title);
    title.textContent=obj.name||obj.classname||key;
    bindFurniture(article,title,entry);
    title.className="furni-title "+(state===2?"removed":state===0||renamed?"added":"unchanged");
    const identity=add(article,"div","","furni-code");
    add(identity,"span",obj.classname||key);
    if(obj.id!=null)add(identity,"span","ID "+obj.id);
    article.insertBefore(identity,body);
    if(renamed){
      const line=add(body,"div","","pair");
      add(line,"span","Önceki ad","caption");
      add(line,"span",displayValue(old.name??old.classname??key),"removed");
    }
    const fields=new Set(["description"]);
    if(state===1)for(const k of [...Object.keys(old),...Object.keys(next)])fields.add(k);
    for(const k of fields){
      let a=old?.[k],b=next?.[k];
      if(k==="name")continue;
      if(k==="description"){
        a=description(old);b=description(next);
        if(!a&&!b)continue;
      }else if(value(a)===value(b))continue;
      const line=add(body,"div","","pair grouped");
      add(line,"span",Object.hasOwn(labels,k)?labels[k]:k,"caption");
      const compact=k!=="description"&&a!=null&&b!=null&&value(a).length+value(b).length<=22;
      compare(add(line,"div","",compact?"short-diff":""),a,b);
    }
    if(state===1&&old.offerid!==next.offerid){
      add(body,"div",next.offerid===-1?"Teklif bağlantısı kaldırıldı":old.offerid===-1?"Yeni teklif tanımlandı":"Teklif numarası değişti","offer");
    }
  }else{
    const title=outfit?figureNames.get(hotel)?.get(key)||obj.name||"Parça #"+outfit[2]:obj.name||obj.classname||key;
    add(body,"strong",title,state===0?"added":state===2?"removed":"");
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
  if(outfit&&next){
    const link=add(body,"a","Avatarda dene ↗","item-link");
    link.target="_blank";
    link.rel="noopener";
    link.href="avatar.html?"+new URLSearchParams({hotel,wear:outfit[1]+"-"+outfit[2]});
    const slot=article.querySelector(".art");
    const canvas=document.createElement("canvas");
    const cat=outfit[1].toLowerCase();
    drawClothingThumb(canvas,cat,outfit[2],cat==="hd"?1:cat==="hr"?2:3).then(ok=>{
      if(!ok)return;
      const preview=link.cloneNode(false);
      preview.className="figure-thumb";
      preview.setAttribute("aria-label",category+" · "+body.querySelector("strong").textContent+" · Avatarda dene");
      preview.append(canvas);
      slot.replaceChildren(preview);
    });
  }
  const panel=technical(body,[entry]);
  if(source==="furnidata"&&obj.revision!=null&&(state!==1||old.revision===next.revision)){
    add(panel.querySelector("summary"),"span","Rev "+obj.revision,"rev");
  }
  return panel;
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
  add(head,"span",textTitle(prefix,"",true),"kind").title=prefix;
  const stats=add(head,"div","","family-stats");
  const body=add(article,"div","","body");
  const counts=[0,0,0];
  for(const [key,a,b] of rows){
    counts[a===null?0:b===null?2:1]++;
    const line=add(body,"div","","pair grouped");
    const label=fieldTitle(key.slice(prefix.length+1))||"Ana metin";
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
  $("quickDate").textContent=dayName(d,{day:"numeric",month:"short"})+" ⌄";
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
  $("daybar").hidden=!days.length||wide.matches;
  $("backAll").hidden=true;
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
  if(!d)return;
  if(filter||query){
    filter="";$("search").value="";clearTimeout(timer);draw();
  }
  const scan=scans.find(s=>s.day===d);
  if(!scan)return;
  if(dirty)renderWindow();
  scrollTo(0,scrollY+list.getBoundingClientRect().top+scan.top-58);
  prevY=scrollY;
  bar.classList.remove("away");
  renderWindow();
  highlight(d);
}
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
  return history.filter(g=>g.pages.length&&g.size!==0);
}
// Keep estimates for distant scans. Only nearby scans retain parsed cards.
const list=$("list"), mounted=new Map(), pending=new Set();
let scans=[],allScans=[],frame=0,dirty=true,total=0,query="",cursor=0,searching=false;
const collapsed=new Set(), expandedJson=new Set();
const columns=()=>source==="furnidata"&&innerWidth>860?2:1;
function cardModels(entries){
  const familiesByKey=source==="external_texts"?families(entries):new Map();
  const cards=[],bundles=new Map();
  for(const e of entries){
    const family=familiesByKey.get(e);
    if(family){
      if(!family.shown){cards.push({family});family.shown=true}
      continue;
    }
    if(source==="productdata"&&productKind(e[0])==="Oda paketi"){
      const sig=JSON.stringify([e[0].replace(/_(10c|d)$/i,""),e[1]?.name,e[1]?.description,e[2]?.name,e[2]?.description]);
      if(!bundles.has(sig)){
        const card={entry:e,items:[]};
        bundles.set(sig,card);cards.push(card);
      }
      bundles.get(sig).items.push(e);
    }else cards.push({entry:e});
  }
  return cards;
}
function queueRender(){
  if(!frame)frame=requestAnimationFrame(renderWindow);
}
const measure=new ResizeObserver(records=>{
  for(const {target} of records){
    if(!target.isConnected)continue;
    const {scan,index}=target.unit;
    const h=target.offsetHeight;
    if(h&&scan.heights[index]!==h){scan.heights[index]=h;dirty=true}
  }
  if(dirty)renderWindow();
});
function indexAt(items,y){
  let l=0,r=items.length;
  while(l<r){
    const m=(l+r)>>1;
    if(items[m].top<=y)l=m+1;else r=m;
  }
  return Math.max(0,l-1);
}
function calculate(){
  total=0;
  for(const s of scans){
    s.top=total;
    s.shut=collapsed.has(s.id);
    s.height=s.heights[-1]||44;
    if(!s.shut){
      if(s.cards){
        s.lines=[];
        for(let i=0;i<s.cards.length;i+=columns()){
          s.lines.push({top:s.height,i});
          s.height+=s.heights[i]||Math.min(900,110+(s.cards[i].family?.rows.length||0)*34);
        }
        s.estimate=s.height;
      }else s.height=s.estimate;
    }
    total+=s.height+(s.shut?4:22);
  }
  list.style.height=total+"px";
  dirty=false;
}
function releaseNode(node){
  measure.unobserve(node);
  artwork.release(node);
  node.remove();
}
function makeNode(s,i){
  const node=document.createElement("div");
  node.unit={scan:s,index:i};
  if(i===-1){
    node.className="scanTitle";
    const h=add(node,"button","","stamp");
    h.type="button";
    add(h,"time",date(s.time)+" · TSİ").dateTime=s.time;
    const counts=add(h,"span","","scanCounts");
    add(h,"span","","fold-icon").setAttribute("aria-hidden","true");
    h.onclick=()=>{
      if(collapsed.has(s.id))collapsed.delete(s.id);else collapsed.add(s.id);
      dirty=true;renderWindow();
    };
    node.update=()=>{
      h.setAttribute("aria-expanded",String(!s.shut));
      if(node.counts===s.counts&&counts.childNodes.length)return;
      node.counts=s.counts;counts.replaceChildren();
      if(s.counts)s.counts.forEach((n,k)=>{
        if(n)add(counts,"span",n+" "+types[k].toLocaleLowerCase("tr-TR"),"count").dataset.state=k;
      });
      else add(counts,"span",s.size+" kayıt");
    };
  }else if(i===-2){
    node.className="scanWait";
    if(s.error){
      add(node,"button","Yüklenemedi · Yeniden dene").onclick=()=>{
        s.error=false;queueRender();
      };
    }else node.textContent="Yükleniyor…";
  }else{
    node.className="scanLine "+source+(i===0?" first":"")+(i+columns()>=s.cards.length?" end":"");
    group=node;
    for(let j=i;j<Math.min(s.cards.length,i+columns());j++){
      const card=s.cards[j];
      if(card.family)familyCard(card.family);
      else{
        const e=card.entry;
        const panel=row(e,types[e[1]===null?0:e[2]===null?2:1]);
        if(card.items)panel.rows=card.items;
      }
      const details=node.lastElementChild.querySelector(".tech");
      const id=s.id+"/"+j;
      if(expandedJson.has(id))details.open=true;
      details.addEventListener("toggle",()=>{
        if(!details.isConnected)return;
        if(details.open)expandedJson.add(id);else expandedJson.delete(id);
      });
    }
    group=null;
  }
  if(i!==-2)measure.observe(node);
  return node;
}
function keep(s,index,top,needed){
  const key=s.id+":"+index+(index===-2&&s.error?"!":"");
  let node=mounted.get(key);
  if(!node){
    node=makeNode(s,index);
    mounted.set(key,node);
    list.append(node);
  }
  node.update?.();
  node.style.top=top+"px";
  needed.add(key);
}
const productIcons=new Map(),iconRequests=new Map();
function loadIcons(h){
  if(productIcons.has(h))return;
  if(!iconRequests.has(h)){
    iconRequests.set(h,get("icons/"+encodeURIComponent(h)+".json?v=3-"+data[h].furnidata.hash+"-"+data[h].productdata.hash)
      .then(rows=>productIcons.set(h,new Map(Object.entries(rows))))
      .catch(()=>{}).finally(()=>iconRequests.delete(h)));
  }
  return iconRequests.get(h);
}
async function readScan(s,signal){
  if(source==="productdata")await loadIcons(hotel);
  if(source==="figurepartlist_json")await loadFigureNames(hotel);
  const entries=[];
  for(let i=0;i<s.pages.length;i+=3){
    signal.throwIfAborted();
    const batch=await Promise.all(s.pages.slice(i,i+3).map(p=>historyPage(p,signal)));
    for(const rows of batch)for(const e of rows){
      const k=e[1]===null?0:e[2]===null?2:1;
      if(filter&&types[k]!==filter)continue;
      if(query&&!fold(JSON.stringify(e)).includes(query)){
        if(source!=="figurepartlist_json")continue;
        const category=figureCategories[e[0].split(":")[1]];
        if(!fold((category||"")+" "+(figureNames.get(hotel)?.get(e[0])||"")).includes(query))continue;
      }
      entries.push(e);
    }
  }
  return entries;
}
async function hydrate(s){
  const request=s.request=new AbortController();
  pending.add(s);
  try{
    const entries=await readScan(s,request.signal);
    if(request.signal.aborted)return;
    s.counts=[0,0,0];
    for(const e of entries)s.counts[e[1]===null?0:e[2]===null?2:1]++;
    s.cards=cardModels(entries);
    dirty=true;
  }catch{if(!request.signal.aborted)s.error=true}
  finally{
    if(s.request===request){pending.delete(s);s.request=null;queueRender()}
  }
}
function cancelScan(s){
  s.request?.abort();s.request=null;pending.delete(s);
}
const retained=new Set();
function renderWindow(){
  cancelAnimationFrame(frame);frame=0;
  if(!scans.length)return;
  const origin=list.getBoundingClientRect().top;
  const priorScroll=scrollY;
  let y=-origin;
  if(dirty){
    const anchor=scans[indexAt(scans,y+72)];
    const line=anchor.lines?.[indexAt(anchor.lines,y+72-anchor.top)];
    const inside=line&&!anchor.shut&&y+72>=anchor.top+line.top;
    const old=anchor.top+(inside?line.top:0);
    calculate();
    const change=anchor.top+(inside&&!anchor.shut?(anchor.lines?.[Math.floor(line.i/columns())]?.top??line.top):0)-old;
    if(change&&y>0)window.scrollTo(0,priorScroll+change);
    y=-list.getBoundingClientRect().top;
  }
  const min=y-innerHeight*1.35,max=y+innerHeight*2.35;
  const needed=new Set(), nearby=new Set(),loadable=[];
  for(let j=indexAt(scans,min);j<scans.length&&scans[j].top<max;j++){
    const s=scans[j];
    if(s.top+90>=min)keep(s,-1,s.top,needed);
    if(s.shut)continue;
    nearby.add(s);
    if(!s.cards){
      if(!s.error&&!s.request)loadable.push(s);
      keep(s,-2,Math.max(s.top+44,Math.min(y+80,s.top+s.height-32)),needed);
      continue;
    }
    for(let k=indexAt(s.lines,min-s.top);k<s.lines.length;k++){
      const line=s.lines[k];
      if(s.top+line.top>=max)break;
      keep(s,line.i,s.top+line.top,needed);
    }
  }
  for(const [key,node] of mounted)if(!needed.has(key)){
    releaseNode(node);mounted.delete(key);
  }
  for(const s of retained)if(!nearby.has(s)){
    cancelScan(s);s.cards=null;s.lines=null;retained.delete(s);
  }
  for(const s of nearby)retained.add(s);
  for(const s of loadable.sort((a,b)=>Math.abs(a.top-y)-Math.abs(b.top-y))){
    if(pending.size>=3)break;
    hydrate(s);
  }
  const d=scans[indexAt(scans,y+64)].day;
  if(d!==active)highlight(d);
  if(cursor<allScans.length&&max>=total&&!searching&&$("more").hidden)searchNext();
}
function clearWindow(){
  for(const s of pending)cancelScan(s);
  retained.clear();measure.disconnect();mounted.clear();
  artwork.reset();list.replaceChildren();list.style.height="";
  scans=[];searching=false;dirty=true;
}
async function searchNext(){
  if(searching)return;
  const signal=controller.signal;
  searching=true;$("more").hidden=true;
  try{
    const end=Math.min(cursor+12,allScans.length);
    const start=scans.length;
    while(cursor<end&&scans.length-start<3){
      const s=allScans[cursor];
      const entries=await readScan(s,signal);
      if(signal.aborted)return;
      cursor++;
      if(entries.length)scans.push(s);
    }
    if(!scans.length)list.textContent=cursor<allScans.length?"Bu aralıkta eşleşme yok.":"Eşleşme bulunamadı.";
    else{
      if(!start)list.replaceChildren();
      dirty=true;queueRender();
    }
    if(cursor<allScans.length&&scans.length===start){
      $("more").textContent="Daha eski kayıtlarda ara";$("more").hidden=false;
    }
  }catch{
    if(!signal.aborted){$("more").textContent="Yeniden dene";$("more").hidden=false}
  }finally{if(!signal.aborted)searching=false}
}
let prevY=0;
const bar=$("quick"), narrow=matchMedia("(max-width:760px)");
function syncBar(){
  const y=scrollY;
  if($("options").open)return;
  bar.classList.toggle("shown",document.querySelector(".tools").getBoundingClientRect().bottom<8);
  if(Math.abs(y-prevY)>5){
    bar.classList.toggle("away",narrow.matches&&y>prevY&&y>380);
    prevY=y;
  }
}
function updateBar(){
  controls("quickTabs",Object.entries(names),source,k=>{source=k;selected="";window.scrollTo(0,0)});
  for(const [id,options,current] of [["quickHotel",Array.from($("hotels").children,b=>[b.dataset.key,b.textContent]),hotel],["quickSource",Object.entries(names),source]]){
    const select=$(id);
    select.replaceChildren();
    for(const [k,v] of options)add(select,"option",v).value=k;
    select.value=current;
    select.onchange=()=>{
      $(id==="quickSource"?"tabs":"hotels").querySelector('[data-key="'+select.value+'"]').click();
      scrollTo(0,0);
    };
  }
}
$("goTop").onclick=()=>scrollTo({top:0,behavior:matchMedia("(prefers-reduced-motion: reduce)").matches?"instant":"smooth"});
const toolsPanel=document.querySelector(".tools"),options=$("options");
const placeholder=document.createElement("div");
function refreshSwitches(){for(const id of ["views","filters"])move($(id))}
$("quickFind").onclick=()=>{
  placeholder.style.height=$("historyLayout").offsetTop-toolsPanel.offsetTop+"px";
  toolsPanel.before(placeholder);
  options.append(toolsPanel);
  options.showModal();
  refreshSwitches();
  $("search").focus({preventScroll:true});
};
$("applyOptions").onclick=()=>options.close();
options.onkeydown=e=>{if(e.key==="Enter"&&e.target===$("search"))options.close()};
options.onclose=()=>{
  placeholder.replaceWith(toolsPanel);
  refreshSwitches();
  syncBar();
};
$("quickDate").onclick=()=>{
  if(wide.matches){jump(days[0]);return}
  $("sheet").showModal();highlight(active);
};
window.addEventListener("scroll",()=>{syncBar();queueRender()},{passive:true});
let width=list.clientWidth;
window.addEventListener("resize",()=>{
  move($("quickTabs"));
  if(width!==list.clientWidth){
    width=list.clientWidth;
    for(const s of scans){s.heights={};s.lines=null}
    for(const node of mounted.values())releaseNode(node);
    mounted.clear();dirty=true;
  }
  syncBar();queueRender();
});

let slidersReady=false;
function draw(preserve=false){
  if(!data)return;
  const oldY=-list.getBoundingClientRect().top;
  const anchor=preserve===true&&oldY>0?scans[indexAt(scans,oldY+72)]:null;
  const measurements=anchor?new Map(scans.map(s=>[s.id,s])):null;
  controller?.abort();
  controller=new AbortController();
  clearWindow();
  controls("hotels",[...new Set(["TR","COM","Sandbox",...Object.keys(data)])].filter(k=>data[k]).map(k=>[k,k==="Sandbox"?"SB":k]),hotel,k=>hotel=k);
  controls("tabs",Object.entries(names),source,k=>source=k);
  controls("views",[["important","Önemli değişiklikler"],["all","Tüm değişiklikler"]],raw?"all":"important",k=>raw=k==="all");
  controls("filters",[["","Tümü"],...types.map(t=>[t,t])],filter,k=>filter=k);
  if(!slidersReady){
    slidersReady=true;
    requestAnimationFrame(()=>requestAnimationFrame(()=>["hotels","tabs","views","filters"].forEach(id=>$(id)?.classList.add("ready"))));
  }
  updateBar();
  syncBar();
  $("more").hidden=true;
  syncNav(hotel);
  promoSchedule(source,hotel);
  const base=data[hotel][source];
  const item=base && !raw?{...base,...feed[hotel]?.[source]}:base;
  $("info").textContent=item?[item.count.toLocaleString("tr-TR")+" kayıt","Son değişiklik "+date(item.history[0]?.time),"Takip başlangıcı "+date(item.since),"Hash "+item.hash].join("   ·   "):"";
  const visibleHistory=timeline(item?.history||[]);
  if(!item?.history.length){
    $("list").textContent=!item?"Kaynak bekleniyor.":base.history.length?
      "Önemli değişiklik yok. Teknik kayıtları görmek için Tüm değişiklikler’i seçin.":"Henüz değişiklik yok.";
    return;
  }
  query=fold($("search").value.trim());
  allScans=visibleHistory.map(g=>({...g,id:context+"/"+g.time,day:dayKey(g.time),top:0,heights:{},estimate:44+Math.max(1,Math.ceil(g.size/columns()))*120}));
  cursor=0;
  if(filter||query){
    if(oldY>0)scrollTo(0,scrollY-oldY-58);
    list.textContent="Aranıyor…";searchNext();return;
  }
  scans=allScans;cursor=scans.length;
  if(anchor)for(const s of scans){
    const old=measurements.get(s.id);
    if(old){s.heights=old.heights;s.estimate=old.estimate;s.counts=old.counts}
  }
  calculate();
  const target=anchor&&scans.find(s=>s.id===anchor.id);
  if(target)scrollTo(0,scrollY+list.getBoundingClientRect().top+target.top+oldY-anchor.top);
  else if(oldY>0)scrollTo(0,scrollY+list.getBoundingClientRect().top-58);
  renderWindow();
}
let checkedAt=0;
let automation;
function showScanStatus(){
  const box=$("scanRows"), report=automation||{}, scan=report.scan;
  box.replaceChildren();
  function row(title,detail,stamp,warning=false){
    const line=add(box,"div","",warning?"issue":"");
    add(line,"strong",title);
    add(line,"time",date(stamp));
    add(line,"small",detail);
  }
  const stale=!scan||Date.now()-Date.parse(scan.at)>15*60000;
  let warn=stale;
  if(!scan) add(box,"p","Tarama raporuna ulaşılamadı. GitHub kayıtlarını kontrol edebilirsin.");
  else{
    if(stale)add(box,"p","Son rapor 15 dakikadan eski. Yeni yayın gecikmiş olabilir.","issue");
    add(box,"h3","Gamedata · son kontrol");
    for(const h of ["TR","COM","Sandbox"]){
      const ok=scan.hotels[h]||[];
      const failed=Object.keys(names).filter(s=>!ok.includes(s));
      const last=Object.values(data?.[h]||{}).map(s=>s.history?.[0]?.time).filter(Boolean).sort().pop();
      const message=failed.length?(scan.errors.some(e=>e[0]===h&&e.length===1)?"Sürüm listesi alınamadı":"Eksik · "+failed.map(s=>names[s]).join(", ")):"Son değişiklik · "+date(last);
      row(h+" · "+ok.length+"/"+Object.keys(names).length,message,scan.at,!!failed.length);
      warn ||= !!failed.length;
    }
    add(box,"h3","Ortak arşiv · son kontrol");
    for(const [key,title] of [["furni","Mobi"],["clothes","Kıyafet"]]){
      const r=report[key];
      const info=r?[r.updated+" güncellendi",r.pending&&r.pending+" sırada",r.failed&&r.failed+" işlenemedi",
        r.effects&&"Efektler yenilendi",r.handitems&&"El eşyaları yenilendi"].filter(Boolean).join(" · "):"Kontrol tamamlanamadı";
      row(title+(r?" · "+r.total.toLocaleString("tr-TR"):""),info,r?.at,!r||!!r.failed);
      warn ||= !r||!!r.failed;
    }
    const p=report.palettes;
    row("Renk paletleri",p?p.hits+" önbellekten · "+p.downloads+" indirildi"+(p.errors.length?" · JSON yedeği: "+p.errors.join(", "):""):"Kontrol tamamlanamadı",p?.at,!p||!!p.errors.length);
    warn ||= !p||!!p.errors.length;
  }
  $("scanInfo").classList.toggle("issue",warn);
  $("scanLogs").href="https://github.com/serhat193/habbo-gamedata-tracker/actions/"+(report.run?"runs/"+report.run:"workflows/track.yml");
}
$("scanInfo").onclick=()=>{showScanStatus();$("scanPanel").showModal()};
async function load(){
  if($("refresh").disabled)return;
  $("refresh").disabled=true;
  try{
    const local=["127.0.0.1","localhost"].includes(location.hostname);
    const version=local?"":"?v="+Math.floor(Date.now()/60000);
    const early=window.__earlyHome;
    window.__earlyHome=null;
    const pair=early?await early:null;
    const [current,summary]=pair||await Promise.all([get("index.json"+version),get("important.json"+version)]);
    if(!data||JSON.stringify(data)!==JSON.stringify(current)||JSON.stringify(feed)!==JSON.stringify(summary)){
      data=current;
      feed=summary;
      figureNames.clear();
      cache.clear();
      draw(true);
    }
    const status=local?{checked:await get("local.json")}:await get("status.json"+version);
    const stamp=status.checked;
    automation=status.automation;
    showScanStatus();
    $("check").textContent=stamp?date(stamp)+" TSİ":"Tarama eksik";
    if(stamp) localStorage.setItem("lastScan",stamp);
  }catch{
    automation=null;
    showScanStatus();
    const saved=localStorage.getItem("lastScan");
    $("check").textContent=saved?date(saved)+" TSİ (son bilinen)":"Alınamadı";
    if(!data)$("list").textContent="Veriler yüklenemedi.";
  }finally{checkedAt=Date.now();$("refresh").disabled=false}
}
$("refresh").onclick=load;
$("search").oninput=()=>{clearTimeout(timer);timer=setTimeout(draw,200)};
$("more").onclick=searchNext;
function refreshIfStale(){
  if(!document.hidden && Date.now()-checkedAt>=120000)load();
}
document.addEventListener("visibilitychange",refreshIfStale);
setInterval(refreshIfStale,30000);
for(const [id,val] of [["hotels",hotel],["tabs",source],["views",raw?"all":"important"],["filters",filter]]){
  const bar=$(id);if(!bar)continue;
  for(const b of bar.children)b.setAttribute("aria-pressed",String(b.dataset.key===val));
  move(bar);
}
load();

