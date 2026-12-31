  const categories={bed:"Yatak",chair:"Sandalye",credit:"Kredi",divider:"Bölme",floor:"Zemin",floor_pattern:"Zemin deseni",food:"Yiyecek",games:"Oyunlar",gate:"Kapı",landscape:"Manzara",leaderboards:"Sıralama tabloları",lighting:"Aydınlatma",music:"Müzik",other:"Diğer",pets:"Evcil hayvanlar",present:"Hediye",rug:"Halı",shelf:"Raf",sound_fx:"Ses efektleri",table:"Masa",teleport:"Işınlayıcı",tent:"Çadır",trophy:"Kupa",vending_machine:"Otomat",wall_decoration:"Duvar dekorasyonu",wallpaper:"Duvar kâğıdı",window:"Pencere",wired:"Düzenek",wired_effect:"Düzenek efekti",wired_condition:"Düzenek koşulu",wired_trigger:"Düzenek tetikleyicisi"};
const specialTypes={'1':'Diğer','2':'Duvar Kağıdı','3':'Zemin Deseni','4':'Manzara','5':'Yapışkan Kağıt','6':'Poster','7':'Trax Paketi','8':'Kaset','9':'Hediye Kutusu','10':'Mobi-Matik Kutusu','11':'Kupa','12':'Kredi Mobisi','13':'At Yele Boyası','14':'Yele Stili','15':'At Vücut Boyası','16':'Eyer','17':'Grup Mobisi','18':'Snowstorm','19':'Canavar Bitki Tohumu','20':'Bitki Canlandırma İksiri','21':'Bitki Tozlaştırma İksiri','22':'Bitki Gübresi','23':'Kıyafet','24':'Mobi Sandığı','25':'Kredi Sandığı'};
const $=id=>document.getElementById(id),el=(p,t,v='',c='')=>{let a=document.createElement(t);a.textContent=v;a.className=c;p.append(a);return a}
const btn=(p,t,fn)=>{let b=el(p,'button',t);b.onclick=fn;return b}
function select(p,map,v,fn,label){let a=el(p,'select');a.ariaLabel=label;for(let [k,t] of Object.entries(map))a.add(new Option(t,k));a.value=v;a.onchange=()=>fn(a.value);return a}
const fields={
'Genel bilgiler':{type:'Tür',category:'Kategori',furniline:'Koleksiyon',environment:'Ortam',specialtype:'Özel tür',id:'Mobi ID',revision:'Revizyon',rare:'Nadire'},
'Kullanım':{cansiton:'Oturulabilir',canlayon:'Yatılabilir',canstandon:'Üzerinde durulabilir',canputstuffon:'Üzerine eşya konabilir',tradeable:'Takas edilebilir',recyclable:'Geri dönüştürülebilir',canrelink:'Yeniden bağlanabilir'},
'Satış ve kiralama':{buyout:'Satın alınabilir',offerid:'Teklif ID',bc:'BC',bcofferid:'BC ID',rentbuyout:'Kiralanabilir',rentofferid:'Kira ID'},
'Boyut ve görünüm':{size:'Boyut',xdim:'En',ydim:'Boy',area:'Alan',height:'Yükseklik',defaultdir:'Varsayılan yön',dircount:'Yön sayısı',dirs:'Yön ID',colors:'Parça renk sayısı'},
'Durumlar ve animasyon':{statecount:'Durum sayısı',maxstate:'En yüksek state ID',states:'State ID',hastransition:'Geçiş animasyonu',animated:'Animasyonlu',idleanimated:'Sabit animasyonlu',maxframes:'Maks. kare sayısı'},
'Katmanlar ve efektler':{layercount:'Katman sayısı',tags:'Katman etiketi',hasshadow:'Gölge katmanı',hasglow:'Işık katmanı',hasalpha:'Yarı saydam katman',hascolor:'Renklendirilebilir katman'},
'Teknik bilgiler':{logic:'Mantık',kind:'Parametre biçimi',parts:'Parametre sayısı',customparams:'Parametre içeriği',crafting:'Üretim masası',swfkb:'SWF boyutu (KB)',excludeddynamic:'Dinamik dışı'}}
const names=Object.assign({name:'Ad',classname:'Mobi kodu'},...Object.values(fields))
const multiFacets=['states','dirs','tags']
const multiList=(r,k)=>k==='states'?r.stateList:k==='dirs'?r.dirList:r.tagList
const facets=['type','category','furniline','environment','specialtype','size','dirs','states','tags','logic','kind'],bools='rare cansiton canlayon canstandon canputstuffon tradeable recyclable canrelink buyout bc rentbuyout crafting excludeddynamic hastransition animated idleanimated hasshadow hasglow hasalpha hascolor'.split(' ')
const sortKeys=Object.keys(names).filter(k=>![...facets,...bools,'customparams'].includes(k))
const words={...categories,dimmer:'Işık ayarı',extras:'Ekstralar',fortuna:'Fortuna',roller:'Silindir',wired_add_on:'Düzenek eklentisi',room:'Yer mobisi',wall:'Duvar mobisi','∅':'Tanımsız'}
const ops={all:'Tümü',eq:'Eşit',ne:'Eşit değil',gt:'Büyük',ge:'Büyük eşit',lt:'Küçük',le:'Küçük eşit',range:'Arasında',has:'Değeri var',empty:'Değeri yok'}
const flags={all:'Tümü',yes:'Evet',no:'Hayır',nil:'Tanımsız'},custom={all:'Tümü',in:'İçeriyor',out:'İçermiyor',has:'Dolu',empty:'Boş'}
const tr=new Intl.Collator('tr',{numeric:true,sensitivity:'base'}),fmt=x=>x.toLocaleString('tr-TR'),norm=s=>{const t=String(s??'').toLowerCase();return /[^\x00-\x7f]/.test(t)?t.replaceAll('ı','i').normalize('NFD').replace(/\p{M}/gu,''):t}
let q=new URLSearchParams(location.search),f={},sort=[['id','desc']],page=1,grid=true,rotate=false,rows=[],refs={},boolRefs={},matched=[],seq=0
try{let s=JSON.parse(q.get('state'));if(s){f=s.f;sort=s.sort;page=s.page;grid=s.grid;rotate=s.rotate;$('search').value=s.search;$('size').dataset.value=s.limit}}catch{}
if(['TR','COM','Sandbox'].includes(q.get('hotel')))$('hotel').value=q.get('hotel')
function syncNavLinks(){
 const qs='?'+new URLSearchParams({hotel:$('hotel').value})
 $('homeLink').href='index.html'+qs
 $('brandLink').href='index.html'+qs
 $('textsLink').href='texts.html'+qs
 syncNav($('hotel').value)
}
syncNavLinks()
$('size').replaceChildren();for(let n of [25,30,50,60,100])$('size').add(new Option(n+' / sayfa',n))
const defaultLimit=()=>innerWidth<=680?30:grid?60:50
$('size').value=$('size').dataset.value||defaultLimit()
function url(){let state={f,sort,page,grid,rotate,search:$('search').value,limit:$('size').value};history.replaceState(null,'','?'+new URLSearchParams({hotel:$('hotel').value,state:JSON.stringify(state)}))}
const val=(r,k)=>r[k]??'∅',label=(k,x)=>k==='specialtype'?(x==='∅'?'Tanımsız':specialTypes[x]||x):['category','type'].includes(k)?words[x]||x:x==='∅'?'Tanımsız':x
let selected={}
function test(r,k){
 let a=f[k],v=r[k]
 if(multiFacets.includes(k)){
  const list=multiList(r,k),{inc,exc}=selected[k]
  if(inc.size&&!list.some(x=>inc.has(x)))return false
  if(exc.size&&list.some(x=>exc.has(x)))return false
  return true
 }
 if(facets.includes(k)){
  const {inc,exc}=selected[k],sv=val(r,k),alt=k==='size'&&rotate?r.ydim+' × '+r.xdim:null
  if(inc.size&&!inc.has(sv)&&!(alt&&inc.has(alt)))return false
  if(exc.size&&(exc.has(sv)||(alt&&exc.has(alt))))return false
  return true
 }
 if(bools.includes(k))return a==='nil'?v==null:v===(a==='yes')
 let [op,b,c]=a,empty=v==null||v===''||(k.endsWith('offerid')&&v===-1)
 if(op==='has'||op==='empty')return empty===(op==='empty')
 if(b===''||b==null)return true
 if(k==='customparams')return !empty&&r.tokens.includes(b.trim())===(op==='in')
 if(v==null)return false
 let n=Number(b)
 switch(op){case'eq':return v===n;case'ne':return v!==n;case'gt':return v>n;case'ge':return v>=n;case'lt':return v<n;case'le':return v<=n;case'range':return v>=n&&(c===''||v<=Number(c))}
}
function change(k,v){if(v==='all'||v?.[0]==='all'||!v?.length)delete f[k];else f[k]=v;refresh()}
function removeFilter(k,onlyEx){
 const field=document.querySelector('.field[data-key="'+k+'"]')
 if(facets.includes(k)){
  if(onlyEx===true||onlyEx===false){
   const next=(f[k]||[]).filter(v=>onlyEx?!v.startsWith('!'):v.startsWith('!'))
   for(const {x,a} of refs[k].items){
    const st=next.includes(x)?'in':next.includes('!'+x)?'ex':''
    a.dataset.state=st;a.checked=st==='in';a.indeterminate=st==='ex'
   }
   change(k,next)
   return
  }
  for(const {a} of refs[k].items){a.dataset.state='';a.checked=false;a.indeterminate=false}
  delete f[k]
  refresh()
 }else if(bools.includes(k)){
  field.querySelector('.choices button').click()
 }else{
  const op=field.querySelector('select')
  op.value='all'
  op.onchange()
 }
}
const GROUP_ICONS={'Genel bilgiler':'info','Kullanım':'hand','Satış ve kiralama':'coins','Boyut ve görünüm':'ruler','Durumlar ve animasyon':'layers','Katmanlar ve efektler':'sparkles','Teknik bilgiler':'code'}
function build(){
 let root=$('filters'),opened=[...root.children].filter(x=>x.open).map(x=>x.dataset.title)
 root.replaceChildren();refs={};boolRefs={}
 for(let [title,g] of Object.entries(fields)){
 let d=el(root,'details');d.dataset.title=title;d.open=opened.includes(title)||Object.keys(g).some(k=>f[k])
 d.ontoggle=()=>{if(d.open&&d.isConnected&&!loading)for(const bk of Object.keys(g))if(bools.includes(bk))updateBoolCounts(bk)}
 let sum=el(d,'summary');if(GROUP_ICONS[title])sum.insertAdjacentHTML('beforeend',icon(GROUP_ICONS[title]));el(sum,'span',title)
 for(let [k,t] of Object.entries(g)){
 let field=el(d,'div','','field');field.dataset.key=k
 if(facets.includes(k)){
 let sub=el(field,'details'),sum=el(sub,'summary',t);sub.open=!!f[k]
 let values=[...new Set(multiFacets.includes(k)?rows.flatMap(r=>multiList(r,k)):rows.map(r=>val(r,k)))].sort((a,b)=>(k==='states'||k==='dirs')?(a==='∅'?1:b==='∅'?-1:Number(a)-Number(b)):tr.compare(label(k,a),label(k,b)))
 let input=el(sub,'input');input.placeholder=t+' ara';input.style.width='100%';input.hidden=values.length<9
 let box=el(sub,'div','','opts');refs[k]={sum,items:[]};sub.ontoggle=()=>{if(sub.open&&sub.isConnected&&!loading)updateCounts(k)}
 for(let x of values){
  let l=el(box,'label'),a=el(l,'input');a.type='checkbox'
  const initSt=f[k]?.includes(x)?'in':f[k]?.includes('!'+x)?'ex':''
  a.dataset.state=initSt;a.checked=initSt==='in';a.indeterminate=initSt==='ex'
  l.title='Sol tık: Dahil (✓) · Sağ tık: Hariç (✕)'
  el(l,'span',label(k,x));let num=el(l,'small')
  refs[k].items.push({x,a,num,l})
  const setFacetState=next=>{
   a.dataset.state=next;a.checked=next==='in';a.indeterminate=next==='ex'
   const base=(f[k]||[]).filter(y=>y!==x&&y!=='!'+x)
   if(next==='in')base.push(x)
   else if(next==='ex')base.push('!'+x)
   change(k,base)
  }
  a.onclick=()=>{
   const cur=a.dataset.state||''
   setFacetState(cur==='in'?'':'in')
  }
  l.oncontextmenu=e=>{
   e.preventDefault()
   const cur=a.dataset.state||''
   if(a.disabled&&cur!=='ex')return
   setFacetState(cur==='ex'?'':'ex')
  }
 }
 input.oninput=()=>{for(let {x,l} of refs[k].items)l.hidden=!norm(label(k,x)+' '+x).includes(norm(input.value))}
 if(k==='size'){let l=el(sub,'label','','check'),a=el(l,'input');a.type='checkbox';a.checked=rotate;a.onchange=()=>{rotate=a.checked;refresh()};el(l,'span','Döndürülmüş boyutları dahil et')}
 }else if(bools.includes(k)){
 el(field,'span',t);let box=el(field,'div','','choices')
 boolRefs[k]={group:d,buttons:[]}
 for(let [v,name] of Object.entries(flags)){if(v==='nil'&&!rows.some(r=>r[k]==null))continue
 let b=btn(box,name,()=>{change(k,v);for(let z of box.children)z.ariaPressed=String(z===b);box.style.setProperty('--i',Array.from(box.children).indexOf(b))})
 b.ariaPressed=String(v===(f[k]||'all'));if(b.ariaPressed==='true')box.style.setProperty('--i',box.children.length-1);b.disabled=v!=='all'&&!rows.some(r=>v==='nil'?r[k]==null:r[k]===(v==='yes'))
 boolRefs[k].buttons.push({v,b})}
 }else{
 el(field,'span',t);let box=el(field,'div'),op=select(box,k==='customparams'?custom:ops,f[k]?.[0]||'all',()=>{renderInputs();update()},t)
 let inputs=[]
 function update(){change(k,[op.value,...inputs.map(i=>i.value)])}
 function renderInputs(){inputs.forEach(i=>i.remove());inputs=[]
 if(['has','empty','all'].includes(op.value))return
 for(let i=1;i<=(op.value==='range'?2:1);i++){let a=el(box,'input');inputs.push(a);a.type=k==='customparams'?'text':'number';a.step='any';a.placeholder=op.value==='range'?(i===1?'Min':'Maks'):'Değer';a.ariaLabel=t+' '+a.placeholder;a.value=f[k]?.[i]??'';a.oninput=()=>{if(op.value==='all')return;f[k]=[op.value,...inputs.map(i=>i.value)];clearTimeout(timer);timer=setTimeout(()=>refresh(),125)}}}
 renderInputs()
 }
 }
 }
 $('find').oninput()
}
$('find').oninput=()=>{let x=norm($('find').value);for(let d of $('filters').children){let any=false;for(let a of d.querySelectorAll('.field')){let k=a.dataset.key;a.hidden=!norm(names[k]+' '+k+' '+d.dataset.title).includes(x);if(!a.hidden)any=true}d.hidden=!any;if(x&&any)d.open=true}}
function updateCounts(k,extras){
 const counts=new Map()
 const count=r=>{
  if(multiFacets.includes(k)){for(const v of multiList(r,k))counts.set(v,(counts.get(v)||0)+1)}
  else{let v=val(r,k);counts.set(v,(counts.get(v)||0)+1)}
 }
 matched.forEach(count)
 if(extras)extras.forEach(count)
 else if(f[k]){
  const keys=Object.keys(f).filter(y=>y!==k)
  for(const r of rows)if(!test(r,k)&&matchSearch(r,activeSearch)&&keys.every(y=>test(r,y)))count(r)
 }
 for(let {x,a,num} of refs[k].items){
  let n=counts.get(x)||0
  if(k==='size'&&rotate){let y=x.split(' × ').reverse().join(' × ');if(x!==y)n+=counts.get(y)||0}
  if(num.textContent!==fmt(n))num.textContent=fmt(n)
  a.disabled=!n&&!a.dataset.state
 }
 // Partition the original order, so clearing filters always restores it.
 const items=refs[k].items
 if(!items.length)return
 const box=items[0].l.parentElement
 const enabled=[],disabled=[]
 for(const {a,l} of items)(a.disabled?disabled:enabled).push(l)
 const ordered=enabled.concat(disabled)
 if(ordered.some((label,i)=>box.children[i]!==label)){
  box.append(...ordered)
  box.scrollTop=0
 }
}
function updateBoolCounts(k,extras){
 const ref=boolRefs[k]
 if(!ref)return
 let hasYes=false,hasNo=false,hasNil=false
 const mark=r=>{
  const v=r[k]
  if(v===true)hasYes=true
  else if(v===false)hasNo=true
  else if(v==null)hasNil=true
 }
 matched.forEach(mark)
 if(extras)extras.forEach(mark)
 else if(f[k]){
  const keys=Object.keys(f).filter(y=>y!==k)
  for(const r of rows)if(!test(r,k)&&matchSearch(r,activeSearch)&&keys.every(y=>test(r,y)))mark(r)
 }
 for(const {v,b} of ref.buttons){
  if(v==='all'){b.disabled=false;continue}
  const has=v==='yes'?hasYes:v==='no'?hasNo:hasNil
  b.disabled=!has&&b.ariaPressed!=='true'
 }
}
const escRe=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
function compilePattern(raw){
 let s=String(raw||''),field=null
 const fm=/^(kod|code|ad|name|id):(.+)$/i.exec(s)
 if(fm){
  const fk=fm[1].toLowerCase()
  field=fk==='kod'||fk==='code'?'code':fk==='ad'||fk==='name'?'name':'id'
  s=fm[2]
 }
 s=norm(s)
 if(!s)return null
 let ancStart=false,ancEnd=false
 if(s.startsWith('^')&&s.length>1){ancStart=true;s=s.slice(1)}
 if(s.endsWith('$')&&s.length>1){ancEnd=true;s=s.slice(0,-1)}
 const hasWild=/[#%]/.test(s)||(s.includes('?')&&s.length>1)
 if(hasWild||ancStart||ancEnd){
  let body=''
  for(const ch of s){
   if(ch==='#')body+='\\d'
   else if(ch==='?'&&s.length>1)body+='.'
   else if(ch==='%')body+='.*'
   else body+=escRe(ch)
  }
  const rx=new RegExp((ancStart?'^':'')+body+(ancEnd?'$':''))
  return {rx,val:s.replace(/[#%?]/g,''),exact:false,wild:true,field,anchored:ancStart||ancEnd}
 }
 return {val:s,exact:false,wild:false,field,anchored:false}
}
function parseSearch(raw){
 const trimmed=String(raw??'').trim()
 if(!trimmed)return null
 const parts=[];let cur='',inQ=false
 for(let i=0;i<trimmed.length;i++){
  const ch=trimmed[i]
  if(ch==='"'){
   if(inQ){inQ=false;cur+=ch}
   else if(trimmed.indexOf('"',i+1)!==-1){inQ=true;cur+=ch}
   else cur+=ch
   continue
  }
  if(!inQ&&ch==='|'){parts.push(cur);cur='';continue}
  if(!inQ&&trimmed.startsWith(' OR ',i)){parts.push(cur);cur='';i+=3;continue}
  cur+=ch
 }
 parts.push(cur)
 const branches=[],allPos=[]
 const re=/(-?)"([^"]+)"|(\S+)/g
 for(const part of parts){
  const pos=[],neg=[]
  re.lastIndex=0
  let m
  while((m=re.exec(part))){
   if(m[2]!=null){
    const val=norm(m[2]).trim()
    if(!val)continue
    const rx=new RegExp('(?:^|[^a-z0-9])'+escRe(val)+'(?:[^a-z0-9]|$)')
    if(m[1]==='-')neg.push({rx,val,exact:true,field:null})
    else{pos.push({rx,val,exact:true,field:null});allPos.push(val)}
   }else{
    const tok=m[3]
    if(tok.startsWith('-')&&tok.length>1){
     const p=compilePattern(tok.slice(1))
     if(p)neg.push(p)
    }else{
     const p=compilePattern(tok)
     if(p){pos.push(p);if(p.val)allPos.push(p.val)}
    }
   }
  }
  if(pos.length||neg.length)branches.push({pos,neg})
 }
 if(!branches.length)return null
 return {rawNorm:norm(trimmed),branches,allPos}
}
function testTerm(r,t){
 if(t.field==='code')return t.rx?t.rx.test(r.codeNorm):r.codeNorm.includes(t.val)
 if(t.field==='name')return t.rx?t.rx.test(r.nameNorm):r.nameNorm.includes(t.val)
 if(t.field==='id'){const s=String(r.id);return t.rx?t.rx.test(s):s.includes(t.val)}
 if(t.anchored)return t.rx.test(r.codeNorm)||t.rx.test(r.nameNorm)
 if(t.rx)return t.rx.test(r.query)
 return r.query.includes(t.val)
}
function matchSearch(r,parsed){
 if(!parsed)return true
 return parsed.branches.some(b=>{
  for(const p of b.pos)if(!testTerm(r,p))return false
  for(const n of b.neg)if(testTerm(r,n))return false
  return true
 })
}
function searchScore(r,parsed){
 const raw=parsed.rawNorm
 if(r.nameNorm===raw||r.codeNorm===raw||String(r.id)===raw)return 0
 for(const t of parsed.allPos){
  if(r.nameNorm===t||r.nameNorm.startsWith(t+' '))return 1
 }
 for(const t of parsed.allPos){
  const rx=new RegExp('(?:^|[^a-z0-9])'+escRe(t)+'(?:[^a-z0-9]|$)')
  if(rx.test(r.nameNorm)||rx.test(r.codeNorm))return 2
 }
 for(const t of parsed.allPos){
  if(r.nameNorm.startsWith(t))return 3
 }
 return 4
}
let activeSearch=null
function refresh(reset=true,deferShow=false){
 if(loading)return
 clearTimeout(timer)
 if(reset)page=1
 activeSearch=parseSearch($('search').value)
 const keys=Object.keys(f)
 selected=Object.fromEntries(facets.filter(k=>f[k]).map(k=>{
  const inc=new Set(),exc=new Set()
  for(const x of f[k])if(typeof x==='string'&&x.startsWith('!'))exc.add(x.slice(1));else inc.add(x)
  return [k,{inc,exc}]
 }))
 const open=facets.filter(k=>refs[k].sum.parentElement.open)
 const openBools=bools.filter(k=>boolRefs[k]?.group.open)
 const extra=Object.fromEntries([...open,...openBools].map(k=>[k,[]]))
 matched=[]
 scan:for(const r of rows){
  if(activeSearch&&!matchSearch(r,activeSearch))continue
  let miss
  for(const k of keys)if(!test(r,k)){
   if(miss||!extra[k])continue scan
   miss=k
  }
  if(miss)extra[miss].push(r)
  else matched.push(r)
 }
 for(let k of facets){
 refs[k].sum.textContent=names[k]+(f[k]?' · '+f[k].length:'')
 if(open.includes(k))updateCounts(k,extra[k])
 }
 for(let k of openBools)updateBoolCounts(k,extra[k])
 for(let d of $('filters').children){let n=Object.keys(fields[d.dataset.title]).filter(k=>f[k]).length;let sp=d.firstChild.querySelector('span');if(sp)sp.textContent=d.dataset.title+(n?' · '+n:'')}
 $('chips').replaceChildren()
 for(let k of keys){
 let v=f[k]
 if(facets.includes(k)){
  const inc=v.filter(x=>!(typeof x==='string'&&x.startsWith('!')))
  const exc=v.filter(x=>typeof x==='string'&&x.startsWith('!'))
  if(inc.length)btn($('chips'),names[k]+' · '+inc.map(x=>label(k,x)).join(', ')+'  ×',()=>removeFilter(k,false))
  if(exc.length){const b=btn($('chips'),names[k]+' · ≠ '+exc.map(x=>label(k,x.slice(1))).join(', ')+'  ×',()=>removeFilter(k,true));b.className='chip-ex'}
 }else{
  let text=bools.includes(k)?flags[v]:[(k==='customparams'?custom:ops)[v[0]],...v.slice(1)].join(' ')
  btn($('chips'),names[k]+' · '+text+'  ×',()=>removeFilter(k))
 }
 }
 let mobSpan=$('mobile').querySelector('span');if(mobSpan)mobSpan.textContent='Filtreler'+(keys.length?' · '+keys.length:'');else $('mobile').textContent='Filtreler'+(keys.length?' · '+keys.length:'')
 $('apply').textContent=fmt(matched.length)+' mobiyi göster'
 if(!deferShow)$('count').textContent=fmt(matched.length)+' mobi'
 order(reset,deferShow)
}
function renderSortLabel(){
 $('sortBtn').replaceChildren()
 $('sortBtn').insertAdjacentHTML('beforeend',icon('arrow-up-down'))
 el($('sortBtn'),'span',names[sort[0][0]]+(sort[0][1]==='asc'?' ↑':' ↓')+(sort.length>1?' +'+(sort.length-1):''))
}
function buildFilterShell(){
 const root=$('filters')
 if(root.children.length)return
 for(const title of Object.keys(fields)){
  const d=el(root,'details');d.dataset.title=title
  const sum=el(d,'summary')
  if(GROUP_ICONS[title])sum.insertAdjacentHTML('beforeend',icon(GROUP_ICONS[title]))
  el(sum,'span',title)
 }
}
function order(reset=true,deferShow=false){
 if(reset)page=1
 const scored=activeSearch&&activeSearch.allPos.length?new Map(matched.map(r=>[r,searchScore(r,activeSearch)])):null
 matched.sort((a,b)=>{
 if(scored){const sd=scored.get(a)-scored.get(b);if(sd)return sd}
 for(let [k,dir] of sort){
 let x=a[k],y=b[k];if(x===y)continue
 const nil=v=>v==null||v===''||k.endsWith('offerid')&&v===-1
 if(nil(x)||nil(y)){if(nil(x)&&nil(y))continue;return nil(x)?1:-1}
 let cmp=typeof x==='string'?tr.compare(x,y):x-y
 if(cmp)return dir==='asc'?cmp:-cmp
 }return a.id-b.id||tr.compare(a.key,b.key)})
 renderSortLabel()
 if(!deferShow)show()
}
function sorting(){
 let root=$('sorts');root.replaceChildren()
 sort.forEach(([key,dir],i)=>{
 let box=el(root,'div','','sort');el(box,'small',i+1)
 select(box,Object.fromEntries(sortKeys.filter(k=>k===key||!sort.some(s=>s[0]===k)).map(k=>[k,names[k]])),key,v=>{sort[i][0]=v;sorting();order()},'Sıralama alanı')
 select(box,{asc:'Artan',desc:'Azalan'},dir,v=>{sort[i][1]=v;order()},'Yön')
 if(sort.length>1)btn(box,'×',()=>{sort.splice(i,1);sorting();order()})
 })
 if(sort.length<sortKeys.length)btn(root,'+ Sıralama ekle',()=>{sort.push([sortKeys.find(k=>!sort.some(s=>s[0]===k)),'desc']);sorting();order()})
}
let request,detailRequest,version,loading=true,detailIdx=-1
function syncDetailNav(){
 const p=$('prevItem'),n=$('nextItem')
 if(p)p.disabled=detailIdx<=0
 if(n)n.disabled=detailIdx<0||detailIdx>=matched.length-1
}
function stepDetail(delta){
 if(!$('detail').open||detailIdx<0)return
 const next=detailIdx+delta
 if(next>=0&&next<matched.length)detail(matched[next])
}
function makeCopyChip(text,value){
 const b=document.createElement('button')
 b.type='button';b.className='copy-chip';b.textContent=text;b.title='Kopyalamak için tıkla'
 b.onclick=e=>{
  e.stopPropagation()
  navigator.clipboard?.writeText(value).then(()=>window.toast?.('Kopyalandı: '+value)).catch(()=>{})
 }
 return b
}
function renderSkeleton(){
 const box=$('rows');box.className=grid?'grid':'';box.replaceChildren()
 const count=grid?12:8
 for(let i=0;i<count;i++){
  const card=el(box,'div','','skel')
  if(grid){
   el(card,'div','','skel-img')
   const body=el(card,'div','','skel-body')
   el(body,'div','','skel-line')
   el(body,'div','','skel-line short')
   const specs=el(card,'div','','skel-specs')
   el(specs,'div','','skel-meta')
   el(specs,'div','','skel-meta right')
  }else{
   el(card,'div','','skel-img')
   el(card,'div','','skel-line')
   el(card,'div','','skel-line short')
  }
 }
}
const icons=new IntersectionObserver(entries=>{
 for(const {target,isIntersecting} of entries)if(isIntersecting&&target.isConnected){
  icons.unobserve(target)
  if(!target.dataset.swfLoaded&&!target.parentElement?.classList.contains('swf-ready'))target.src=target.dataset.src
 }
},{rootMargin:'140px'})
const swfThumbs=window.SwfViewer?.createListLoader({maxConcurrency:8,thumbWidth:180,thumbHeight:112})
async function get(path,signal,cache='force-cache'){
 const response=await fetch(path,{signal,cache})
 if(!response.ok)throw Error(response.status)
 return response.json()
}
function getRelatedMobis(r){
 const sameVariants=[],sameLine=[],sameRev=[]
 const base=String(r.classname||'').split('*')[0]
 const fl=r.furniline&&r.furniline!=='∅'?r.furniline:null
 const rv=r.revision
 for(let i=0;i<rows.length;i++){
  const o=rows[i]
  if(o.key===r.key)continue
  if(base&&String(o.classname||'').split('*')[0]===base&&sameVariants.length<36){
   sameVariants.push({key:o.key,name:o.name||o.classname,classname:o.classname,revision:o.revision})
  }
  if(fl&&o.furniline===fl&&sameLine.length<24)sameLine.push({key:o.key,name:o.name||o.classname,classname:o.classname,revision:o.revision})
  if(rv!=null&&o.revision===rv&&sameRev.length<24)sameRev.push({key:o.key,name:o.name||o.classname,classname:o.classname,revision:o.revision})
 }
 sameVariants.sort((a,b)=>{
  const na=Number(String(a.classname).split('*')[1]),nb=Number(String(b.classname).split('*')[1])
  if(Number.isFinite(na)&&Number.isFinite(nb))return na-nb
  return tr.compare(a.classname,b.classname)
 })
 return {sameVariants,sameLine,sameRev}
}
let frameLoaded=false
$('detail').onclose=()=>{detailRequest?.abort();detailIdx=-1;frameLoaded=false;syncDetailNav();document.querySelector('iframe').removeAttribute('src');$('detailIcon').replaceChildren()}
async function detail(r){
 detailRequest?.abort()
 detailRequest=new AbortController()
 const {signal}=detailRequest,h=$('hotel').value
 detailIdx=matched.indexOf(r);syncDetailNav()
 const frame=document.querySelector('iframe')
 const iconBox=$('detailIcon')
 const iconImg=document.createElement('img')
 iconImg.alt='';iconImg.decoding='async';iconImg.referrerPolicy='no-referrer'
 iconImg.onerror=()=>{iconBox.textContent='◇'}
 iconImg.src='https://images.habbo.com/dcr/hof_furni/'+encodeURIComponent(r.revision)+'/'+encodeURIComponent(r.classname.replaceAll('*','_'))+'_icon.png'
 iconBox.replaceChildren(iconImg)
 $('json').hidden=true;frame.hidden=false;$('raw').disabled=true;$('raw').textContent='JSON'
 $('title').textContent=r.name||r.classname
 const sub=$('sub')
 sub.replaceChildren(
  document.createTextNode(h+' · '),
  makeCopyChip(r.classname,r.classname),
  document.createTextNode(' · '),
  makeCopyChip('ID '+r.id,String(r.id)),
  document.createTextNode(' · Rev '+r.revision)
 )
 sub.title=[h,r.classname,'ID '+r.id,'Rev '+r.revision].join(' · ')
 if(!$('detail').open)$('detail').showModal()

 const related=getRelatedMobis(r)
 const startFrame=()=>{
  if(signal.aborted||!frame.contentWindow?.showItem)return
  frame.style.visibility='visible'
  frame.contentWindow.showItem(r,h,true)
  frame.contentWindow.setRelated?.(related)
 }
 if(frameLoaded&&frame.getAttribute('src')){
  startFrame()
 }else{
  frame.style.visibility='hidden'
  frame.onload=()=>{
   if(signal.aborted)return
   frameLoaded=true
   if(!frame.contentWindow?.showItem){
    $('json').textContent='Görüntüleyici yüklenemedi. Kapatıp yeniden dene.'
    $('json').hidden=false;frame.hidden=true
    return
   }
   startFrame()
  }
  frame.src='imager.html?embed=1&v=swf38'
 }

 if(window.SwfViewer?.prefetchSwf){
  if(detailIdx+1<matched.length)window.SwfViewer.prefetchSwf(matched[detailIdx+1])
  if(detailIdx-1>=0)window.SwfViewer.prefetchSwf(matched[detailIdx-1])
 }

 try{
  const bucket=r.key.split(':').pop().slice(-2).padStart(2,'0')
  const items=await get('furni/'+h+'/'+bucket+'.json?v='+version,signal)
  if(signal.aborted||!$('detail').open)return
  const raw=items[r.key]
  if(!raw)throw Error('missing')
  $('json').textContent=JSON.stringify(raw,null,2);$('raw').disabled=false
  if(frameLoaded)frame.contentWindow?.updateProps?.({...r,...raw},true)
 }catch(e){if(!signal.aborted){$('json').textContent='Ayrıntılar alınamadı. Kapatıp yeniden dene.'}}
}
let lastCardsSig=''
function show(){
 let limit=+$('size').value,max=Math.max(1,Math.ceil(matched.length/limit)),box=$('rows')
 page=Math.max(1,Math.min(max,page))
 $('list').ariaPressed=String(!grid);$('grid').ariaPressed=String(grid)
 let k=sort[0][0];if(['name','classname'].includes(k))k='id'
 let second=k==='revision'?'id':'revision'
 const slice=matched.slice((page-1)*limit,page*limit)
 const cardsSig=[grid?1:0,k,second,innerWidth<=680?1:0,...slice.map(r=>r.key)].join('|')
 if(cardsSig!==lastCardsSig){
 lastCardsSig=cardsSig;icons.disconnect();swfThumbs?.reset();box.className=grid?'grid':'';box.replaceChildren()
 if(!grid){let head=el(box,'div','','labels');for(let x of ['','Ad ve kod','Kategori',names[second],'Boyut',names[k]])el(head,'span',x)}
 for(let r of slice){
 let row=btn(box,'',()=>detail(r));row.className='row'
 let tile=el(row,'span','','icon'),img=el(tile,'img');img.alt='';img.loading='lazy';img.decoding='async';img.referrerPolicy='no-referrer';img.onerror=()=>tile.textContent='◇'
 let plain=!r.name||r.name.endsWith(' name')
 if(grid){
  const iconUrl='https://images.habbo.com/dcr/hof_furni/'+r.revision+'/'+encodeURIComponent(r.classname.replaceAll('*','_'))+'_icon.png'
  const swfHandled=swfThumbs?.observe(tile,img,r,iconUrl)
  if(!swfHandled){img.dataset.src=iconUrl;icons.observe(img)}
  else{
   const badge=el(tile,'span','','mini-icon')
   const mini=el(badge,'img')
   mini.alt='';mini.loading='lazy';mini.decoding='async';mini.fetchPriority='low';mini.referrerPolicy='no-referrer'
   mini.onload=()=>badge.classList.add('loaded')
   mini.onerror=()=>badge.remove()
   mini.dataset.src=iconUrl
   icons.observe(mini)
  }
  let body=el(row,'div','','card-body')
  let titleText=plain?r.classname:r.name
  let title=el(body,'span',titleText,'card-title');title.title=titleText
  if(!plain){let code=el(body,'small',r.classname,'card-code');code.title=r.classname}
  let meta=el(row,'div','','specs')
  let cat=el(meta,'span',label('category',r.category)||'—','spec-cat');cat.title=cat.textContent
  let sortVal=el(meta,'span',names[k]+' '+(r[k]??'—'),'spec-sort');sortVal.title=names[k]
 }else{
  img.dataset.src='https://images.habbo.com/dcr/hof_furni/'+r.revision+'/'+encodeURIComponent(r.classname.replaceAll('*','_'))+'_icon.png';icons.observe(img)
  let title=el(row,'span',plain?r.classname:r.name)
  if(!plain)el(title,'small',r.classname)
  if(innerWidth<=680)el(title,'small',names[second]+' '+r[second]+(r.size==='∅'?'':' · '+r.size))
  el(row,'span',label('category',r.category)||'—');el(row,'span',r[second]);el(row,'span',r.size==='∅'?'—':r.size)
  let value=el(row,'span',r[k]??'—');value.title=names[k]
  if(innerWidth<=680)value.prepend(names[k]+' ')
 }
 }
 if(!matched.length){
  const empty=el(box,'div','','empty-state')
  empty.innerHTML=(window.icon?window.icon('search'):'')
  el(empty,'p','Bu koşullarda mobi bulunamadı.')
  if(Object.keys(f).length||$('search').value.trim())btn(empty,'Filtreleri ve aramayı temizle',()=>$('clear').click())
 }
 if(grid)swfThumbs?.hydrateCached?.()
 }
 let nav=$('pages');nav.replaceChildren()
 function go(n,t){let b=btn(nav,t,()=>{page=n;show();scrollTo(0,0)});b.disabled=n<1||n>max;b.classList.toggle('on',n===page)}
 go(page-1,'‹');for(let n=1;n<=max;n++){if(n===1||n===max||Math.abs(n-page)<=1)go(n,n);else if(Math.abs(n-page)===2)el(nav,'span','…')}go(page+1,'›');url()
}
async function load(){
 request?.abort();request=new AbortController();loading=true;clearTimeout(timer);lastCardsSig=''
 icons.disconnect();swfThumbs?.reset();rows=[];matched=[];$('pages').replaceChildren()
 $('panel').inert=true;document.querySelector('section').inert=true
 const token=++seq;$('count').textContent='Mobiler yükleniyor…';renderSkeleton()
 try{
 const h=$('hotel').value
 syncNavLinks()
 const {signal}=request
 const earlyIdx=window.__earlyIndex;window.__earlyIndex=null
 const index=(earlyIdx?await earlyIdx:null)||await get('index.json',signal,'no-cache')
 version=index[h].furnidata.hash
 const archVer='9-'+(index[h].furnidata.archiveHash||version)
 try{localStorage.setItem('archVer_'+h,archVer)}catch{}
 const earlyArc=window.__earlyArchive;window.__earlyArchive=null
 const data=(earlyArc&&earlyArc.h===h&&earlyArc.v===archVer?await earlyArc.p:null)||await get('archive/'+h+'.json?v='+archVer,signal)
 if(token!==seq)return
 rows=data.rows.map(values=>{
 const [key,mask,known,colors]=values
 const r={key,colors,type:key.split(':')[0]}
 data.columns.forEach((k,i)=>r[k]=values[i+4])
 data.flags.forEach((k,i)=>r[k]=known&(1<<i)?!!(mask&(1<<i)):null)
 const s=String(r.customparams??'').trim()
 r.tokens=s?s.split(',').map(x=>x.trim()):[];r.parts=r.tokens.length
 r.kind=!s?'Boş':r.tokens.every(x=>/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(x))?(r.parts===1?'Tek sayı':'Çoklu sayı'):(r.parts===1&&/^[a-z0-9_]+$/i.test(s)?'Tek kelime':'Karma metin')
 r.crafting=r.parts===1&&!/crackable/i.test(r.classname||'')&&(/^[a-z]+\d{2}[a-z]?$/i.test(s)||s.toLowerCase()==='ccreator')

 r.stateList=r.states?String(r.states).split(','):['∅']
 r.dirList=r.dirs?String(r.dirs).split(','):['∅']
 r.tagList=r.tags?String(r.tags).split(','):['∅']
 r.specialtype=r.specialtype==null||r.specialtype===''?'∅':String(r.specialtype)
 if(r.xdim!=null&&r.ydim!=null){r.area=r.xdim*r.ydim;r.size=r.xdim+' × '+r.ydim}
 for(let k of facets)if(!r[k])r[k]='∅'
 r.nameNorm=norm(r.name||'');r.codeNorm=norm(r.classname||'')
 r.query=norm([r.name,r.classname,r.id].join(' '));return r
 })
 loading=false;build();sorting();refresh(false,true)
 if(grid&&swfThumbs?.preloadCached){
  const lim=+$('size').value,start=(page-1)*lim,preCount=innerWidth<=680?8:12
  await Promise.race([swfThumbs.preloadCached(matched.slice(start,start+preCount)),new Promise(res=>setTimeout(res,90))])
  if(token!==seq)return
 }
 $('count').textContent=fmt(matched.length)+' mobi'
 show()
 }catch(e){if(token!==seq)return;console.error(e);$('count').textContent='Arşiv açılamadı. Sayfayı yenile.'}
 finally{if(token===seq){$('panel').inert=false;document.querySelector('section').inert=false}}
}
$('sortBtn').onclick=()=>$('sorts').hidden=!$('sorts').hidden
$('clear').onclick=()=>{f={};rotate=false;$('find').value=$('search').value='';build();refresh()}
$('mobile').onclick=()=>document.body.classList.add('open')
$('apply').onclick=()=>{document.body.classList.remove('open');scrollTo(0,0)}
matchMedia('(max-width:680px)').addEventListener('change',()=>{if(!loading)show()})
matchMedia('(min-width:961px)').addEventListener('change',()=>document.body.classList.remove('open'))
document.addEventListener('keydown',e=>{if(e.key==='Escape')document.body.classList.remove('open')})
$('size').onchange=()=>{page=1;show()}
for(let key of ['grid','list'])$(key).onclick=()=>{grid=key==='grid';$('size').value=defaultLimit();page=1;show()}
let timer;$('search').oninput=()=>{clearTimeout(timer);timer=setTimeout(()=>refresh(),130)}
const sHelp=$('searchHelp'),sTip=$('searchTip')
if(sHelp&&sTip){
 const closeTip=()=>{sTip.hidden=true;sHelp.setAttribute('aria-expanded','false')}
 sHelp.onclick=e=>{e.stopPropagation();const open=sTip.hidden;sTip.hidden=!open;sHelp.setAttribute('aria-expanded',String(open))}
 sTip.onclick=e=>e.stopPropagation()
 document.addEventListener('click',closeTip)
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!sTip.hidden)closeTip()})
}
$('hotel').onchange=()=>{page=1;load()}
$('close').onclick=()=>$('detail').close()
$('prevItem').onclick=()=>stepDetail(-1)
$('nextItem').onclick=()=>stepDetail(1)
window.addEventListener('message',e=>{
 if(!$('detail').open)return
 if(e.data?.type==='detailNav')stepDetail(e.data.delta)
 else if(e.data?.type==='detailOpen'&&e.data.key){
  const target=rows.find(x=>x.key===e.data.key)
  if(target)detail(target)
 }
})
document.addEventListener('keydown',e=>{
 if(!$('detail').open||e.ctrlKey||e.metaKey||e.altKey)return
 if(/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName||''))return
 if(e.key==='ArrowLeft'){e.preventDefault();stepDetail(-1)}
 else if(e.key==='ArrowRight'){e.preventDefault();stepDetail(1)}
})
$('detail').onclick=e=>{if(e.target===$('detail'))$('detail').close()}

buildFilterShell();renderSortLabel();load()

$('raw').onclick=()=>{const box=$('json');box.hidden=!box.hidden;document.querySelector('iframe').hidden=!box.hidden;$('raw').textContent=box.hidden?'JSON':'Özellikler'}
let sets=JSON.parse(localStorage.archiveSets||'[]')
function saved(){
 localStorage.archiveSets=JSON.stringify(sets);$('sets').replaceChildren()
 for(const [name,path] of sets){
 const bar=el($('sets'),'div','','bar')
 btn(bar,name,()=>{location.search=path})
 btn(bar,'×',()=>{sets=sets.filter(x=>x[0]!==name);saved()}).ariaLabel=name+' kaydını kaldır'
 }
}
$('save').onclick=()=>{
 const name=$('preset').value.trim()
 if(!name){$('preset').focus();return}
 refresh(false);sets=[[name,location.search],...sets.filter(x=>x[0]!==name)];saved();$('preset').value=''
}
saved()
