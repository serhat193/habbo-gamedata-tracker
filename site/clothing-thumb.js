"use strict";
const PALETTE_DEFAULTS={
  "1":["#FFCB98","#6799CC"], // Ten / Yüz (hd)
  "2":["#9A5D2E","#4481E5"], // Saç (hr)
  "3":["#2F8CE9","#FF9211"]  // Kıyafet & Aksesuar
};
const avatarAtlasCache=new Map();
let avatarThumbIndexPromise=null;
let clothScratch=null;

function getAvatarThumbIndex(){
  if(avatarThumbIndexPromise)return avatarThumbIndexPromise;
  avatarThumbIndexPromise=fetch("avatar/thumbs/index.json",{cache:"no-cache"})
    .then(r=>{if(!r.ok)throw Error(r.status);return r.json()})
    .then(idx=>{
      const maps=new Map();
      for(const [cat,arr] of Object.entries(idx.cats||{})){
        const m=new Map();
        for(const row of arr)m.set(String(row[0]),row.slice(1));
        maps.set(cat,m);
      }
      return {cell:idx.cell||56,cols:idx.cols||16,v:idx.v||"",maps};
    })
    .catch(err=>{avatarThumbIndexPromise=null;throw err});
  return avatarThumbIndexPromise;
}

function getAvatarAtlas(cat,v){
  const key=cat+"?"+v;
  if(avatarAtlasCache.has(key))return avatarAtlasCache.get(key);
  const p=new Promise((resolve,reject)=>{
    const img=new Image();
    img.onload=()=>resolve(img);
    img.onerror=reject;
    img.src="avatar/thumbs/"+encodeURIComponent(cat)+".webp"+(v?"?v="+encodeURIComponent(v):"");
  }).catch(err=>{avatarAtlasCache.delete(key);throw err});
  avatarAtlasCache.set(key,p);
  return p;
}

async function drawClothingThumb(canvas,cat,setId,palette){
  try{
    const idx=await getAvatarThumbIndex();
    const pairs=idx.maps.get(cat)?.get(String(setId));
    if(!pairs||!pairs.length)return;
    const atlas=await getAvatarAtlas(cat,idx.v);
    const cell=idx.cell,cols=idx.cols;
    const [hex1,hex2]=PALETTE_DEFAULTS[palette]||PALETTE_DEFAULTS["3"];
    canvas.width=cell;canvas.height=cell;
    const ctx=canvas.getContext("2d");
    if(!ctx)return;
    ctx.clearRect(0,0,cell,cell);
    ctx.imageSmoothingEnabled=false;
    for(let i=0;i+1<pairs.length;i+=2){
      const slot=pairs[i],ch=pairs[i+1];
      const sx=(slot%cols)*cell,sy=Math.floor(slot/cols)*cell;
      if(ch===0){
        ctx.drawImage(atlas,sx,sy,cell,cell,0,0,cell,cell);
      }else{
        if(!clothScratch){clothScratch=document.createElement("canvas");clothScratch.width=cell;clothScratch.height=cell}
        const sctx=clothScratch.getContext("2d");
        sctx.globalCompositeOperation="source-over";
        sctx.clearRect(0,0,cell,cell);
        sctx.drawImage(atlas,sx,sy,cell,cell,0,0,cell,cell);
        sctx.globalCompositeOperation="multiply";
        sctx.fillStyle=ch===2?hex2:hex1;
        sctx.fillRect(0,0,cell,cell);
        sctx.globalCompositeOperation="destination-in";
        sctx.drawImage(atlas,sx,sy,cell,cell,0,0,cell,cell);
        sctx.globalCompositeOperation="source-over";
        ctx.drawImage(clothScratch,0,0);
      }
    }
    return true;
  }catch{return false}
}
