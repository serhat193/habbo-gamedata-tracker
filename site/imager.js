"use strict";
if(window.top===window) location.replace("./?hotel=TR&source=furnidata");
document.addEventListener("keydown",event=>{
  if(event.key==="Escape") window.frameElement?.closest("dialog")?.close();
});
const $=id=>document.getElementById(id);
let activeSwf=null;
window.addEventListener("pagehide",()=>{activeSwf?.destroy();activeSwf=null;try{if(!parent?.document?.getElementById("detail")?.open)parent?.document?.getElementById("detailIcon")?.replaceChildren()}catch{}});
window.showItem=(item,h,current)=>{
  activeSwf?.destroy();
  activeSwf=null;
  const theme=getComputedStyle(parent.document.documentElement);
  for(const key of ["bg","text","surface","line","soft","accent","track"]){
    const source=({soft:"sub",accent:"blue"})[key]||key;
    const val=theme.getPropertyValue("--"+source);
    if(val)document.documentElement.style.setProperty("--"+key,val);
  }
  document.documentElement.style.colorScheme=theme.colorScheme;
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
  loading.textContent="Görsel yükleniyor…";
  loading.hidden=false;
  image.hidden=true;
  picture.hidden=false;
  stage.classList.remove("iso-fallback");
  if(swfMeta){swfMeta.hidden=true;swfMeta.textContent=""}
  if(swfCanvas)swfCanvas.hidden=true;
  if(swfZoom)swfZoom.hidden=true;
  if(swfTransBadge)swfTransBadge.hidden=true;
  if(swfDlMenu)swfDlMenu.hidden=true;
  if(swfControls)swfControls.hidden=true;
  if(swfMenu)swfMenu.hidden=true;
  image.alt=item.name||item.classname;
  let fallbackUsed=false;
  function showFallback(){
    if(swfCanvas)swfCanvas.hidden=true;
    if(swfZoom)swfZoom.hidden=true;
    if(swfTransBadge)swfTransBadge.hidden=true;
    if(swfDlMenu)swfDlMenu.hidden=true;
    if(swfControls)swfControls.hidden=true;
    if(swfMeta)swfMeta.hidden=true;
    if(swfMenu)swfMenu.hidden=true;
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
        },
        onFallback:()=>{
          if(!fallbackUsed){fallbackUsed=true;showFallback()}
        }
      }
    );
  }else{
    showFallback();
  }
  const box=$("props");
  box.hidden=false;
  const heading=document.createElement("h2");
  heading.textContent=current?"Mobi özellikleri":"Son bilinen özellikler · Güncel kayıt bulunamadı";
  const grid=document.createElement("div");
  grid.className="properties";
  box.replaceChildren(heading,grid);
  const groups=[
    ["Genel bilgiler",{name:"Ad",description:"Açıklama",classname:"Mobi kodu",id:"Mobi ID",revision:"Revizyon",category:"Kategori",furniline:"Koleksiyon",rare:"Nadire"}],
    ["Kullanım",{cansiton:"Oturulabilir",canlayon:"Yatılabilir",canstandon:"Üzerinde durulabilir",canputstuffon:"Üzerine eşya konabilir",tradeable:"Takas edilebilir",recyclable:"Geri dönüştürülebilir",canrelink:"Yeniden bağlanabilir"}],
    ["Satış ve kiralama",{buyout:"Satın alınabilir",offerid:"Teklif ID",bc:"BC",bcofferid:"BC ID",rentbuyout:"Kiralanabilir",rentofferid:"Kira ID"}],
    ["Boyut ve görünüm",{footprint:"Boyut",height:"Yükseklik",defaultdir:"Varsayılan yön",partcolors:"Parça renkleri"}],
    ["Teknik bilgiler",{specialtype:"Özel tür",environment:"Ortam",customparams:"Özel parametreler",adurl:"Reklam bağlantısı",excludeddynamic:"Dinamik Dışı"}]
  ];
  const categories={bed:"Yatak",chair:"Sandalye",credit:"Kredi",divider:"Bölme",floor:"Zemin",floor_pattern:"Zemin deseni",food:"Yiyecek",games:"Oyunlar",gate:"Kapı",landscape:"Manzara",leaderboards:"Sıralama tabloları",lighting:"Aydınlatma",music:"Müzik",other:"Diğer",pets:"Evcil hayvanlar",present:"Hediye",rug:"Halı",shelf:"Raf",sound_fx:"Ses efektleri",table:"Masa",teleport:"Işınlayıcı",tent:"Çadır",trophy:"Kupa",vending_machine:"Otomat",wall_decoration:"Duvar dekorasyonu",wallpaper:"Duvar kâğıdı",window:"Pencere",wired:"Düzenek",wired_effect:"Düzenek efekti",wired_condition:"Düzenek koşulu",wired_trigger:"Düzenek tetikleyicisi"};
  function formatted(key,v){
    if(v==null||v==="")return "—";
    if(typeof v==="boolean")return v?"Evet":"Hayır";
    if(key==="category"&&Object.hasOwn(categories,v))return categories[v];
    if(key==="partcolors"&&Array.isArray(v.color))return v.color.join(", ")||"—";
    return typeof v==="object"?JSON.stringify(v):String(v);
  }
  if("xdim" in item || "ydim" in item){
    const {xdim,ydim,...rest}=item;
    item={...rest,footprint:xdim==null||ydim==null||xdim===""||ydim===""?null:xdim+" × "+ydim+" kare"};
  }
  const remaining=new Set(Object.keys(item));
  for(const [label,fields] of groups){
    if(label==="Teknik bilgiler")for(const k of remaining)if(!Object.hasOwn(fields,k))fields[k]=k;
    const block=document.createElement("div"),title=document.createElement("h3"),dl=document.createElement("dl");
    title.textContent=label;
    block.append(title,dl);
    for(const [key,name] of Object.entries(fields)){
      if(!remaining.delete(key))continue;
      const row=document.createElement("div"),dt=document.createElement("dt"),dd=document.createElement("dd");
      row.className="prop";
      dt.textContent=name;dt.title=key==="footprint"?"xdim × ydim":key;
      dd.textContent=formatted(key,item[key]);
      if(dd.textContent==="—")dd.className="empty";
      row.append(dt,dd);dl.append(row);
    }
    if(dl.childElementCount)grid.append(block);
  }

};
