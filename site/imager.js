"use strict";
if(window.top===window) location.replace("./?hotel=TR&source=furnidata");
document.addEventListener("keydown",event=>{
  if(event.key==="Escape") window.frameElement?.closest("dialog")?.close();
});
const $=id=>document.getElementById(id);
window.showItem=(item,h,current)=>{
  const theme=getComputedStyle(parent.document.documentElement);
  for(const key of ["bg","text","surface","line","soft","accent"]){
    const source=({soft:"sub",accent:"blue"})[key]||key;
    document.documentElement.style.setProperty("--"+key,theme.getPropertyValue("--"+source));
  }
  document.documentElement.style.colorScheme=theme.colorScheme;
  const image=$("image");
  const url="https://www.habboassets.com/imaging/furniture/"+encodeURIComponent(item.classname)+".png";
  $("picture").oncontextmenu=$("picture").ondragstart=event=>event.preventDefault();
  image.alt=item.name||item.classname;
  image.onload=()=>{
    $("loading").hidden=true;
    image.hidden=false;
  };
  image.onerror=()=>{$("loading").textContent="Mobi görseli yüklenemedi."};
  image.src=url;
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
