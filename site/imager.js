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
  ["SWF ve katmanlar",{logic:"Mantık",vis:"Görselleştirme",dircount:"Yön sayısı",dirs:"Yön ID'leri",layercount:"Katman sayısı",maxframes:"Maks. kare sayısı",hasshadow:"Gölge katmanı",hasglow:"Işık katmanı",hasalpha:"Yarı saydam katman",hascolor:"Renklendirilebilir katman",tags:"Katman etiketleri",swfkb:"SWF boyutu"}],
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
  if(lastHotel&&String(item.specialtype)==="23"&&item.customparams&&lastClothingParams!==String(item.customparams)){
    renderClothingStrip(item,lastHotel);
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
  exitMannequinMode();
  activeSwf?.destroy();
  activeSwf=null;
  lastHotel=h||"TR";
  syncThemeFromParent();
  ensurePropsShell();
  seedControlIcons();
  hideClothPreview();
  renderClothingStrip(item,lastHotel);
  window.updateProps(item,current);

  const image=$("image");
  const loading=$("loading");
  const picture=$("picture");
  const stage=$("stage");
  const swfMeta=$("swfMeta");
  const swfCanvas=$("swfCanvas");
  const swfStates=$("swfStates");
  const swfTransBadge=$("swfTransBadge");
  const swfActionBtn=$("swfActionBtn");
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
  if(swfActionBtn){swfActionBtn.hidden=true;swfActionBtn.disabled=true}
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
    if(swfActionBtn){swfActionBtn.hidden=true;swfActionBtn.disabled=true}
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
        actionBtn:swfActionBtn,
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

const AVATAR_CAT_LABELS={hd:"Yüz",hr:"Saç",ha:"Şapka",he:"Baş aksesuarı",ea:"Gözlük",fa:"Yüz aksesuarı",ch:"Üst",cp:"Desen",cc:"Ceket",ca:"Aksesuar",lg:"Alt",wa:"Kemer",sh:"Ayakkabı",mc:"Özel",pt:"Evcil"};
const avatarDataCache=new Map();
const avatarEngineCache=new Map();
let lastHotel="TR";
let lastClothingParams="";
let clothingToken=0;

const CLOTH_HOVER_DELAY_MS=450;
const clothRawCache=new Map();
let clothTipTimer=null;
let clothTipCard=null;
let clothTipSeq=0;
let clothScrollUntil=0;

function isClothTileDownscaled(cv,card){
  if(card&&card.dataset.scaled!==undefined)return card.dataset.scaled==="1";
  try{
    const w=cv.width,h=cv.height;
    const data=cv.getContext("2d").getImageData(0,0,w,h).data;
    let minX=w,minY=h,maxX=-1,maxY=-1;
    for(let y=0;y<h;y++){
      const row=y*w*4;
      for(let x=0;x<w;x++){
        if(data[row+x*4+3]>128){
          if(x<minX)minX=x;
          if(x>maxX)maxX=x;
          if(y<minY)minY=y;
          if(y>maxY)maxY=y;
        }
      }
    }
    const scaled=(minX<=1&&maxX>=w-2)||(minY<=1&&maxY>=h-2);
    if(card)card.dataset.scaled=scaled?"1":"0";
    return scaled;
  }catch{
    return false;
  }
}

function positionClothPreview(card){
  const p=$("clothPreview");
  if(!p||!card)return;
  const r=card.getBoundingClientRect();
  const pw=p.offsetWidth||128;
  const ph=p.offsetHeight||128;
  let left=r.left+r.width/2-pw/2;
  left=Math.max(8,Math.min(window.innerWidth-pw-8,left));
  let top=r.top-ph-8;
  if(top<8)top=Math.min(window.innerHeight-ph-8,r.bottom+8);
  p.style.left=Math.round(left)+"px";
  p.style.top=Math.round(top)+"px";
}

function hideClothPreview(){
  clearTimeout(clothTipTimer);
  clothTipTimer=null;
  clothTipCard=null;
  clothTipSeq++;
  const p=$("clothPreview");
  if(p)p.hidden=true;
}

function paintClothAtlasPreview(src,card){
  const p=$("clothPreview");
  const dst=p?.querySelector("canvas");
  if(!p||!dst)return;
  dst.width=112;
  dst.height=112;
  dst.style.width="112px";
  dst.style.height="112px";
  const ctx=dst.getContext("2d");
  if(!ctx)return;
  ctx.imageSmoothingEnabled=false;
  ctx.clearRect(0,0,112,112);
  ctx.drawImage(src,0,0,112,112);
  p.hidden=false;
  positionClothPreview(card);
}

function paintClothRawPreview(raw,card){
  const p=$("clothPreview");
  const dst=p?.querySelector("canvas");
  if(!p||!dst)return;
  const maxDim=168;
  let dw=raw.width*2;
  let dh=raw.height*2;
  if(dw>maxDim||dh>maxDim){
    const s=Math.min(maxDim/dw,maxDim/dh);
    dw=Math.max(1,Math.round(dw*s));
    dh=Math.max(1,Math.round(dh*s));
  }
  const cw=Math.max(112,dw);
  const ch=Math.max(112,dh);
  dst.width=cw;
  dst.height=ch;
  dst.style.width=cw+"px";
  dst.style.height=ch+"px";
  const ctx=dst.getContext("2d");
  if(!ctx)return;
  ctx.imageSmoothingEnabled=false;
  ctx.clearRect(0,0,cw,ch);
  ctx.drawImage(raw.canvas,0,0,raw.width,raw.height,Math.round((cw-dw)/2),Math.round((ch-dh)/2),dw,dh);
  p.hidden=false;
  positionClothPreview(card);
}

function getAvatarEngine(hotel){
  if(avatarEngineCache.has(hotel))return avatarEngineCache.get(hotel);
  if(!window.AvatarRenderer?.createEngine)return Promise.resolve(null);
  const p=getAvatarData(hotel)
    .then(({data})=>(data?window.AvatarRenderer.createEngine(data):null))
    .catch(()=>{avatarEngineCache.delete(hotel);return null});
  avatarEngineCache.set(hotel,p);
  return p;
}

function showClothPreview(card,src,meta){
  const p=$("clothPreview");
  const dst=p?.querySelector("canvas");
  if(!p||!dst||!src||src.dataset.ready!=="1"||!(src.width>0)){
    hideClothPreview();
    return;
  }
  const mySeq=++clothTipSeq;
  clothTipCard=card;

  // Normal 1:1 parçalarda anında 2× aç (sıfır ağ isteği)
  if(!isClothTileDownscaled(src,card)){
    paintClothAtlasPreview(src,card);
    return;
  }

  // Uzun/sıkıştırılmış parçalarda pop-out olmadan doğrudan gerçek 2× çiz
  const [hex1,hex2]=PALETTE_DEFAULTS[meta.palette]||PALETTE_DEFAULTS["3"];
  const cacheKey=`${meta.hotel}|${meta.cat}|${meta.id}|${hex1||""}|${hex2||""}`;
  if(clothRawCache.has(cacheKey)){
    paintClothRawPreview(clothRawCache.get(cacheKey),card);
    return;
  }

  p.hidden=true;
  getAvatarEngine(meta.hotel)
    .then(engine=>(engine&&typeof engine.renderPartRaw==="function"?engine.renderPartRaw(meta.cat,meta.set,hex1,hex2):null))
    .then(raw=>{
      if(mySeq!==clothTipSeq||clothTipCard!==card)return;
      if(raw){
        if(clothRawCache.size>=80){
          clothRawCache.delete(clothRawCache.keys().next().value);
        }
        clothRawCache.set(cacheKey,raw);
        paintClothRawPreview(raw,card);
      }else{
        paintClothAtlasPreview(src,card);
      }
    })
    .catch(()=>{
      if(mySeq!==clothTipSeq||clothTipCard!==card)return;
      paintClothAtlasPreview(src,card);
    });
}

window.addEventListener("scroll",()=>{
  clothScrollUntil=performance.now()+220;
  if(clothTipCard||clothTipTimer||!$("clothPreview")?.hidden)hideClothPreview();
},{passive:true});

function getAvatarData(hotel){
  if(avatarDataCache.has(hotel))return avatarDataCache.get(hotel);
  const p=fetch("avatar/"+encodeURIComponent(hotel)+".json",{cache:"no-cache"})
    .then(r=>{if(!r.ok)throw Error(r.status);return r.json()})
    .then(data=>{
      const setMap=new Map();
      for(const [cat,st] of Object.entries(data.settypes||{})){
        const palette=String(st.palette||"3");
        for(const s of st.sets||[]){
          setMap.set(String(s.id),{cat,set:s,palette});
        }
      }
      return {data,setMap};
    })
    .catch(err=>{avatarDataCache.delete(hotel);throw err});
  avatarDataCache.set(hotel,p);
  return p;
}

let mannequinModPromise=null;
let activeMannequin=null;
let mqSavedState=null;
let mqCopyTimer=0;
function loadMannequinPreview(){
  if(window.MannequinPreview)return Promise.resolve(window.MannequinPreview);
  if(mannequinModPromise)return mannequinModPromise;
  mannequinModPromise=new Promise(resolve=>{
    const s=document.createElement("script");
    s.src="mannequin-preview.js?v=12";
    s.async=true;
    s.onload=()=>resolve(window.MannequinPreview||null);
    s.onerror=()=>{mannequinModPromise=null;resolve(null)};
    (document.head||document.documentElement).appendChild(s);
  });
  return mannequinModPromise;
}

function exitMannequinMode(){
  if(mqCopyTimer){clearTimeout(mqCopyTimer);mqCopyTimer=0}
  if(activeMannequin){activeMannequin.destroy();activeMannequin=null}
  const mqCanvas=$("mqCanvas");
  if(mqCanvas)mqCanvas.hidden=true;
  for(const el of document.querySelectorAll(".cloth-card.is-mq-active")){
    el.classList.remove("is-mq-active");
  }
  const stage=$("stage");
  if(stage)stage.classList.remove("is-mannequin");
  if(!mqSavedState)return;
  const s=mqSavedState;
  mqSavedState=null;
  for(const [id,info] of Object.entries(s.vis)){
    const el=$(id);
    if(el)el.hidden=info.hidden;
  }
  for(const [id,disabled] of Object.entries(s.dis)){
    const el=$(id);
    if(el)el.disabled=disabled;
  }
  const swfStates=$("swfStates");
  if(swfStates){
    for(const el of swfStates.querySelectorAll("button,select")){
      const prev=s.stateDis.get(el);
      if(prev!==undefined)el.disabled=prev;
    }
  }
  const copyBtn=$("swfCopy"),dlBtn=$("swfDownload"),animBtn=$("swfAnim");
  if(copyBtn){copyBtn.onclick=s.copyClick;if(s.copyHtml!=null)copyBtn.innerHTML=s.copyHtml}
  if(dlBtn){
    dlBtn.onclick=s.dlClick;
    if(s.dlHtml!=null)dlBtn.innerHTML=s.dlHtml;
    if(s.dlTitle!=null)dlBtn.title=s.dlTitle;
    if(s.dlAria!=null)dlBtn.setAttribute("aria-label",s.dlAria);
  }
  if(animBtn){
    animBtn.onclick=s.animClick;
    if(s.animHtml!=null)animBtn.innerHTML=s.animHtml;
    if(s.animPressed!=null)animBtn.setAttribute("aria-pressed",s.animPressed);
  }
  const meta=$("swfMeta");
  if(meta){meta.textContent=s.metaText;meta.hidden=s.metaHidden}
}

function enterMannequinMode(){
  if(!mqSavedState){
    const visIds=["swfCanvas","picture","swfZoom","swfExtraBtn","swfExtraPanel","swfDlMenu","swfMenu","swfTransBadge","swfActionBtn"];
    const disIds=["swfRotate","swfAnim","swfShadow","swfCopy","swfDownload"];
    const vis={};
    for(const id of visIds){const el=$(id);if(el)vis[id]={hidden:el.hidden}}
    const dis={};
    for(const id of disIds){const el=$(id);if(el)dis[id]=el.disabled}
    const stateDis=new Map();
    const swfStates=$("swfStates");
    if(swfStates){
      for(const el of swfStates.querySelectorAll("button,select")){
        stateDis.set(el,el.disabled);
        el.disabled=true;
      }
    }
    const copyBtn=$("swfCopy"),dlBtn=$("swfDownload"),animBtn=$("swfAnim"),meta=$("swfMeta");
    mqSavedState={
      vis,dis,stateDis,
      copyClick:copyBtn?copyBtn.onclick:null,
      copyHtml:copyBtn?copyBtn.innerHTML:null,
      dlClick:dlBtn?dlBtn.onclick:null,
      dlHtml:dlBtn?dlBtn.innerHTML:null,
      dlTitle:dlBtn?dlBtn.title:null,
      dlAria:dlBtn?dlBtn.getAttribute("aria-label"):null,
      animClick:animBtn?animBtn.onclick:null,
      animHtml:animBtn?animBtn.innerHTML:null,
      animPressed:animBtn?animBtn.getAttribute("aria-pressed"):null,
      metaText:meta?meta.textContent:"",
      metaHidden:meta?meta.hidden:true
    };
  }
  for(const id of ["swfCanvas","picture","swfZoom","swfExtraBtn","swfExtraPanel","swfDlMenu","swfMenu","swfTransBadge","swfActionBtn"]){
    const el=$(id);if(el)el.hidden=true;
  }
  for(const id of ["swfRotate","swfAnim","swfShadow"]){
    const el=$(id);if(el)el.disabled=true;
  }
  const stage=$("stage"),mqCanvas=$("mqCanvas");
  if(stage)stage.classList.add("is-mannequin");
  if(mqCanvas)mqCanvas.hidden=false;
  const copyBtn=$("swfCopy"),dlBtn=$("swfDownload"),animBtn=$("swfAnim");
  if(animBtn){
    animBtn.onclick=()=>{activeMannequin?.togglePlay?.()};
  }
  if(copyBtn){
    copyBtn.disabled=true;
    copyBtn.onclick=async()=>{
      if(!activeMannequin)return;
      const ok=await activeMannequin.copyPng();
      if(!ok)return;
      try{parent?.toast?.("Görsel kopyalandı")}catch{}
      const prev=copyBtn.innerHTML;
      copyBtn.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg>';
      if(mqCopyTimer)clearTimeout(mqCopyTimer);
      mqCopyTimer=setTimeout(()=>{
        mqCopyTimer=0;
        if(mqSavedState&&copyBtn)copyBtn.innerHTML=prev;
      },1200);
    };
  }
  if(dlBtn){
    dlBtn.disabled=true;
    dlBtn.onclick=()=>{activeMannequin?.downloadPng()};
  }
}

async function renderClothingStrip(item,hotel){
  const box=$("clothingStrip");
  if(!box)return;
  exitMannequinMode();
  const token=++clothingToken;
  if(String(item?.specialtype)!=="23"){
    lastClothingParams="";
    box.hidden=true;
    box.replaceChildren();
    return;
  }
  const rawCp=String(item?.customparams||"").trim();
  lastClothingParams=rawCp;
  const ids=[];
  const seen=new Set();
  for(const part of rawCp.split(",")){
    const t=part.trim();
    if(/^\d+$/.test(t)&&!seen.has(t)){seen.add(t);ids.push(t)}
  }
  if(!ids.length){
    box.hidden=true;
    box.replaceChildren();
    return;
  }
  try{
    const {data,setMap}=await getAvatarData(hotel);
    if(token!==clothingToken)return;
    const hits=[];
    for(const id of ids){
      const hit=setMap.get(id);
      if(hit)hits.push({id,...hit});
    }
    if(!hits.length){
      box.hidden=true;
      box.replaceChildren();
      return;
    }
    const head=document.createElement("div");
    head.className="cloth-head";
    const title=document.createElement("span");
    title.className="cloth-title";
    title.textContent=`İçerdiği kıyafetler (${hits.length})`;
    head.append(title);

    const actions=document.createElement("div");
    actions.className="cloth-actions";

    const mqHost=document.createElement("div");
    mqHost.className="mq-host";
    mqHost.hidden=true;

    const mqBtn=document.createElement("button");
    mqBtn.type="button";
    mqBtn.className="cloth-mq-btn";
    mqBtn.textContent="Mankenle Önizle";
    mqBtn.setAttribute("aria-expanded","false");
    mqBtn.onclick=async()=>{
      if(!mqHost.hidden){
        mqHost.hidden=true;
        mqBtn.setAttribute("aria-expanded","false");
        mqHost.replaceChildren();
        exitMannequinMode();
        return;
      }
      mqHost.hidden=false;
      mqBtn.setAttribute("aria-expanded","true");
      const mod=await loadMannequinPreview();
      if(token!==clothingToken||mqHost.hidden)return;
      if(!mod){mqHost.textContent="Manken önizleme yüklenemedi.";return}
      if(activeMannequin){activeMannequin.destroy();activeMannequin=null}
      enterMannequinMode();
      const meta=$("swfMeta");
      activeMannequin=mod.mount(mqHost,{
        item,
        hotel,
        hits,
        avatarData:data,
        stageCanvas:$("mqCanvas"),
        getEngine:()=>getAvatarEngine(hotel),
        onStatus:txt=>{if(meta){meta.textContent=txt;meta.hidden=false}},
        onReady:ready=>{
          const c=$("swfCopy"),d=$("swfDownload");
          if(c)c.disabled=!ready;
          if(d)d.disabled=!ready;
        },
        onAnimChange:(hasAnim,isPlaying)=>{
          const a=$("swfAnim"),d=$("swfDownload");
          const animMode=Boolean(hasAnim&&isPlaying);
          if(a){
            a.disabled=!hasAnim;
            a.setAttribute("aria-pressed",String(animMode));
            a.title=animMode?"Durdur":"Oynat";
            a.innerHTML=animMode
              ?'<svg viewBox="0 0 24 24" aria-hidden="true"><path class="fill" d="M7 5h4v14H7zm6 0h4v14h-4z"/></svg>'
              :'<svg viewBox="0 0 24 24" aria-hidden="true"><path class="fill" d="M7 5v14l11-7z"/></svg>';
          }
          if(d){
            const span=d.querySelector("span");
            if(span)span.textContent=animMode?"APNG":"PNG";
            const lbl=animMode?"Animasyonlu PNG (APNG) indir":"PNG indir";
            d.title=lbl;
            d.setAttribute("aria-label",lbl);
          }
        },
        onSelectChange:activeIds=>{
          for(const el of strip.children){
            el.classList.toggle("is-mq-active",activeIds.has(el.dataset.setId));
          }
        }
      });
    };
    actions.append(mqBtn);

    const distinctCats=new Map();
    for(const h of hits)if(!distinctCats.has(h.cat))distinctCats.set(h.cat,h.id);
    if(distinctCats.size>1){
      const allWear=[...distinctCats.entries()].map(([c,i])=>`${c}-${i}`).join(",");
      const allLink=document.createElement("a");
      allLink.className="cloth-all";
      allLink.target="_top";
      allLink.href="avatar.html?hotel="+encodeURIComponent(hotel)+"&wear="+encodeURIComponent(allWear);
      allLink.textContent="Hepsini dene ↗";
      actions.append(allLink);
    }
    head.append(actions);

    const strip=document.createElement("div");
    strip.className="cloth-strip";
    strip.addEventListener("scroll",()=>{
      clothScrollUntil=performance.now()+220;
      if(clothTipCard||clothTipTimer||!$("clothPreview")?.hidden)hideClothPreview();
    },{passive:true});
    strip.addEventListener("pointerdown",hideClothPreview,{passive:true});
    for(const h of hits){
      const a=document.createElement("a");
      a.className="cloth-card";
      a.dataset.setId=String(h.id);
      a.target="_top";
      a.href="avatar.html?hotel="+encodeURIComponent(hotel)+"&wear="+encodeURIComponent(h.cat+"-"+h.id);
      a.title="Avatar Editörü'nde dene";
      a.addEventListener("click",e=>{
        if(activeMannequin&&typeof activeMannequin.selectHit==="function"){
          e.preventDefault();
          activeMannequin.selectHit(h);
        }
      });
      const cv=document.createElement("canvas");
      cv.width=56;cv.height=56;
      cv.dataset.ready="0";
      a.addEventListener("pointerenter",e=>{
        if(e.pointerType!=="mouse")return;
        if(performance.now()<clothScrollUntil)return;
        if(a===clothTipCard)return;
        hideClothPreview();
        clothTipCard=a;
        clothTipTimer=setTimeout(()=>{
          if(performance.now()<clothScrollUntil||clothTipCard!==a)return;
          showClothPreview(a,cv,{hotel,cat:h.cat,id:h.id,set:h.set,palette:h.palette});
        },CLOTH_HOVER_DELAY_MS);
      });
      a.addEventListener("pointerleave",e=>{
        if(e.pointerType!=="mouse")return;
        hideClothPreview();
      });
      const meta=document.createElement("span");
      meta.className="cloth-meta";
      const catEl=document.createElement("span");
      catEl.className="cloth-cat";
      catEl.textContent=AVATAR_CAT_LABELS[h.cat]||h.cat;
      const subEl=document.createElement("span");
      subEl.className="cloth-sub";
      subEl.textContent="#"+h.id;
      const g=h.set?.g;
      if(g==="M"||g==="F"){
        const gb=document.createElement("span");
        gb.className="cloth-g";
        gb.textContent=g==="M"?"E":"K";
        subEl.append(gb);
      }
      const cc=!h.set||!h.set.col?0:(Array.isArray(h.set.p)&&h.set.p.some(p=>Number(p[2])===1&&Number(p[3])>=2)?2:1);
      const cb=document.createElement("span");
      cb.className="cloth-c";
      cb.dataset.c=String(cc);
      cb.textContent=String(cc);
      cb.title=cc===0?"Renksiz":cc===1?"1 renkli":"2 renkli";
      subEl.append(cb);
      meta.append(catEl,subEl);
      a.append(cv,meta);
      strip.append(a);
      drawClothingThumb(cv,h.cat,h.id,h.palette).then(ok=>{if(ok)cv.dataset.ready="1"});
    }
    box.replaceChildren(head,mqHost,strip);
    box.hidden=false;
  }catch{
    if(token===clothingToken){box.hidden=true;box.replaceChildren()}
  }
}
