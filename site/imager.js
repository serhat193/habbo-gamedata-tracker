"use strict";
if(window.top===window) location.replace("./?hotel=TR&source=furnidata");
document.addEventListener("keydown",event=>{
  if(event.key==="Escape") window.frameElement?.closest("dialog")?.close();
});
const $=id=>document.getElementById(id);
let activeSwf=null;
let propsShellReady=false;
let propsHeading=null;
let extraDl=null;
const propCells=new Map();
const knownPropKeys=new Set();

const PROP_GROUPS=[
  ["Genel bilgiler",{name:"Ad",description:"Açıklama",classname:"Mobi kodu",id:"Mobi ID",revision:"Revizyon",category:"Kategori",furniline:"Koleksiyon",rare:"Nadire"}],
  ["Kullanım",{cansiton:"Oturulabilir",canlayon:"Yatılabilir",canstandon:"Üzerinde durulabilir",canputstuffon:"Üzerine eşya konabilir",tradeable:"Takas edilebilir",recyclable:"Geri dönüştürülebilir",canrelink:"Yeniden bağlanabilir"}],
  ["Satış ve kiralama",{buyout:"Satın alınabilir",offerid:"Teklif ID",bc:"BC",bcofferid:"BC ID",rentbuyout:"Kiralanabilir",rentofferid:"Kira ID"}],
  ["Boyut ve görünüm",{footprint:"Boyut",height:"Yükseklik",defaultdir:"Varsayılan yön",partcolors:"Parça renkleri"}],
  ["SWF ve katmanlar",{dircount:"Yön sayısı",dirs:"Yön ID'leri",layercount:"Katman sayısı",maxframes:"Maks. kare sayısı",hasshadow:"Gölge katmanı",hasglow:"Işık katmanı",hasalpha:"Yarı saydam katman",hascolor:"Renklendirilebilir katman",tags:"Katman etiketleri",swfkb:"SWF boyutu"}],
  ["Teknik bilgiler",{specialtype:"Özel tür",environment:"Ortam",customparams:"Özel parametreler",adurl:"Reklam bağlantısı",excludeddynamic:"Dinamik Dışı"}]
];
const CATEGORIES={bed:"Yatak",chair:"Sandalye",credit:"Kredi",divider:"Bölme",floor:"Zemin",floor_pattern:"Zemin deseni",food:"Yiyecek",games:"Oyunlar",gate:"Kapı",landscape:"Manzara",leaderboards:"Sıralama tabloları",lighting:"Aydınlatma",music:"Müzik",other:"Diğer",pets:"Evcil hayvanlar",present:"Hediye",rug:"Halı",shelf:"Raf",sound_fx:"Ses efektleri",table:"Masa",teleport:"Işınlayıcı",tent:"Çadır",trophy:"Kupa",vending_machine:"Otomat",wall_decoration:"Duvar dekorasyonu",wallpaper:"Duvar kâğıdı",window:"Pencere",wired:"Düzenek",wired_effect:"Düzenek efekti",wired_condition:"Düzenek koşulu",wired_trigger:"Düzenek tetikleyicisi"};
const SPECIAL_TYPES={"1":"Diğer","2":"Duvar Kağıdı","3":"Zemin Deseni","4":"Manzara","5":"Yapışkan Kağıt","6":"Poster","7":"Trax Paketi","8":"Kaset","9":"Hediye Kutusu","10":"Mobi-Matik Kutusu","11":"Kupa","12":"Kredi Mobisi","13":"At Yele Boyası","14":"Yele Stili","15":"At Vücut Boyası","16":"Eyer","17":"Grup Mobisi","18":"Snowstorm","19":"Canavar Bitki Tohumu","20":"Bitki Canlandırma İksiri","21":"Bitki Tozlaştırma İksiri","22":"Bitki Gübresi","23":"Kıyafet","24":"Mobi Sandığı","25":"Kredi Sandığı"};

function formatProp(key,v){
  if(v==null||v===""||v==="∅")return "—";
  if(typeof v==="boolean")return v?"Evet":"Hayır";
  if(key==="category"&&Object.hasOwn(CATEGORIES,v))return CATEGORIES[v];
  if(key==="specialtype"){const s=String(v);return Object.hasOwn(SPECIAL_TYPES,s)?SPECIAL_TYPES[s]:s;}
  if(key==="swfkb")return v+" KB";
  if(key==="dirs"||key==="tags")return String(v).split(",").join(", ");
  if(key==="partcolors"&&Array.isArray(v.color))return v.color.join(", ")||"—";
  return typeof v==="object"?JSON.stringify(v):String(v);
}

function ensurePropsShell(){
  if(propsShellReady)return;
  const box=$("props");
  if(!box)return;
  box.hidden=false;
  propsHeading=document.createElement("h2");
  propsHeading.textContent="Mobi özellikleri";
  const grid=document.createElement("div");
  grid.className="properties";
  for(const [label,fields] of PROP_GROUPS){
    const block=document.createElement("div"),title=document.createElement("h3"),dl=document.createElement("dl");
    title.textContent=label;
    block.append(title,dl);
    for(const [key,name] of Object.entries(fields)){
      knownPropKeys.add(key);
      const row=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");
      row.className="prop";
      dt.textContent=name;dt.title=key==="footprint"?"xdim × ydim":key;
      dd.textContent="—";dd.className="empty";
      row.append(dt,dd);dl.append(row);
      propCells.set(key,dd);
    }
    if(label==="Teknik bilgiler"){
      extraDl=document.createElement("div");
      extraDl.className="extra-props";
      dl.append(extraDl);
    }
    grid.append(block);
  }
  box.replaceChildren(propsHeading,grid);
  propsShellReady=true;
}

window.updateProps=(item,current)=>{
  ensurePropsShell();
  if(!item)return;
  if(propsHeading){
    propsHeading.textContent=current?"Mobi özellikleri":"Son bilinen özellikler · Güncel kayıt bulunamadı";
  }
  let normalized=item;
  if("xdim" in item || "ydim" in item){
    const {xdim,ydim,...rest}=item;
    normalized={...rest,footprint:xdim==null||ydim==null||xdim===""||ydim===""?null:xdim+" × "+ydim+" kare"};
  }
  for(const [key,dd] of propCells){
    const txt=formatProp(key,normalized[key]);
    dd.textContent=txt;
    dd.className=txt==="—"?"empty":"";
  }
  if(extraDl){
    extraDl.replaceChildren();
    const skip=new Set(["key","type","colors","mask","known","tokens","parts","kind","crafting","stateList","dirList","tagList","hotels","hotelList","area","size","query","nameNorm","codeNorm","statecount","maxstate","states","hastransition","animated","idleanimated"]);
    for(const [key,val] of Object.entries(normalized)){
      if(knownPropKeys.has(key)||skip.has(key))continue;
      const row=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");
      row.className="prop";
      dt.textContent=key;dt.title=key;
      const txt=formatProp(key,val);
      dd.textContent=txt;
      if(txt==="—")dd.className="empty";
      row.append(dt,dd);extraDl.append(row);
    }
  }
};

function seedControlIcons(){
  const r=$("swfRotate"),a=$("swfAnim"),s=$("swfShadow"),c=$("swfCopy"),d=$("swfDownload");
  if(r&&!r.innerHTML)r.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>';
  if(a&&!a.innerHTML)a.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path class="fill" d="M7 5v14l11-7z"/></svg>';
  if(s&&!s.innerHTML)s.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 20 8.5 12 13 4 8.5Z"/><path class="fill" opacity=".38" d="M12 14.5 20 18 12 21.5 4 18Z"/></svg>';
  if(c&&!c.innerHTML)c.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>';
  if(d&&!d.innerHTML)d.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0-4-4m4 4 4-4M4 19h16"/></svg><span>PNG</span>';
}

function setControlsDisabled(disabled){
  for(const id of ["swfRotate","swfAnim","swfShadow","swfCopy","swfDownload"]){
    const el=$(id);
    if(el)el.disabled=disabled;
  }
}

function syncThemeFromParent(){
  const theme=getComputedStyle(parent.document.documentElement);
  for(const key of ["bg","text","surface","line","soft","accent","track"]){
    const source=({soft:"sub",accent:"blue"})[key]||key;
    const val=theme.getPropertyValue("--"+source);
    if(val)document.documentElement.style.setProperty("--"+key,val);
  }
  document.documentElement.style.colorScheme=theme.colorScheme;
}

ensurePropsShell();
seedControlIcons();
syncThemeFromParent();

window.addEventListener("pagehide",()=>{activeSwf?.destroy();activeSwf=null;try{if(!parent?.document?.getElementById("detail")?.open)parent?.document?.getElementById("detailIcon")?.replaceChildren()}catch{}});

window.showItem=(item,h,current)=>{
  activeSwf?.destroy();
  activeSwf=null;
  syncThemeFromParent();
  ensurePropsShell();
  seedControlIcons();
  window.updateProps(item,current);

  const image=$("image");
  const loading=$("loading");
  const picture=$("picture");
  const stage=$("stage");
  const swfMeta=$("swfMeta");
  const swfCanvas=$("swfCanvas");
  const swfStates=$("swfStates");
  const swfTransBadge=$("swfTransBadge");
  const swfShadow=$("swfShadow");
  const swfZoom=$("swfZoom");
  const swfDlMenu=$("swfDlMenu");
  const swfControls=$("swfControls");
  const swfMenu=$("swfMenu");
  const assetUrl="https://www.habboassets.com/imaging/furniture/"+encodeURIComponent(item.classname)+".png";
  const iconUrl=item.revision!=null&&item.revision!==""?"https://images.habbo.com/dcr/hof_furni/"+encodeURIComponent(item.revision)+"/"+encodeURIComponent(String(item.classname).replaceAll("*","_"))+"_icon.png":null;
  try{
    const headerIcon=parent?.document?.getElementById("detailIcon");
    if(headerIcon){
      if(iconUrl){
        const img=parent.document.createElement("img");
        img.alt="";img.decoding="async";img.referrerPolicy="no-referrer";
        img.style.cssText="display:block;width:auto;height:auto;max-width:40px;max-height:40px;image-rendering:pixelated";
        img.onerror=()=>{headerIcon.textContent="◇"};
        img.src=iconUrl;
        headerIcon.replaceChildren(img);
      }else{
        headerIcon.textContent="◇";
      }
    }
  }catch{}

  picture.oncontextmenu=picture.ondragstart=event=>event.preventDefault();
  stage.classList.add("iso-fallback");
  if(swfCanvas){
    const ctx=swfCanvas.getContext?.("2d");
    if(ctx)ctx.clearRect(0,0,swfCanvas.width,swfCanvas.height);
    swfCanvas.hidden=true;
  }
  if(swfMeta){swfMeta.textContent="Yükleniyor…";swfMeta.hidden=false}
  if(swfTransBadge)swfTransBadge.hidden=true;
  if(swfDlMenu)swfDlMenu.hidden=true;
  if(swfMenu)swfMenu.hidden=true;
  if($("swfExtraBtn"))$("swfExtraBtn").hidden=true;
  if($("swfExtraPanel"))$("swfExtraPanel").hidden=true;
  if(swfZoom)swfZoom.hidden=false;
  if(swfControls)swfControls.hidden=false;
  setControlsDisabled(true);
  picture.hidden=true;
  image.hidden=true;
  image.alt=item.name||item.classname;

  let fallbackUsed=false;
  function showFallback(){
    if(swfCanvas)swfCanvas.hidden=true;
    if(swfTransBadge)swfTransBadge.hidden=true;
    if(swfDlMenu)swfDlMenu.hidden=true;
    if(swfMeta)swfMeta.hidden=true;
    if(swfMenu)swfMenu.hidden=true;
    if($("swfExtraBtn"))$("swfExtraBtn").hidden=true;
    if($("swfExtraPanel"))$("swfExtraPanel").hidden=true;
    setControlsDisabled(true);
    stage.classList.add("iso-fallback");
    picture.hidden=false;
    loading.textContent="Görsel yükleniyor…";
    loading.hidden=false;
    image.hidden=true;
    let triedIcon=false;
    image.onload=()=>{
      loading.hidden=true;
      image.hidden=false;
    };
    image.onerror=()=>{
      if(!triedIcon&&iconUrl){
        triedIcon=true;
        image.src=iconUrl;
      }else{
        loading.textContent="Mobi görseli yüklenemedi.";
      }
    };
    image.src=assetUrl;
  }
  if(window.SwfViewer?.mountDetail&&swfCanvas&&item.classname&&item.revision!=null&&item.revision!==""){
    activeSwf=window.SwfViewer.mountDetail(
      {
        canvas:swfCanvas,
        rotateBtn:$("swfRotate"),
        statesWrap:swfStates,
        transBadge:swfTransBadge,
        animBtn:$("swfAnim"),
        shadowBtn:swfShadow,
        zoomWrap:swfZoom,
        copyBtn:$("swfCopy"),
        downloadBtn:$("swfDownload"),
        dlMenu:swfDlMenu,
        contextMenu:{menu:swfMenu,copyItem:$("swfMenuCopy"),downloadItem:$("swfMenuDownload")},
        metaEl:swfMeta,
        extraBtn:$("swfExtraBtn"),
        extraPanel:$("swfExtraPanel"),
        controlsBar:swfControls
      },
      item,
      {
        onReady:()=>{
          stage.classList.remove("iso-fallback");
          picture.hidden=true;
          swfCanvas.hidden=false;
          if(swfZoom)swfZoom.hidden=false;
          if(swfMeta)swfMeta.hidden=false;
          if(swfControls)swfControls.hidden=false;
          if($("swfCopy"))$("swfCopy").disabled=false;
          if($("swfDownload"))$("swfDownload").disabled=false;
        },
        onFallback:()=>{
          if(!fallbackUsed){fallbackUsed=true;showFallback()}
        }
      }
    );
  }else{
    showFallback();
  }
};

window.setRelated=data=>{
  const box=$("related");
  if(!box)return;
  const sameVariants=Array.isArray(data?.sameVariants)?data.sameVariants:[];
  const sameLine=Array.isArray(data?.sameLine)?data.sameLine:[];
  const sameRev=Array.isArray(data?.sameRev)?data.sameRev:[];
  if(!sameVariants.length&&!sameLine.length&&!sameRev.length){
    box.hidden=true;
    box.replaceChildren();
    return;
  }
  box.hidden=false;
  box.replaceChildren();
  const head=document.createElement("div");
  head.className="rel-head";
  const tabs=document.createElement("div");
  tabs.className="ep-tabs";
  const strip=document.createElement("div");
  strip.className="rel-strip";
  let active=sameVariants.length?"var":sameLine.length?"line":"rev";
  const tabBtns=[];
  const drawStrip=()=>{
    const list=active==="var"?sameVariants:active==="line"?sameLine:sameRev;
    strip.replaceChildren();
    for(const it of list){
      const card=document.createElement("button");
      card.type="button";
      card.className="rel-card";
      card.title=(it.name||it.classname)+" · "+it.classname;
      const img=document.createElement("img");
      img.alt="";img.loading="lazy";img.decoding="async";img.referrerPolicy="no-referrer";
      img.src="https://images.habbo.com/dcr/hof_furni/"+encodeURIComponent(it.revision)+"/"+encodeURIComponent(String(it.classname).replaceAll("*","_"))+"_icon.png";
      img.onerror=()=>{img.style.visibility="hidden"};
      const sp=document.createElement("span");
      sp.textContent=it.name||it.classname;
      card.append(img,sp);
      card.onclick=()=>{parent.postMessage({type:"detailOpen",key:it.key},"*")};
      strip.append(card);
    }
    for(const t of tabBtns)t.el.setAttribute("aria-pressed",String(t.id===active));
  };
  if(sameVariants.length){
    const b=document.createElement("button");b.type="button";b.textContent=`Renkler (${sameVariants.length})`;
    b.onclick=()=>{active="var";drawStrip()};
    tabs.append(b);tabBtns.push({id:"var",el:b});
  }
  if(sameLine.length){
    const b=document.createElement("button");b.type="button";b.textContent=`Aynı seri (${sameLine.length})`;
    b.onclick=()=>{active="line";drawStrip()};
    tabs.append(b);tabBtns.push({id:"line",el:b});
  }
  if(sameRev.length){
    const b=document.createElement("button");b.type="button";b.textContent=`Aynı revizyon (${sameRev.length})`;
    b.onclick=()=>{active="rev";drawStrip()};
    tabs.append(b);tabBtns.push({id:"rev",el:b});
  }
  head.append(tabs);
  box.append(head,strip);
  drawStrip();
};
