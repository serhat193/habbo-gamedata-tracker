"use strict";
// Only timestamps of failed requests are persisted. Successful images use HTTP caching.
const artwork=(()=>{
  const cdn="https://images.habbo.com/c_images/";
  const pending=new Map(), visible=new Set(), memory=new Map();
  const hour=3600000, day=24*hour;
  const delay=age=>age<day?hour/2:age<3*day?2*hour:age<7*day?6*hour:age<30*day?day:7*day;
  const prefix="gd-art-v2:";
  function failure(url){
    try{return JSON.parse(localStorage.getItem(prefix+url)) || memory.get(url)}
    catch{return memory.get(url)}
  }
  function store(url,data){
    if(data)memory.set(url,data);else memory.delete(url);
    try{
      if(data)localStorage.setItem(prefix+url,JSON.stringify(data));
      else localStorage.removeItem(prefix+url);
    }catch{}
  }
  function attempt(url,force){
    if(pending.has(url))return pending.get(url);
    const past=failure(url);
    if(!force && past?.due>Date.now())return Promise.resolve(null);
    const request=new Promise(resolve=>{
      const image=new Image();
      image.referrerPolicy="no-referrer";
      let done=false;
      function finish(ok){
        if(done)return;
        done=true;
        clearTimeout(timeout);
        if(ok){store(url,null);resolve(image)}
        else{
          const now=Date.now(),first=past?.first||now;
          store(url,{first,last:now,due:now+delay(now-first)});
          resolve(null);
        }
      }
      const timeout=setTimeout(()=>finish(false),15000);
      image.onload=()=>finish(true);
      image.onerror=()=>finish(false);
      image.src=url+((past||force)?"?retry="+Date.now():"");
    }).finally(()=>pending.delete(url));
    pending.set(url,request);
    return request;
  }
  function options(key,item,source){
    if(source==="productdata"&&!item.classname)return [];
    if(source==="furnidata"||source==="productdata"){
      if(!item.classname)return [];
      return ["https://images.habbo.com/dcr/hof_furni/"+encodeURIComponent(item.revision)+"/"+encodeURIComponent(item.classname.replaceAll("*","_"))+"_icon.png"];
    }
    const badge=key.match(/^badge_(?:name|desc)_([A-Za-z0-9_-]+)$/);
    if(badge){
      const ids=[badge[1]];
      if(/^ACH_/.test(ids[0])&&!/\d$/.test(ids[0]))ids.push(ids[0]+"1");
      return ids.flatMap(id=>["png","gif"].map(ext=>cdn+"album1584/"+id+"."+ext));
    }
    const quest=key.match(/^quests\.([\w.-]+)\.(\d+)\.[^.]+$/);
    if(quest)return [cdn+"Quests/"+quest[1]+"_"+quest[2]+".png"];
    return null;
  }
  const paths={
    room:"M3 10 12 3 21 10V21H3ZM9 21V13H15V21",
    deal:"M3 3h9l9 9-9 9-9-9ZM7 7h1v1H7Z",
    text:"M4 5h16M4 10h12M4 15h16M4 20h8",
    box:"M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5M12 12v10M8 4.5l9 5V14",
    missing:"M4 3h16q1 0 1 1v16q0 1-1 1H4q-1 0-1-1V4q0-1 1-1ZM3 17l5-5 4 4 4-5 5 6M8 8h.1",
    retry:"M20 10a8 8 0 1 0-1 7M20 4v6h-6",
    settings:"M4 6h5m4 0h7M4 12h10m4 0h2M4 18h2m4 0h10M9 4v4m6 2v4m-7 2v4"
  };
  function glyph(el,type){
    el.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[type]+'"/></svg>';
  }
  function retry(slot,fallback){
    const missing=slot.urls.slice(0,slot.until);
    const records=missing.map(failure).filter(Boolean);
    const last=Math.max(...records.map(x=>x.last),Date.now()*0);
    slot.due=records.length?Math.min(...records.map(x=>x.due)):Date.now()+hour/2;
    const when=t=>new Date(t).toLocaleString("tr-TR",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"});
    const label=(fallback||"Görsel yüklenemedi")+(last?" · Son kontrol "+when(last):"")+" · Yeniden kontrol et";
    const b=add(slot,"button","",fallback?"retry":"missing");
    glyph(b,fallback?"retry":slot.furniture?"box":"missing");
    b.title=label;
    b.setAttribute("aria-label",label);
    b.onclick=()=>resolve(slot,true);
  }
  async function resolve(slot,force=false){
    if(slot.busy||!slot.isConnected||(!force&&(document.hidden||!visible.has(slot))))return;
    slot.busy=true;
    slot.setAttribute("aria-busy","true");
    try{
      for(let i=0;i<slot.urls.length;i++){
        if(!slot.isConnected||(!force&&(!visible.has(slot)||document.hidden)))return;
        const url=slot.urls[i];
        if(i===slot.until && slot.querySelector("a")){
          slot.querySelector("button")?.remove();
          retry(slot,slot.fallback);
          return;
        }
        const image=await attempt(url,force);
        if(!image)continue;
        slot.replaceChildren();
        const link=add(slot,"a");
        link.href=image.src;
        link.target="_blank";link.rel="noopener noreferrer";
        const copy=image.cloneNode();
        copy.alt=slot.label;
        link.append(copy);
        slot.until=i;
        slot.fallback=i>=2?"1. seviye örneği":"";
        link.title=(slot.fallback||slot.label)+(slot.closest(".furnidata")?" · Mobi ayrıntılarını aç":" · Orijinal görseli aç");
        if(slot.fallback)retry(slot,slot.fallback);
        else{slot.due=Infinity;watch.unobserve(slot);visible.delete(slot)}
        return;
      }
      slot.replaceChildren();
      slot.until=slot.urls.length;
      if(slot.urls[0].startsWith(cdn+"Quests/")){
        glyph(slot,"missing");
        retry(slot,"Göreve özel görsel yüklenemedi");
      }else retry(slot,"");
    }finally{
      slot.busy=false;
      slot.removeAttribute("aria-busy");
    }
  }
  const watch=new IntersectionObserver(entries=>{
    for(const {target,isIntersecting} of entries){
      if(isIntersecting&&target.isConnected){
        visible.add(target);
        if(target.due<=Date.now())resolve(target);
      }else visible.delete(target);
    }
  });
  function poll(){
    if(document.hidden)return;
    for(const slot of visible)if(slot.due<=Date.now())resolve(slot);
  }
  setInterval(poll,60000);
  document.addEventListener("visibilitychange",poll);
  function mount(article,key,obj,source,label){
    const slot=add(article,"div","","art");
    slot.urls=options(key,obj,source);
    slot.furniture=source==="furnidata"||(source==="productdata"&&slot.urls.length>0);
    slot.label=label;
    if(!slot.urls?.length){
      if(source==="productdata")glyph(slot,/roomdeal/i.test(key)?"room":/_bd$/i.test(key)?"deal":"box");
      else glyph(slot,slot.furniture?"box":source==="external_variables"?"settings":"text");
      return;
    }
    slot.due=0;
    watch.observe(slot);
  }
  function release(panel){
    for(const slot of panel.querySelectorAll(".art")){
      watch.unobserve(slot);
      visible.delete(slot);
    }
  }
  return {mount,release,reset(){watch.disconnect();visible.clear()}};
})();
