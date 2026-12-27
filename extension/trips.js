(()=>{
'use strict';
// Only a company-scoped, user-initiated read. No session material, page state or route data in storage.
const gps=globalThis.RQWorkday.gps;
const colors=['#1663d6','#b54078','#008372','#ac5710','#7043c2','#00768a','#af3831','#485876'];
// Keep palette indexes aligned with the isolated Maps adapter.
const darkColors=['#74b4ff','#ff90bf','#50dcc0','#ffc46f','#bf9dff','#68e2ff','#ff9385','#c1cfe4'];
const isDark=()=>document.documentElement.dataset.rqTheme==='dark';
const id=v=>typeof v==='string'&&/^[1-9]\d{0,19}$/.test(v)?v:
  Number.isSafeInteger(v)&&v>0?String(v):'';
const validDate=d=>/^\d{4}-\d\d-\d\d$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
const shortDate=d=>d.split('-').reverse().join('.');
function parseLink(text,company,depot,day){
  let u;
  try{u=new URL(text)}catch{return null}
  const m=/^\/courier\/companies\/(\d+)\/depots\/(all|\d+)\/couriers\/(\d+)\/routes\/(\d+)\/?$/.exec(u.pathname);
  const date=u.searchParams.get('date')??day;
  if(u.origin!=='https://yandex.ru'||u.username||u.password||!m||m[1]!==company||
     (depot!=='all'&&m[2]!==depot)||!id(m[3])||!id(m[4])||
     !validDate(date)||u.searchParams.getAll('date').length>1)return null;
  return {depot:m[2],courier:m[3],route:m[4],date};
}
const label=v=>typeof v==='string'||typeof v==='number'?String(v).trim().slice(0,80):'';
const coordinate=p=>Number.isFinite(p?.lat)&&Math.abs(p.lat)<=85.05112878&&Number.isFinite(p.lon)&&Math.abs(p.lon)<=180;
async function readPage(u,signal){
  if(signal.aborted)throw Error('cancelled');
  const response=await fetch(u.href,{method:'GET',mode:'cors',credentials:'include',redirect:'error',
    referrerPolicy:'no-referrer',cache:'no-store',signal});
  if(!response.ok)throw Error([401,403].includes(response.status)?'access':response.status===429?'rate':'network');
  const data=await response.json();
  if(signal.aborted)throw Error('cancelled');
  if(!Array.isArray(data))throw Error('format');
  return data;
}
// Only display names and warehouse coordinates from the same company's directory are used.
async function directory(company,signal){
  const result=new Map();
  for(let page=1;page<=31;page++){
    const u=new URL('https://courier.yandex.ru/api/v1/companies/'+company+'/depots');
    u.searchParams.set('page',page);
    const data=await readPage(u,signal),before=result.size;
    if(!data.length)break;
    for(const d of data){
      const key=id(d?.id);
      if(!key||(d.company_id!=null&&id(d.company_id)!==company))continue;
      result.set(key,{zone:label(d.time_zone),name:label(d.name)||label(d.number),point:coordinate(d)?{lat:d.lat,lon:d.lon}:null});
    }
    if(before===result.size)break;
  }
  return result;
}
function summary(raw,scope){
  const m=raw?.meta;
  const courier=id(m?.courier?.id);
  if(!id(m?.id)||(scope.courier&&courier!==scope.courier)||m.date!==scope.date||
     (m.company_id!=null&&id(m.company_id)!==scope.company)||!Array.isArray(raw.nodes))return null;
  const depot=id(m.planning_area?.id);
  if(m.planning_area?.id!=null&&!depot)return null;
  if(scope.depot!=='all'&&depot&&depot!==scope.depot)return null;
  // The card numbers orders only, before coordinate filtering. Repeated IDs use the last assigned index.
  const points=[],orderNumbers=new Map();
  let next=0;
  const stops=raw.nodes.map(node=>{
    const types=Array.isArray(node?.types)?node.types:node?.type?[node.type]:[];
    const key=id(node?.value?.id);
    const n=types.includes('depot')?0:types.includes('garage')?-1:
      !types.length||types.some(t=>['order','pickup','drop_off'].includes(t))?++next:null;
    if(n>0&&key)orderNumbers.set(key,n);
    return {key,n,point:node?.value?.point};
  });
  for(const {key,n,point} of stops){
    if(n===null)continue;
    const p=coordinate(point)?point:n===0?scope.directory?.get(key)?.point:null;
    if(p)points.push([p.lat,p.lon,n>0&&key?orderNumbers.get(key):n]);
  }
  const time=/^\d\d:\d\d(?::\d\d)?$/.test(m.route_start)?m.route_start.slice(0,5):'';
  const number=typeof m.number==='string'||typeof m.number==='number'?String(m.number).trim().slice(0,70):'';
  return {timing:gps.timing(m,raw.nodes,scope.directory?.get(depot||scope.depot)?.zone),route:id(m.id),number:number||id(m.id),time,points,count:raw.nodes.length,depot:depot||scope.depot,courier,
    courierName:label(m.courier?.name)||label(m.courier?.number)||(courier?'Курьер '+courier:'Без курьера'),
    depotName:scope.directory?.get(depot||scope.depot)?.name||label(m.planning_area?.name)||label(m.planning_area?.number)};
}
// Derive a single badge per stop location in each route. No address or order ID crosses the frame.
function badges(points){
  const groups=new Map();
  for(const [lat,lon,n] of points){
    const key=lat+','+lon;
    if(!groups.has(key))groups.set(key,{lat,lon,numbers:new Set()});
    groups.get(key).numbers.add(n);
  }
  return [...groups.values()].map(({lat,lon,numbers})=>{
    const nums=[...numbers].filter(n=>n>0).sort((a,b)=>a-b),parts=[];
    for(let i=0;i<nums.length;i++){
      const left=nums[i];
      while(nums[i+1]===nums[i]+1)i++;
      parts.push(left===nums[i]?String(left):left+'–'+nums[i]);
    }
    const n=nums[0]||0,full=parts.join(',')||(numbers.has(0)?'С':'Г');
    const label=full.length>9?n+'+'+(nums.length-1):full;
    return [lat,lon,n,label,full];
  });
}
const MAX_BADGES=2000;
const markersFor=row=>row.badges??=badges(row.points);
function displayedRows(shown,active){
  // Count locations, not orders. Stop grouping as soon as only the focused route can be shown.
  let count=0;
  const dense=shown.some(row=>(count+=markersFor(row).length)>MAX_BADGES);
  const rows=shown.map(r=>{
    let markers=dense&&r.route!==active?[]:markersFor(r);
    if(markers.length>MAX_BADGES){
      const step=Math.ceil((markers.length-1)/(MAX_BADGES-1));
      markers=markers.filter((m,i)=>!(i%step)||i===markers.length-1);
    }
    return {...r,markers,paths:r.gps?.segments||[]};
  });
  return {rows,dense};
}
async function loadRoutes(scope,signal,depots){
  const result=new Map();
  let total=0;
  for(let page=1;page<=31;page++){
    const u=new URL('https://courier.yandex.ru/api/v1/companies/'+scope.company+'/route-info');
    u.searchParams.set('date',scope.date);
    if(scope.courier)u.searchParams.set('courier_id',scope.courier);
    else u.searchParams.set('per_page','100');
    if(scope.depot!=='all')u.searchParams.set('depot_id',scope.depot);
    u.searchParams.set('page',page);
    const data=await readPage(u,signal);
    if(!data.length)return [...result.values()];
    if(page===1&&depots)scope.directory=await depots;
    if(signal.aborted)throw Error('cancelled');
    const before=result.size;
    for(const raw of data){
      const trip=summary(raw,scope);
      if(!trip)throw Error('format');
      const prior=result.get(trip.route);
      if(prior&&(prior.courier!==trip.courier||prior.depot!==trip.depot))throw Error('format');
      if(!prior){
        total+=trip.count;
        if(total>120000||result.size>=3000)throw Error('limit');
        result.set(trip.route,trip);
      }
    }
    if(before===result.size)throw Error('format');
  }
  throw Error('limit');
}
// The standalone preview has no API, external tiles or live frames.
function sample(courier){
  const paths=[
    [[0,0],[-8,-1],[-12,5],[-10,9],[-5,8],[-4,3],[0,0]],
    [[0,0],[4,6],[9,9],[13,5],[11,1],[6,2],[0,0]],
    [[0,0],[5,-4],[7,-9],[-1,-10],[-5,-6],[-3,-4],[0,0]]
  ];
  return paths.slice(0,courier==='102'?2:3).map((path,i)=>({
    route:String(7101+i),number:['Северо-запад','Северо-восток','Юг'][i],time:['08:30','12:00','16:15'][i],
    count:path.length,depot:'all',points:path.map(([x,y],j)=>[55.75+y*.002,37.61+x*.00355,j+1])
  }));
}
function sampleDay(date){
  const names=['Северный','Восточный','Южный'];
  const list=[
    [101,0,0,'08:30','Северо-запад'],[102,0,1,'09:00','Лесной'],
    [103,1,1,'10:10','Восток'],[104,2,2,'10:30','Набережная'],
    [101,0,2,'12:00','Центр'],[105,1,0,'13:45','Парк'],[104,2,1,'16:15','Юг']
  ];
  return list.map(([who,warehouse,path,time,number],i)=>{
    const original=sample('101')[path],shift=warehouse===1 ? .108 : warehouse===2 ? .046 : 0;
    const points=original.points.map(([lat,lon,n])=>[lat-(warehouse===2 ? .055 : 0),lon+shift,n]);
    return {...original,route:String(8000+i),number,time,points,courier:String(who),
      courierName:'Курьер '+(who-100),depot:String(warehouse+1),depotName:names[warehouse]};
  }).filter((_,i)=>date.endsWith('-23')||i!==4);
}
function projection(host,div,button,select,mock){
  let data=[],focus='',zoom=1,dx=0,dy=0,drag;
  const svg=(tag,attrs={},str='')=>{
    const n=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,value] of Object.entries(attrs))n.setAttribute(key,String(value));
    if(str)n.textContent=str;return n;
  };
  const plane=svg('svg',{class:'rq-trip-svg',role:'group','aria-label':'Общая схема маршрутов'});
  const tracks=svg('g'),stops=svg('g');
  plane.append(tracks,stops);
  let view,markerView,clipped=false;
  const tools=div('rq-trip-tools');
  const fit=()=>{drag=null;dx=dy=0;zoom=1;draw()};
  const adjust=factor=>{const z=Math.min(64,Math.max(1,zoom*factor));dx*=z/zoom;dy*=z/zoom;zoom=z;draw()};
  tools.append(button('+',()=>adjust(1.6),'rq-icon','Приблизить'),button('−',()=>adjust(1/1.6),'rq-icon','Отдалить'),
    button('Вписать',fit,'rq-quiet','Вписать маршруты'));
  host.append(plane,tools);
  plane.onpointerdown=e=>{
    if(e.button!==0||e.target.closest('[data-pick]'))return;
    drag=[e.clientX,e.clientY,dx,dy];plane.setPointerCapture?.(e.pointerId);
  };
  plane.onpointermove=e=>{
    if(!drag)return;
    const a=e.clientX-drag[0],b=e.clientY-drag[1];
    if(!drag.moved&&Math.abs(a)+Math.abs(b)<=3)return;
    drag.moved=true;
    dx=drag[2]+a;dy=drag[3]+b;
    // Keep every label and track in the same coordinate system during a drag.
    plane.setAttribute('viewBox',[view.x-dx,view.y-dy,view.w,view.h].join(' '));
  };
  plane.onpointerup=plane.onpointercancel=plane.onlostpointercapture=()=>{
    const redraw=drag?.moved&&clipped;
    drag=null;
    if(redraw)draw();
  };
  const xy=([lat,lon])=>[lon,Math.asinh(Math.tan(lat*Math.PI/180))*180/Math.PI];
  function draw(){
    const dark=isDark(),palette=dark?darkColors:colors,ink=dark?'#0c192b':'white';
    const w=host.clientWidth||620,h=host.clientHeight||410;
    view={x:dx,y:dy,w,h};
    plane.setAttribute('viewBox','0 0 '+w+' '+h);
    const parts=[],bounds=[Infinity,Infinity,-Infinity,-Infinity];
    const project=p=>{
      const [x,y]=xy(p);bounds[0]=Math.min(bounds[0],x);bounds[1]=Math.min(bounds[1],y);
      bounds[2]=Math.max(bounds[2],x);bounds[3]=Math.max(bounds[3],y);return [x,y,p];
    };
    const lines=data.map(r=>({...r,color:palette[r.index],coords:r.markers.map(project),paths:r.paths.map(path=>path.map(project))}));
    if(!lines.some(r=>r.coords.length||r.paths.length)){
      tracks.replaceChildren();stops.replaceChildren();markerView=null;clipped=false;return;
    }
    const cx=(bounds[0]+bounds[2])/2,cy=(bounds[1]+bounds[3])/2;
    const scale=Math.min(Math.max(80,w-120)/Math.max(.002,bounds[2]-bounds[0]),Math.max(80,h-90)/Math.max(.002,bounds[3]-bounds[1]))*zoom;
    const at=([x,y])=>[w/2+dx-22+(x-cx)*scale,h/2+dy+(cy-y)*scale];
    // Decorative streets only belong to the invented demo district.
    if(mock){
      const grid=svg('g',{transform:'translate('+(w/2+dx)+' '+(h/2+dy)+') scale('+zoom+') rotate(-12)'});
      for(let x=-840;x<840;x+=72)for(let y=-480;y<480;y+=50)
        grid.append(svg('rect',{x,y,width:66,height:44,rx:5,fill:(x+y)%11===0?(dark?'#20423c':'#d9eddd'):(dark?'#213145':'#e6ecf1')}));
      grid.append(svg('path',{d:'M -800 40 Q -285 170 -125 95 T 275 45 T 800 0',fill:'none',stroke:dark?'#194566':'#c2e2f5','stroke-width':20}));
      for(const d of ['M -820 -60 L 820 -60','M -820 140 L 820 140','M -130 -600 L 135 600'])
        grid.append(svg('path',{d,fill:'none',stroke:dark?'#374a60':'white','stroke-width':9}));
      parts.push(grid);
    }
    if(mock)for(const r of lines)for(const path of r.paths){
      parts.push(svg('polyline',{points:path.map(at).map(p=>p.join(',')).join(' '),fill:'none',
        stroke:dark?'#374a60':'#fff','stroke-width':12,'stroke-linecap':'round','stroke-linejoin':'round'}));
    }
    const sorted=lines.sort((a,b)=>Number(a.route===focus)-Number(b.route===focus));
    const pick=(g,r,n,hint='')=>{
      const route=r.route;
      g.setAttribute('data-pick',route);g.style.cursor='pointer';
      g.onclick=()=>select(route,n);
      g.append(svg('title',{},r.number+(hint?' · '+hint:'')));
    };
    for(const r of sorted)for(const path of r.paths){
      const xy=path.map(at),points=xy.map(p=>p.join(',')).join(' ');
      if(xy.length>1){
        const edge={points,fill:'none','stroke-linejoin':'round','stroke-linecap':'round'};
        const trace=svg('polyline',{...edge,stroke:r.color,'stroke-width':r.route===focus?5:3.5,'data-gps':'true'});
        pick(trace,r,0);parts.push(svg('polyline',{...edge,stroke:ink,'stroke-width':r.route===focus?8:6}),trace);
      }
      if(xy.length===1){
        const [x,y]=xy[0];
        const dot=svg('circle',{cx:x,cy:y,r:4.5,stroke:ink,'stroke-width':2,fill:r.color,'data-position':'true'});
        pick(dot,r,0);parts.push(dot);
      }
    }
    const small=lines.reduce((sum,r)=>sum+r.coords.length,0)>160&&zoom<1.6;
    tracks.replaceChildren(...parts);
    // A GPS update often changes only the paths. Marker arrays are immutable for this day.
    const key=[w,h,dx,dy,cx,cy,scale,small,dark,focus];
    if(markerView&&key.every((v,i)=>v===markerView.key[i])&&markerView.markers.length===data.length&&
       data.every((r,i)=>markerView.markers[i]===r.markers))return;
    markerView={key,markers:data.map(r=>r.markers)};
    clipped=false;
    const labels=[],size=small?16:24;
    for(const r of sorted)for(const point of r.coords){
      const [x,y]=at(point),[,,n,label,full]=point[2];
      const width=Math.max(size,small?label.length*5.7+4:label.length*7+10),active=r.route===focus;
      if(x< -width||y< -16||x>w+width||y>h+16){clipped=true;continue}
      const g=svg('g',{transform:'translate('+x+' '+y+')'});
      g.append(svg('rect',{x:-width/2,y:-size/2,width,height:size,rx:n?size/2:5,
        fill:r.color,stroke:ink,'stroke-width':small?1:active?2.5:2}));
      g.append(svg('text',{y:small?3.5:4,'text-anchor':'middle',fill:ink,'font-size':small?10:12,
        'font-family':'Arial, sans-serif','font-weight':700},label));
      pick(g,r,n,n?'№ '+full:full==='С'?'Склад':'Гараж');labels.push(g);
    }
    stops.replaceChildren(...labels);
  }
  const watcher=window.ResizeObserver?new ResizeObserver(draw):null;
  watcher?.observe(host);
  return {draw,set(items,active,reset){data=items;focus=active;reset?fit():draw()},stop(){
    watcher?.disconnect();drag=null;data=[];markerView=null;host.replaceChildren();
  }};
}
// One native card at a time. Its own public map library can draw the overview in that frame.
// Only geometry, palette indexes, focus and validated stop labels cross to the renderer.
function nativeView({slot,el,current,onEscape,select,ready,failed}){
  let frame,url='',mode='',timer,layer,pendingDraw='',started=0,painted=false,rows=[],focus='',reset=0,available=false;
  let styled,theme;
  function clearLayer(){
    if(layer){layer.dispatchEvent(new Event('rq-trips-release',{bubbles:true}));layer.remove()}
    layer=null;painted=false;pendingDraw='';
  }
  function stop(){
    clearTimeout(timer);clearLayer();
    if(frame){frame.onload=frame.onerror=null;frame.remove()}
    frame=null;url='';available=false;
    rows=[];styled=null;
    slot.classList.remove('rq-trip-visible');
  }
  const fail=()=>{const card=mode==='card';stop();failed(card)};
  function inspect(){
    clearTimeout(timer);
    if(!current()||!frame)return stop();
    try{
      const d=frame.contentDocument;
      if(!d||mode==='map'&&painted&&!layer?.isConnected)return fail();
      if(d.URL!=='about:blank'){
        const loaded=new URL(d.URL),want=new URL(url);
        if(loaded.origin!==location.origin||loaded.pathname!==want.pathname||
          loaded.searchParams.get('date')!==want.searchParams.get('date')||
          d.querySelector('.auth__stub,[data-test-anchor="courier-empty-routes"]'))return fail();
        if(d.querySelector('.courier-route,.courier-route__map')){
          const nextTheme=isDark()?'dark':'light';
          if(styled!==d||theme!==nextTheme){
            globalThis.RQTheme?.applyFrame(d);
            styled=d;theme=nextTheme;
          }
          if(onEscape)d.addEventListener('keydown',onEscape);
          const sidebar=d.querySelector('.app__wrapper > .sidebar'),page=d.querySelector('.app__wrapper > .content');
          if(sidebar)sidebar.style.setProperty('display','none','important');
          if(page){page.style.setProperty('margin-left','0','important');page.style.setProperty('width','100%','important')}
          if(mode==='card'){
            clearLayer();available=true;
          }else{
            if(!layer?.isConnected||layer.ownerDocument!==d){
              clearLayer();
              layer=d.createElement('div');layer.className='rq-workday-atlas';
              layer.style.cssText='position:fixed;inset:0;z-index:2147483646;';
              layer.addEventListener('rq-trips-painted',e=>{
                if(e.currentTarget===layer&&current()&&layer?.isConnected&&mode==='map'){
                  painted=available=true;pendingDraw='';slot.classList.add('rq-trip-visible');ready();
                }
              });
              layer.addEventListener('rq-trips-pick',e=>{
                if(!current()||!painted||e.currentTarget!==layer||mode!=='map'||typeof e.detail!=='string'||!/^\d{1,4}:\d{1,6}$/.test(e.detail))return;
                const [index,n]=e.detail.split(':').map(Number),r=rows[index];
                if(r&&(!n||r.markers.some(p=>p[2]===n)))select(r.route,n);
              });
              d.body.append(layer);
            }
            if(layer.dataset.rqTheme!==theme){
              layer.dataset.rqTheme=theme;
              layer.style.background=isDark()?'#142133':'white';
              painted=false;pendingDraw='';
            }
            // Retain a serialized copy only until the adapter acknowledges it.
            if(!painted){
              pendingDraw||=JSON.stringify([reset,rows.map(r=>[r.index,r.route===focus,r.markers,r.paths]),
                !rows.some(r=>r.gps?.status==='loading')]);
              layer.dispatchEvent(new CustomEvent('rq-trips-draw',{bubbles:true,detail:pendingDraw}));
            }
            available=painted;
          }
          slot.classList.toggle('rq-trip-visible',available);
        }
      }
    }catch{return fail()}
    if(!available&&Date.now()-started>18000)return fail();
    timer=setTimeout(inspect,available?900:350);
  }
  function show(src,kind,items,active,fit){
    if(!current())return;
    if(kind!==mode||src!==url){
      slot.classList.remove('rq-trip-visible');
      available=false;started=Date.now();
    }
    // Selecting another point on the same route changes the detail panel only.
    const unchanged=painted&&kind==='map'&&mode===kind&&src===url&&!fit&&focus===active&&
      items.length===rows.length&&items.every((r,i)=>{
        const old=rows[i];
        return old.route===r.route&&old.gps===r.gps&&old.markers===r.markers;
      });
    if(painted&&!unchanged)started=Date.now();
    mode=kind;focus=active;
    if(!unchanged){painted=false;pendingDraw=''}
    if(fit)reset++;
    if(src!==url){
      stop();url=src;
      const next=frame=el('iframe','rq-trip-frame');
      next.title='Карта и карточка маршрута';
      next.referrerPolicy='no-referrer';
      next.setAttribute('sandbox','allow-scripts allow-same-origin');
      next.onload=()=>{if(frame===next){available=false;slot.classList.remove('rq-trip-visible');clearLayer();inspect()}};
      next.onerror=()=>{if(frame===next)fail()};
      next.src=src;slot.append(next);
    }
    rows=items;inspect();
  }
  return {show,stop,repaint(){if(frame)inspect()},get visible(){return mode==='map'&&available}};
}
// Only the overview can be discarded. The list, route data and editable card stay mounted.
function mapLifetime(pane,current,release,resume){
  let enabled=false,onScreen=true,sleeping=false,timer=null;
  const away=()=>document.hidden||!onScreen;
  function setActive(value){
    enabled=value;
    if(!enabled||!away()){
      clearTimeout(timer);timer=null;sleeping=false;
    }else if(!sleeping&&timer===null){
      timer=setTimeout(()=>{
        timer=null;
        if(enabled&&current()&&away()){sleeping=true;release()}
      },30000);
    }
    return sleeping;
  }
  function visibility(){
    if(!enabled||!current())return;
    const was=sleeping;
    if(!setActive(true)&&was)resume();
  }
  const observer=window.IntersectionObserver?new IntersectionObserver(entries=>{
    onScreen=entries.at(-1).isIntersecting;visibility();
  }):null;
  observer?.observe(pane);
  return {setActive,visibility,stop(){observer?.disconnect();setActive(false)}};
}
const byName=new Intl.Collator('ru',{numeric:true});
const byDeparture=(a,b)=>(a.time||'99').localeCompare(b.time||'99')||byName.compare(a.number,b.number);
function trips({host,company,base,day,mock,el,div,button,choose,onEscape,current,table,track=()=>{},timed=()=>()=>{}}){
  const depot=mock?'all':base.split('/').at(-2);
  let dayMode=true,onlySelected=false,page=0;
  const scopeCompany=mock?'1':company;
  let pinned=[],task=null,items=[],scope,visible=new Set(),active='',point=0,card='',source='',mapUnavailable=false,links=[];
  const root=div('rq-trips'),form=el('form','rq-trip-form'),input=el('input','rq-field'),date=el('input','rq-field');
  const pick=choose([], '',v=>{if(v){input.value=v;date.value=day;pick.value='';form.requestSubmit()}},'Курьер из таблицы');
  const notice=div('rq-trip-notice'),head=div('rq-trip-head'),layout=div('rq-trip-layout'),list=div('rq-trip-list');
  const pane=div('rq-trip-pane'),fallback=div('rq-trip-fallback'),slot=div('rq-trip-slot'),caption=div('rq-trip-caption');
  const blank=div('rq-trip-blank'),cardControls=div('rq-trip-head'),detail=div('rq-trip-detail');
  const submit=el('button','rq-btn rq-primary','Показать рейсы');submit.type='submit';
  const reset=button('Очистить',()=>{clear();input.value='';date.value=day;changeMode(dayMode);date.focus()},'rq-quiet');
  const controls=div('rq-trip-inputs');
  let preview=null;
  function releasePreview(){
    preview?.stop();preview=null;fallback.hidden=true;
  }
  function showPreview(rows,fit){
    fallback.hidden=false;
    preview??=projection(fallback,div,button,select,mock);
    preview.set(rows,active,fit);
  }
  const native=nativeView({slot,el,current,onEscape,select,ready:releasePreview,failed(isCard){
    if(isCard){blank.textContent='Карточка недоступна для встроенного просмотра.';blank.hidden=false}
    else{
      mapUnavailable=true;
      if(scope&&!card&&current())showPreview(displayedRows(selectedRows(),active).rows,true);
    }
  }});
  const lifetime=mapLifetime(pane,current,()=>{
    native.stop();releasePreview();source='';
  },()=>render(true,true));
  date.type='date';date.value=day;date.required=true;date.setAttribute('aria-label','Дата рейсов');
  input.placeholder='ID курьера или ссылки на маршруты';input.maxLength=12000;input.autocomplete='off';
  input.setAttribute('aria-label','ID курьера или ссылки на маршруты');
  input.addEventListener('paste',e=>{
    const value=e.clipboardData?.getData('text/plain')||'';
    if(/\r|\n/.test(value)){e.preventDefault();input.value=value.trim().replace(/\s+/g,' ').slice(0,input.maxLength)}
  });
  form.autocomplete='off';
  controls.append(pick,input,submit);
  form.append(controls);form.onsubmit=e=>{e.preventDefault();if(!dayMode)load()};
  notice.setAttribute('role','status');list.setAttribute('aria-label','Список маршрутов');
  const listWrap=div('rq-trip-catalog'),bar=div('rq-trip-inputs rq-trip-top'),switcher=div('rq-trip-switch');
  const dayModeBtn=button('По дате и складу',()=>changeMode(true)),courierModeBtn=button('По курьеру',()=>changeMode(false));
  const loadDayButton=button('Загрузить день',loadDay,'rq-primary');
  switcher.append(dayModeBtn,courierModeBtn);bar.append(switcher,date,loadDayButton,reset);
  date.oninput=()=>{
    if(!current()||scope?.date===date.value)return;
    clear();changeMode(dayMode);
  };
  pane.append(fallback,slot,blank);layout.append(listWrap,pane);
  host.classList.add('rq-trip-host');host.append(root);
  function dashboardLinks(){
    const out=new Map();
    for(const a of table()?.querySelectorAll('a[href*="/couriers/"][href*="/routes/"]')||[]){
      const link=parseLink(a.href,scopeCompany,depot,day);
      if(!link||link.date!==day)continue;
      const name=a.textContent.trim().replace(/\s+/g,' ').slice(0,55);
      out.set(link.route,{...link,name:name||'Курьер '+link.courier});
    }
    return [...out.values()];
  }
  function options(){
    const options=new Map();
    if(mock){options.set('101','Курьер 1');options.set('102','Курьер 2')}
    else for(const row of dashboardLinks())if(!options.has(row.courier))options.set(row.courier,row.name);
    const all=[['',options.size?'Курьер из таблицы':'Нет ссылок в таблице'],...options];
    if(all.length===pick.options.length&&all.every(([v,t],i)=>pick.options[i].value===v&&pick.options[i].textContent===t))return;
    pick.replaceChildren(...all.map(([v,t])=>{const o=el('option','',t);o.value=v;return o}));
  }
  pick.onfocus=pick.onpointerdown=options;
  function clear(){
    lifetime.setActive(false);releasePreview();tracker.reset();layers.hidden=true;progress.replaceChildren();
    task?.abort();task=null;native.stop();items=[];links=[];scope=null;
    tools.hidden=true;onlySelected=false;page=0;search.value='';picker.replaceChildren();list.scrollTop=0;
    more.hidden=true;listWrap.hidden=false;
    loadDayButton.disabled=false;loadDayButton.textContent='Загрузить день';
    pinned=[];visible.clear();active='';card='';source='';point=0;mapUnavailable=false;
    head.replaceChildren();list.replaceChildren();cardControls.replaceChildren();detail.replaceChildren();
    layout.hidden=true;head.hidden=true;cardControls.hidden=true;detail.hidden=true;
    blank.replaceChildren();caption.hidden=true;caption.replaceChildren();
    submit.textContent='Показать рейсы';reset.hidden=true;
  }
  // A warehouse changes the candidate list. Only an explicit action changes the map.
  const tools=div('rq-day-tools'),picker=choose([], '',()=>{onlySelected=false;search.value='';page=0;list.scrollTop=0;updateList()},'Склад отгрузки');
  const search=el('input','rq-field'),bulk=button('Добавить все за день',()=>addGroup(false),'rq-primary');
  const justGroup=button('Только этот склад',()=>addGroup(true),'rq-quiet');
  const selectedOnly=button('На карте',()=>{
    onlySelected=!onlySelected;page=0;list.scrollTop=0;updateList();
  },'rq-quiet');
  const matches=div('rq-caption'),addMatches=button('Добавить найденные',()=>{
    track('add_found');showSet([...visible,...candidates().map(r=>r.route)]);
  },'rq-quiet');
  const more=div('rq-trip-pager'),rowsPerPage=40;
  search.type='search';search.placeholder='Маршрут или курьер';search.autocomplete='off';
  search.setAttribute('aria-label','Поиск по маршруту или курьеру');
  search.oninput=()=>{onlySelected=false;page=0;list.scrollTop=0;updateList()};
  tools.append(picker,search,bulk,justGroup);
  listWrap.append(list,more);
  const layers=div('rq-gps-bar'),progress=div('rq-gps-progress');
  progress.setAttribute('role','status');
  const tracker=gps.manager({company:scopeCompany,mock,readPage,coordinate,current,notify(){
    if(!card&&scope&&items.length)render(false,true);
  }});
  const visibility=()=>{tracker.setHidden(document.hidden);lifetime.visibility()};
  visibility();
  document.addEventListener('visibilitychange',visibility);
  const selectedRows=()=>items.filter(r=>visible.has(r.route));
  const nextGPS=button('Загрузить ещё',()=>{track('gps_more');tracker.sync(selectedRows(),true,active);render(false)},'rq-quiet');
  const retryGPS=button('Обновить GPS',()=>{track('gps_retry');tracker.reset();tracker.sync(selectedRows(),false,active);render(true)},'rq-quiet');
  layers.append(div('rq-gps-label','Проезды по GPS'),progress,nextGPS,retryGPS);
  function paintLayers(shown){
    layers.hidden=!!card||!shown.length;
    const remaining=shown.filter(r=>!r.gps).length,loading=shown.filter(r=>r.gps?.status==='loading').length;
    const available=shown.filter(r=>r.gps?.lines).length;
    const noTrack=shown.filter(r=>r.gps&&!r.gps.lines&&r.gps.status!=='loading').length;
    const partial=shown.filter(r=>r.gps?.status==='partial'&&r.gps.lines).length;
    const gaps=shown.reduce((sum,r)=>sum+(r.gps?.gaps||0),0);
    const message=[
      'С проездами '+available+' из '+shown.length,loading?'Загружаю '+loading:'',
      noTrack?'Без проезда · '+noTrack:'',partial?'Неполный трек · '+partial:'',gaps?'Разрывы · '+gaps:'',
      remaining?'Осталось загрузить · '+remaining:'',tracker.paused?'Загрузка приостановлена':''
    ].filter(Boolean).join('   ·   ');
    progress.textContent=shown.length?message:'';
    nextGPS.hidden=!remaining||!!loading;
    nextGPS.textContent='Загрузить ещё · '+Math.min(remaining,tracker.batch);
    retryGPS.hidden=!shown.length||!!loading||mock;
  }
  root.append(bar,form,notice,tools,head,layers,cardControls,layout,caption,detail);
  function groupItems(){
    return picker.value?items.filter(r=>r.depot===picker.value):items;
  }
  function candidates(){
    if(!dayMode)return items;
    if(onlySelected)return items.filter(r=>visible.has(r.route));
    const query=search.value.trim().toLowerCase();
    return groupItems().filter(r=>!query||[r.number,r.courierName,r.route,r.courier].some(x=>x?.toLowerCase().includes(query)));
  }
  function warehouseOptions(previous){
    const warehouses=new Map();
    for(const row of items){
      const entry=warehouses.get(row.depot)||{name:row.depotName||depotText(row),count:0};
      entry.count++;warehouses.set(row.depot,entry);
    }
    const choices=[...warehouses].sort((a,b)=>byName.compare(a[1].name,b[1].name));
    const labels=new Map();
    for(const [,r] of choices)labels.set(r.name,(labels.get(r.name)||0)+1);
    const all=[...(depot==='all'?[['','Все склады · '+items.length]]:[]),...choices.map(([key,r])=>[key,r.name+
      (labels.get(r.name)>1?' № '+key:'')+' · '+r.count])];
    picker.replaceChildren(...all.map(([v,t])=>{const o=el('option','',t);o.value=v;return o}));
    picker.value=warehouses.has(previous)?previous:depot!=='all'&&warehouses.has(depot)?depot:'';
  }
  function depotText(r){return r.depotName||(r.depot==='all'?'Склад не указан':'Склад № '+r.depot)}
  function addGroup(only){
    track(only?'only_depot':picker.value?'add_depot':'add_day');
    const ids=groupItems().map(r=>r.route);
    onlySelected=false;search.value='';page=0;list.scrollTop=0;
    showSet(only?ids:[...visible,...ids]);
  }
  function tripName(r){
    return dayMode?r.number+' · '+r.courierName:r.number;
  }
  function updateList(){
    if(!scope||!current())return;
    if(dayMode){
      const group=groupItems(),allOn=group.every(r=>visible.has(r.route));
      bulk.textContent=(picker.value&&picker.value!=='all'?'Добавить все со склада':picker.value==='all'?'Добавить без склада':'Добавить все за день')+' · '+group.length;
      bulk.disabled=!group.length||allOn;
      justGroup.hidden=!picker.value||picker.value==='all'||!items.some(r=>visible.has(r.route)&&r.depot!==picker.value);
      selectedOnly.setAttribute('aria-pressed',String(onlySelected));selectedOnly.textContent=onlySelected?'К списку за день':'Выбранные · '+visible.size;
      selectedOnly.disabled=!visible.size&&!onlySelected;
      addMatches.hidden=onlySelected||!search.value.trim();
      picker.disabled=onlySelected;search.disabled=onlySelected;
      bulk.hidden=onlySelected;justGroup.hidden=onlySelected||justGroup.hidden;
    }
    const rows=candidates(),pages=Math.ceil(rows.length/rowsPerPage);
    page=Math.min(page,Math.max(0,pages-1));
    matches.textContent=onlySelected?'Показаны выбранные рейсы':'В списке '+rows.length+' из '+items.length;
    addMatches.disabled=!rows.length||rows.every(r=>visible.has(r.route));
    const currentPage=rows.slice(page*rowsPerPage,(page+1)*rowsPerPage);
    const scroll=list.scrollTop,previous=list.contains(document.activeElement)?document.activeElement?.dataset?.control:'';
    list.replaceChildren();
    if(!currentPage.length)list.append(div('rq-caption',onlySelected?'Нет выбранных рейсов.':'Маршруты не найдены.'));
    for(const r of currentPage){
      const on=visible.has(r.route),row=div('rq-trip-row'),box=el('input');
      const toggle=()=>{track(on?'route_remove':'route_add');showSet(on?[...visible].filter(i=>i!==r.route):[...visible,r.route],on?'':r.route)};
      const nameButton=button('',()=>{if(!on){active=r.route;toggle()}else select(r.route)},'rq-trip-label');
      row.style.setProperty('--trip','var(--rq-trip-'+r.index+')');row.setAttribute('aria-current',String(r.route===active));
      box.type='checkbox';box.checked=on;box.setAttribute('aria-label','Показать маршрут '+tripName(r));
      box.onchange=toggle;
      const name=div('rq-trip-name',r.number),sub=div('rq-caption',[r.time,r.partial?'По ссылке':r.points.length===r.count?'Точек маршрута · '+r.count:'С координатами '+r.points.length+' из '+r.count].filter(Boolean).join(' · '));
      nameButton.append(name);
      if(dayMode)nameButton.append(div('rq-caption rq-trip-owner',r.courierName+' · '+depotText(r)));
      nameButton.append(sub);
      if(on){
        const status=div('rq-caption rq-gps-row',gps.describe(r.gps));
        status.dataset.row=items.indexOf(r);nameButton.append(status);
      }
      const open=button('Карточка',()=>{track('card_open');active=r.route;visible.add(active);point=0;card=active;render(false)},'rq-trip-open','Карточка маршрута '+tripName(r));
      open.disabled=!r.courier;
      if(open.disabled)open.title='Карточка доступна после назначения курьера';
      const only=button('Только этот',()=>showSet([r.route]),'rq-trip-open','Только маршрут '+tripName(r));
      const actions=div('rq-row');actions.append(open,only);row.append(box,nameButton,actions);list.append(row);
      [box,nameButton,open,only].forEach((control,i)=>{control.dataset.control=r.route+'-'+i;if(control.dataset.control===previous)control.focus({preventScroll:true})});
    }
    more.replaceChildren();more.hidden=pages<2;
    if(pages>1){
      const go=dir=>{page+=dir;updateList();list.scrollTop=0};
      const prev=button('←',()=>go(-1),'rq-icon','Предыдущие маршруты'),next=button('→',()=>go(1),'rq-icon','Следующие маршруты');
      prev.disabled=!page;next.disabled=page+1===pages;
      more.append(prev,div('rq-caption',String(page+1)+' / '+pages),next);
    }
    list.scrollTop=scroll;
  }
  function changeMode(toDay){
    if(dayMode===toDay&&scope)return;
    if(dayMode!==toDay){clear();input.value='';}
    dayMode=toDay;dayModeBtn.setAttribute('aria-pressed',String(dayMode));courierModeBtn.setAttribute('aria-pressed',String(!dayMode));
    form.hidden=dayMode;loadDayButton.hidden=!dayMode;
    if(!scope)notice.textContent=dayMode?'Загрузите список за день. Отметьте нужные маршруты или добавьте все рейсы склада.':'Выберите курьера из таблицы или вставьте ссылки на его маршруты через пробел.';
  }
  async function loadDay(){
    if(!current()||!dayMode)return;
    const chosen=date.value;
    if(!validDate(chosen)){notice.textContent='Выберите дату.';return}
    track('route_day');
    const loaded=timed('day_loaded');
    const refresh=scope?.date===chosen&&items.length>0;
    const selected=refresh?[...visible]:[],previous=refresh?picker.value:'',focused=refresh?active:'';
    clear();scope={company:scopeCompany,courier:'',date:chosen,depot};
    const request=scope,controller=task=new AbortController();
    const timeout=setTimeout(()=>controller.abort(),30000);
    const valid=()=>current()&&task===controller&&date.value===chosen&&dayMode;
    reset.hidden=false;loadDayButton.textContent='Загружаю…';loadDayButton.disabled=true;
    notice.textContent='Загружаю маршруты и склады за '+shortDate(chosen)+'…';
    try{
      let rows;
      if(mock)rows=sampleDay(chosen);
      else{
        const names=new AbortController(),cancel=()=>names.abort();
        controller.signal.addEventListener('abort',cancel,{once:true});
        const limit=setTimeout(cancel,5000);
        // Fetch the first page concurrently, then normalise with the same directory as before.
        const depots=directory(scopeCompany,names.signal).catch(()=>new Map());
        try{rows=await loadRoutes(request,controller.signal,depots)}
        finally{clearTimeout(limit);controller.signal.removeEventListener('abort',cancel);cancel()}
      }
      if(!valid())return;
      if(controller.signal.aborted)throw Error('timeout');
      loaded();items=rows;
      if(!items.length){notice.textContent='За '+shortDate(chosen)+' нет доступных маршрутов.';return}
      items.sort(byDeparture);
      items.forEach((r,i)=>{r.index=i%colors.length});
      warehouseOptions(previous);
      notice.textContent=mock?'Демо · условные маршруты, GPS и склады.':'';
      if(items.some(r=>r.depot==='all'))notice.textContent+=' Часть маршрутов без склада вынесена в отдельную группу.';
      const ids=new Set(items.map(r=>r.route));
      active=focused;
      showSet(mock&&!refresh?items.filter(r=>r.depot==='1').map(r=>r.route):selected.filter(key=>ids.has(key)));
    }catch(err){
      if(!valid())return;
      loaded(controller.signal.aborted?'timeout':['access','format','limit'].includes(err.message)?err.message:'unavailable');
      const msg={access:'Сервис не разрешил загрузить маршруты.',format:'Не удалось проверить состав маршрутов.',limit:'День слишком большой для общей карты. Выберите склад в меню кабинета и повторите загрузку.'};
      notice.textContent=(controller.signal.aborted?'Сервис не ответил за 30 секунд.':msg[err.message]||'Не удалось загрузить весь день.')+' Неполный список не показан.';
    }finally{
      delete request.directory;
      clearTimeout(timeout);
      if(task===controller){loadDayButton.disabled=false;loadDayButton.textContent='Обновить день'}
    }
  }
  function cardURL(r){
    const path='/courier/companies/'+company+'/depots/'+r.depot+'/couriers/'+r.courier+'/routes/'+r.route;
    return new URL(path+'?date='+scope.date,location.origin).href;
  }
  function select(route,n=0,fit=false){
    if(!current()||!visible.has(route))return;
    track(n?'point_pick':'route_pick');
    active=route;point=n;card='';
    tracker.sync(selectedRows(),false,active);
    let index=candidates().findIndex(r=>r.route===route);
    if(index<0){onlySelected=true;index=candidates().findIndex(r=>r.route===route)}
    page=Math.floor(Math.max(0,index)/rowsPerPage);render(fit);
    const row=list.querySelector('[aria-current=true]');
    if(row&&(row.offsetTop<list.scrollTop||row.offsetTop+row.offsetHeight>list.scrollTop+list.clientHeight))
      list.scrollTop=Math.max(0,row.offsetTop-8);
  }
  function showSet(ids,priority=''){
    visible=new Set(ids);card='';point=0;
    if(!visible.size)onlySelected=false;
    if(!visible.has(active))active=items.find(r=>visible.has(r.route)&&r.points.length)?.route||
      items.find(r=>visible.has(r.route))?.route||'';
    tracker.sync(selectedRows(),false,priority||active);
    render(true);
  }
  function render(fit,progressOnly=false){
    if(!current()||!scope)return;
    const shown=items.filter(r=>visible.has(r.route)),selected=items.find(r=>r.route===active);
    paintLayers(shown);
    if(progressOnly){
      for(const node of list.querySelectorAll('.rq-gps-row')){
        const r=items[Number(node.dataset.row)];
        if(r){
          const status=gps.describe(r.gps);
          if(node.textContent!==status)node.textContent=status;
        }
      }
    }
    const suspended=lifetime.setActive(!card&&!!shown.length);
    if(!progressOnly){
      const title=dayMode?shortDate(scope.date)+' · Выбрано '+visible.size+' из '+items.length:'Курьер '+scope.courier+' · '+shortDate(scope.date);
      head.hidden=layout.hidden=false;
      tools.hidden=!dayMode||!!card;
      const remove=button('Снять выбор',()=>{onlySelected=false;showSet([])},'rq-quiet');
      remove.disabled=!visible.size;
      const noPoints=shown.filter(r=>!r.points.length).length;
      head.replaceChildren(div('rq-trip-title',title+(dayMode&&noPoints?' · Без координат '+noPoints:'')));
      if(dayMode){
        if(!card)head.append(matches,selectedOnly,addMatches,remove);
      }else{
        head.append(div('rq-caption','Выбрано '+shown.length+' из '+items.length),
          button(items[0].partial?'Все найденные':'Все за день',()=>showSet(items.map(r=>r.route)),'rq-quiet'),remove);
        if(links.length&&items.some(r=>links.includes(r.route)))
          head.append(button('По ссылкам',()=>showSet(items.filter(r=>links.includes(r.route)).map(r=>r.route)),'rq-quiet'));
      }
      updateList();
      listWrap.hidden=!!card;
      layout.classList.toggle('rq-trip-card-mode',!!card);
      list.hidden=!!card;cardControls.hidden=!card;cardControls.replaceChildren();
      detail.hidden=true;detail.replaceChildren();
    }
    blank.hidden=true;blank.replaceChildren();
    caption.hidden=!!card;
    if(card&&selected){
      releasePreview();
      cardControls.append(button('← Общая карта',()=>select(active,0,true),'rq-primary'),
        choose(shown.filter(r=>r.courier).map(r=>[r.route,tripName(r)]),card,v=>{card=active=v;render(false)},'Открытая карточка'));
      if(mock){
        blank.hidden=false;blank.append(div('rq-heading',selected.number+' · '+selected.time),div('rq-caption','Демо · порядок точек в карточке'));
        const stops=div('rq-trip-stops');
        for(const [,,n] of selected.points)stops.append(button('Точка '+n,()=>select(active,n)));
        blank.append(stops);
      }else{
        const link=el('a','rq-link','Отдельно ↗');link.href=cardURL(selected);link.target='_blank';link.rel='noopener noreferrer';
        cardControls.append(link);blank.hidden=false;blank.textContent='Открываю карточку…';
        source=link.href;native.show(source,'card',shown,active,fit);
      }
      return;
    }
    if(suspended)return;
    const {rows:painted,dense}=displayedRows(shown,active);
    const count=painted.reduce((sum,r)=>sum+r.markers.length+r.paths.length,0);
    const missing=shown.reduce((sum,r)=>sum+r.count-r.points.length,0);
    if(!count){
      releasePreview();native.stop();source='';blank.hidden=false;
      blank.textContent=shown.length?(shown.some(r=>r.gps?.status==='loading')?'Загружаю проезды курьеров…':
        'Нет доступных координат и GPS-позиций для выбранных маршрутов.'):dayMode?'Отметьте маршруты в списке или добавьте все рейсы склада.':'Отметьте рейсы в списке или выберите все.';
      caption.hidden=true;return;
    }
    const anchor=shown.find(r=>r.courier);
    const baseLabel=mock?'Демо · условные улицы':'Схема без подложки';
    const legend=[shown.some(r=>r.gps?.lines)?'GPS · паузы дольше 5 минут не соединяются':
      shown.some(r=>r.gps?.status==='loading')?'Загружаю GPS…':'Нет проездов GPS · показаны точки маршрута',
      dense?'Метки только выбранного в списке рейса':'',
      selected?.badges.length>MAX_BADGES?'Часть меток скрыта':'',
      missing?'Без координат · '+missing:''].filter(Boolean).join(' · ');
    caption.replaceChildren(div('rq-trip-kind',baseLabel),div('',legend));
    if(selected&&(!progressOnly||detail.hidden)){
      detail.hidden=false;
      detail.append(div('rq-trip-dot'),div('rq-trip-name',tripName(selected)+(point?' · точка '+point:'')));
      if(selected.courier)detail.append(button('Открыть карточку',()=>{track('card_open');card=active;render(false)},'rq-trip-open'));
      detail.style.setProperty('--trip','var(--rq-trip-'+selected.index+')');
    }
    if(!mock&&!mapUnavailable&&anchor){
      if(!source)source=cardURL(anchor);
      native.show(source,'map',painted,active,fit);
    }else native.stop();
    if(!native.visible)showPreview(painted,fit);
  }
  async function load(){
    if(!current()||dayMode)return;
    const tokens=input.value.trim().split(/\s+/),dateValue=date.value;
    const typed=tokens.length===1?id(tokens[0]):'';
    const refs=typed?[]:tokens.map(t=>parseLink(t,scopeCompany,depot,dateValue));
    if(!validDate(dateValue)||!typed&&(!refs.length||refs.some(r=>!r))){
      notice.textContent='Укажите ID курьера или ссылки из текущей компании и выбранного склада с корректной датой.';return;
    }
    const courier=typed||refs[0].courier,chosen=refs[0]?.date||dateValue;
    if(refs.some(r=>r.courier!==courier||r.date!==chosen)){
      notice.textContent='За один раз можно выбрать рейсы одного курьера за одну дату.';return;
    }
    track('route_courier');
    const loaded=timed('courier_loaded');
    const same=scope?.courier===courier&&scope?.date===chosen;
    const keep=same&&typed&&items.length?[...visible]:null;
    const oldFocus=same&&typed?active:'';
    if(same&&typed)refs.push(...pinned);
    clear();scope={company:scopeCompany,courier,date:chosen,depot};pinned=refs;links=[...new Set(refs.map(r=>r.route))];
    input.value=courier;date.value=chosen;reset.hidden=false;
    const controller=task=new AbortController(),timeout=setTimeout(()=>controller.abort(),20000);
    const valid=()=>current()&&task===controller;
    notice.textContent='Загружаю рейсы…';submit.textContent='Обновить';
    try{
      const result=mock?sample(courier):await loadRoutes(scope,controller.signal);
      if(!valid())return;
      if(controller.signal.aborted)throw Error('timeout');
      loaded();items=result;
      notice.textContent=mock?'Демонстрационные рейсы, без подключения к кабинету.':'';
      if(!items.length){notice.textContent='На выбранную дату нет доступных рейсов.';return}
      if(links.some(link=>!items.some(r=>r.route===link)))
        notice.textContent='Часть маршрутов по ссылкам не найдена в доступных рейсах.';
    }catch(err){
      if(!valid())return;
      loaded(controller.signal.aborted?'timeout':['access','format','limit'].includes(err.message)?err.message:'unavailable');
      const fallback=new Map();
      for(const row of [...dashboardLinks(),...refs])if(row.date===chosen&&row.courier===courier)fallback.set(row.route,row);
      items=[...fallback.values()].map(({route,depot})=>({route,depot,number:route,partial:true,count:0,points:[]}));
      const msg={access:'Сервис не разрешил загрузить рейсы.',format:'Не удалось проверить ответ сервиса.',limit:'Слишком много точек или рейсов для одной карты.'};
      notice.textContent=(controller.signal.aborted?'Сервис не ответил за 20 секунд.':msg[err.message]||'Не удалось загрузить рейсы.')+
        (items.length?' Доступны только карточки по найденным ссылкам. Список может быть неполным.':' Проверьте доступ или вставьте ссылки на карточки.');
      if(!items.length)return;
    }finally{clearTimeout(timeout)}
    items.sort(byDeparture);
    let depotMismatch=false;
    items.forEach((r,i)=>{
      r.courier=courier;r.index=i%colors.length;
      const hint=refs.find(t=>t.route===r.route&&t.depot!=='all')?.depot;
      if(r.depot==='all'&&hint)r.depot=hint;
      else if(hint&&hint!==r.depot&&!r.partial)depotMismatch=true;
    });
    if(depotMismatch)notice.textContent+=' Склад в ссылке отличается от данных рейса. Использован склад из кабинета.';
    active=items.find(r=>r.route===(oldFocus||links[0]))?.route||items[0].route;
    const ids=items.map(r=>r.route),retained=keep&&ids.filter(k=>keep.includes(k));
    showSet(retained&&(retained.length||!keep.length)?retained:ids);
    if(!host.closest('[popover]')&&host.getBoundingClientRect().top<65)
      host.closest('.rq-section-trips')?.scrollIntoView?.({block:'start'});
  }
  function repaint(){
    (isDark()?darkColors:colors).forEach((color,i)=>root.style.setProperty('--rq-trip-'+i,color));
    preview?.draw();native.repaint();
  }
  document.addEventListener('rq-theme-change',repaint);
  clear();options();changeMode(true);repaint();
  if(mock)loadDay();
  return ()=>{
    document.removeEventListener('visibilitychange',visibility);
    document.removeEventListener('rq-theme-change',repaint);
    lifetime.stop();clear();
  };
}
globalThis.RQWorkday.mapLifetime=mapLifetime;
globalThis.RQWorkday.trips=trips;
})();
