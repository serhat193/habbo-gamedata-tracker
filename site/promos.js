"use strict";
const promoSchedule=(()=>{
  const board=document.getElementById("promoBoard"),grid=document.getElementById("promoGrid");
  const status=document.getElementById("promoStatus");
  const dates=new Intl.DateTimeFormat("tr-TR",{timeZone:"Europe/Istanbul",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit"});
  const locations=["Sol üst","Sağ üst","Sol alt","Sağ alt"];
  const cache=new Map();
  let hotel="",timer,session=0,request;
  board.open=localStorage.getItem("promoClosed")!=="1";
  function node(parent,tag,text,cls){
    const el=document.createElement(tag);
    if(cls)el.className=cls;
    if(text)el.textContent=text;
    parent.append(el);return el;
  }
  let pinned=null,hoverTimer,leaveTimer,origin;
  const popup=node(document.body,"div","","promoPopup");
  popup.hidden=true;
  function dismiss(){
    clearTimeout(hoverTimer);clearTimeout(leaveTimer);
    popup.hidden=true;
    if(pinned){pinned.setAttribute("aria-pressed","false")}
    pinned=origin=null;
  }
  function preview(box,row){
    box.replaceChildren();
    if(row.image){
      const link=node(box,"a");
      link.href=row.image;link.target="_blank";link.rel="noopener noreferrer";
      link.title="Görseli yeni sekmede aç";
      const img=node(link,"img");
      img.alt=row.title;img.decoding="async";img.referrerPolicy="no-referrer";
      img.onerror=()=>link.remove();img.src=row.image;
    }
    const copy=node(box,"div");
    node(copy,"strong",row.title);
    if(row.body)node(copy,"p",row.body.replaceAll("\\n","\n"));
    node(copy,"small",dates.format(row.at)+" TSİ · "+row.code);
  }
  function place(){
    if(!origin||popup.hidden)return;
    const r=origin.getBoundingClientRect(),w=popup.offsetWidth,h=popup.offsetHeight;
    popup.style.left=Math.max(10,Math.min(innerWidth-w-10,r.left+45))+"px";
    popup.style.top=Math.max(8,Math.min(innerHeight-h-8,r.bottom+h+10<innerHeight?r.bottom+5:r.top-h-5))+"px";
  }
  function leave(){
    clearTimeout(hoverTimer);clearTimeout(leaveTimer);
    if(!pinned)leaveTimer=setTimeout(dismiss,160);
  }
  popup.onpointerenter=()=>clearTimeout(leaveTimer);
  popup.onpointerleave=leave;
  document.addEventListener("pointerdown",e=>{
    if(!popup.contains(e.target)&&!e.target.closest(".promoRow")&&(!popup.hidden||!grid.contains(e.target)))dismiss();
  });
  document.addEventListener("keydown",e=>{if(e.key==="Escape")dismiss()});
  window.addEventListener("scroll",()=>{if(!popup.hidden)dismiss()},{passive:true});
  window.addEventListener("resize",place);
  function bind(line,row){
    line.setAttribute("aria-pressed","false");
    function show(){
      origin=line;preview(popup,row);
      const close=node(popup,"button","×","promoDismiss");
      close.setAttribute("aria-label","Kapat");close.onclick=dismiss;
      popup.hidden=false;place();
    }
    line.onclick=()=>{
      const same=pinned===line;
      dismiss();
      if(same)return
      pinned=line;line.setAttribute("aria-pressed","true");show();
    };
    line.onpointerenter=e=>{
      if(e.pointerType==="touch"||pinned)return;
      clearTimeout(leaveTimer);clearTimeout(hoverTimer);
      hoverTimer=setTimeout(show,100);
    };
    line.onpointerleave=leave;
  }
  function paint(data){
    const now=Date.now();
    status.textContent=hotel+" · TSİ"+(data.live?"":" · Son kayıt");
    const fragment=document.createDocumentFragment();
    for(const [key,rows] of Object.entries(data.slots)){
      const panel=node(fragment,"div","","promoPanel");
      const head=node(panel,"div","","promoHeading");
      node(head,"b","Slot "+key);node(head,"span",locations[Number(key)-2]);
      const active=rows.findLastIndex(row=>row.at<=now);
      const next=rows[active+1];
      if(next){
        const minutes=Math.ceil((next.at-now)/60000);
        const remaining=[Math.floor(minutes/1440)+" gün",Math.floor(minutes/60)%24+" sa",minutes%60+" dk"].filter(x=>!x.startsWith("0 ")).join(" ");
        node(head,"small","Sonraki · "+remaining);
      }
      if(!rows.length)node(panel,"p","Planlanmış içerik yok.");
      rows.forEach((row,i)=>{
        const current=i===active;
        const line=node(panel,"button","",current?"promoRow now":"promoRow");
        if(current)line.setAttribute("aria-current","time");
        const time=node(line,"time",dates.format(row.at).replace(",",""));
        time.dateTime=new Date(row.at).toISOString();
        const copy=node(line,"span","","promoCopy");
        node(copy,"span",row.title);
        if(row.title!==row.code)node(copy,"code",row.code);
        if(row.image)node(line,"span","", "promoImageMark").innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.5"/><path d="m4 18 5-4 3 2 4-5 5 6"/></svg>';
        bind(line,row);
      });
    }
    grid.replaceChildren(fragment);
  }
  async function update(){
    clearTimeout(timer);
    if(!hotel||document.hidden||!board.open)return;
    const token=++session;
    let entry=cache.get(hotel);
    if(!entry||Date.now()-entry.time>=300000){
      request?.abort();
      request=new AbortController();
      try{
        const res=await fetch("promos-"+encodeURIComponent(hotel)+".json",{signal:request.signal});
        if(!res.ok)throw Error();
        const data=await res.json();
        if(token!==session)return;
        entry={data,time:Date.now()};cache.set(hotel,entry);
      }catch{
        if(token!==session)return;
        if(!entry)status.textContent="Takvim alınamadı";
        else entry.data.live=false;
      }
    }
    if(entry&&!pinned&&!origin)paint(entry.data);
    timer=setTimeout(update,60030-Date.now()%60000);
  }
  board.ontoggle=()=>{
    dismiss();
    localStorage.setItem("promoClosed",board.open?"0":"1");
    update();
  };
  document.addEventListener("visibilitychange",update);
  return (source,h)=>{
    const selected=source==="external_variables"?h:"";
    if(selected===hotel)return;
    dismiss();
    session++;request?.abort();hotel=selected;
    document.getElementById("lobbyLink").href="lobby.html?hotel="+encodeURIComponent(h);
    board.hidden=!hotel;
    grid.replaceChildren();status.textContent=hotel+" · TSİ";
    update();
  };
})();
