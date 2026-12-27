(()=>{
'use strict';
// Positions are scoped to a route by the server. Only geometry and status survive in this tab.
const H=3600,GAP=300,BATCH=24,BUDGET=120000;
const epoch=t=>Number.isFinite(t)&&t>946684800&&t<1e10?Math.floor(t):0;
function depotStart(date,clock,zone){
  const m=/^(?:(-?\d{1,2})\.)?([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(clock);
  if(!m||!zone)return 0;
  try{
    const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',
      hour:'2-digit',hourCycle:'h23',minute:'2-digit',second:'2-digit'});
    const wall=Date.parse(date+'T00:00:00Z')/1000+Number(m[1]||0)*24*H+(+m[2])*H+(+m[3])*60+Number(m[4]||0);
    let at=wall;
    for(let i=0;i<3;i++){
      const p=Object.fromEntries(fmt.formatToParts(new Date(at*1000)).map(x=>[x.type,x.value]));
      const seen=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second)/1000;
      if(seen===wall)return at;
      at+=wall-seen;
    }
  }catch{}
  return 0;
}
function timing(m,nodes,zone){
  const first=epoch(m.track_start_timestamp),last=epoch(m.last_update_info?.courier_position?.time?.value);
  if(first)return {from:first,last};
  const clock=depotStart(m.date,m.route_start,m.planning_area?.time_zone||zone);
  if(clock)return {from:clock-4*H,last,estimated:true};
  let min=Infinity;
  for(const node of nodes){
    const windows=node?.value?.time_windows;
    if(Array.isArray(windows))for(const range of windows){
      const t=epoch(range?.start?.value);
      if(t)min=Math.min(t,min);
    }
  }
  return {from:Number.isFinite(min)?min-5*H:0,last,estimated:true};
}
function geometry(raw,partial=false){
  const segments=[],sources=new Set();
  let prev=null,line,count=0,gaps=0;
  raw.sort((a,b)=>a.source.localeCompare(b.source)||a.t-b.t);
  for(const p of raw){
    const same=prev&&p.source===prev.source;
    if(same&&prev.t===p.t&&p.lat===prev.lat&&p.lon===prev.lon)continue;
    const split=same&&(p.t-prev.t>GAP||p.t===prev.t);
    if(!same||split){
      if(split)gaps++;
      line=[];segments.push(line);sources.add(p.source);
    }
    line.push([p.lat,p.lon]);count++;prev=p;
  }
  for(let i=0;i<segments.length;i++){
    const path=segments[i],start=path[0];
    if(path.length>1&&path.every(p=>p[0]===start[0]&&p[1]===start[1]))segments[i]=[start];
  }
  const lines=segments.filter(s=>s.length>1).length;
  return {status:partial?'partial':!count?'empty':lines?'ok':'isolated',segments,count,gaps,lines,sources:[...sources]};
}
// Synthetic street bends belong to the standalone example only.
function example(row){
  const raw=[];
  let t=1000;
  for(let i=1;i<row.points.length;i++){
    const [a,b]=row.points[i-1],[x,y]=row.points[i];
    const bend=((+row.route+i)%2?1:-1)*.0011;
    const mid=(b+y)/2+bend;
    const corners=[[a,b],[a+bend,mid],[x-bend,mid],[x,y]];
    for(let j=1;j<corners.length;j++){
      const [lat,lon]=corners[j-1],[endLat,endLon]=corners[j];
      for(let k=0;k<5;k++)raw.push({source:'mobile_app',t:t+=15,lat:lat+(endLat-lat)*k/5,lon:lon+(endLon-lon)*k/5});
    }
  }
  const last=row.points.at(-1);
  if(last)raw.push({source:'mobile_app',t:t+15,lat:last[0],lon:last[1]});
  return geometry(raw);
}
function manager({company,mock,readPage,coordinate,current,notify}){
  let queue=[],running=new Map(),paused='',timer,selected=new Set(),revision=0;
  const valid=(r,job)=>current()&&selected.has(r)&&running.get(r)===job&&!job.cancelled;
  let hidden=false,dirty=false;
  function paint(){
    dirty=true;
    if(hidden||timer)return;
    timer=setTimeout(()=>{
      timer=null;
      if(!hidden&&current()){dirty=false;notify()}
    },120);
  }
  function setHidden(value){
    if(hidden===value)return;
    hidden=value;
    if(hidden)return;
    for(const job of running.values())job.resume?.();
    pump();
    if(dirty)paint();
  }
  function arm(job,ms){
    job.deadline=Date.now()+ms;
    job.timeout=setTimeout(()=>job.controller.abort(),ms);
  }
  // Finish an outstanding HTTP request, then park between windows. Waiting for the
  // tab to become visible must not spend the remaining request time or repeat a window.
  async function waitForTab(r,job){
    clearTimeout(job.timeout);
    const remaining=Math.max(0,job.deadline-Date.now());
    while(hidden&&valid(r,job))await new Promise(resolve=>{job.resume=resolve});
    job.resume=null;
    if(valid(r,job))arm(job,remaining);
  }
  function stop(r){
    const job=running.get(r);
    if(job){
      job.cancelled=true;clearTimeout(job.timeout);job.controller.abort();
      running.delete(r);job.resume?.();
    }
    if(r.gps?.status==='loading')delete r.gps;
  }
  function reset(){
    revision++;clearTimeout(timer);timer=null;dirty=false;
    for(const r of selected){stop(r);delete r.gps}
    queue=[];selected.clear();paused='';
  }
  function pause(reason){
    paused=reason;
    for(const r of queue)delete r.gps;
    queue=[];
  }
  async function fetchTrip(r,job){
    const {from,last}=r.timing||{};
    if(!from)return {status:'unknown'};
    const now=Math.floor(Date.now()/1000)-5;
    if(from>now)return {status:'future'};
    const end=Math.min(now,last>=from?last+1:now);
    const to=Math.min(end,from+36*H);
    const chunks=[];
    for(let b=to;b>from;b-=2*H)chunks.push([Math.max(from,b-2*H),b]);
    const raw=[];
    const truncated=to<end;
    let incomplete=false;
    for(const [a,b] of chunks){
      if(hidden)await waitForTab(r,job);
      if(!valid(r,job))return;
      if(paused){incomplete=true;break}
      const url=new URL('https://courier.yandex.ru/api/v2/companies/'+company+'/routes/'+r.route+'/courier-positions');
      url.searchParams.set('from',a);url.searchParams.set('to',b);
      let data;
      try{
        data=await readPage(url,job.controller.signal);
      }catch(err){
        if(!valid(r,job))return;
        if(!job.controller.signal.aborted)pause(['access','rate'].includes(err.message)?err.message:'network');
        if(!raw.length)return {status:job.controller.signal.aborted?'timeout':err.message==='access'?'denied':err.message==='rate'?'rate':'failed'};
        incomplete=true;break;
      }
      if(!valid(r,job))return;
      if(data.length+raw.length>60000)return {status:'limit'};
      for(const p of data){
        const time=p?.timestamp??p?.time,t=epoch(time);
        if(!t||!coordinate(p)||p.route_id!=null&&String(p.route_id)!==r.route||
           p.company_id!=null&&String(p.company_id)!==company||
           p.source!=null&&!['mobile_app','gps_tracker'].includes(p.source)){
          incomplete=true;continue;
        }
        if(t<a||t>b)continue;
        raw.push({t:time,lat:p.lat,lon:p.lon,source:p.source||'unknown'});
      }
    }
    const result=geometry(raw,incomplete||truncated);
    if(truncated)result.truncated=true;
    return result;
  }
  function pump(){
    while(!hidden&&!paused&&queue.length&&running.size<3&&current()){
      const r=queue.shift(),job={controller:new AbortController()},stamp=revision;
      running.set(r,job);
      arm(job,30000);
      fetchTrip(r,job).then(result=>{
        if(!valid(r,job)||!result)return;
        let size=result.count||0,parts=result.segments?.length||0;
        for(const row of selected){size+=row.gps?.count||0;parts+=row.gps?.segments?.length||0}
        r.gps=size>BUDGET||parts>3000?{status:'limit'}:result;
      }).catch(()=>{if(valid(r,job)){r.gps={status:'failed'};pause('network')}}).finally(()=>{
        clearTimeout(job.timeout);
        if(stamp!==revision||running.get(r)!==job)return;
        running.delete(r);pump();paint();
      });
    }
  }
  function sync(rows,more=false,focus=''){
    const fresh=new Set(rows);
    for(const row of selected)if(!fresh.has(row)){stop(row);delete row.gps}
    const added=rows.filter(r=>!selected.has(r));selected=fresh;
    queue=queue.filter(r=>fresh.has(r));
    if(!rows.length||more)paused='';
    if(paused)return;
    const first=focus&&rows.find(r=>r.route===focus);
    const candidates=(more?rows:added).filter(r=>!r.gps&&r!==first);
    // An untrackable focus must never displace a route with usable GPS.
    if(first&&!first.gps&&!mock){
      if(first.partial||!first.timing?.from)first.gps={status:'unknown'};
      else if(first.timing.from>Math.floor(Date.now()/1000)-5)first.gps={status:'future'};
    }
    if(first&&!first.gps){
      // A focus change can reach beyond this batch. Trade only a waiting slot,
      // never an in-flight request. The displaced route remains eligible for More.
      if(queue.length&&(!added.includes(first)||queue.length+running.size>=BATCH))delete queue.pop().gps;
      candidates.unshift(first);
    }
    for(const r of candidates.slice(0,Math.max(0,BATCH-queue.length-running.size))){
      if(mock){r.gps=example(r);continue}
      if(r.partial||!r.timing?.from){r.gps={status:'unknown'};continue}
      r.gps={status:'loading'};queue.push(r);
    }
    const index=first?queue.indexOf(first):-1;
    if(index>0)queue.unshift(queue.splice(index,1)[0]);
    pump();
  }
  return {sync,reset,setHidden,get paused(){return paused},batch:BATCH};
}
const labels={loading:'Загружаю GPS…',unknown:'Нет времени отслеживания',empty:'Нет записей GPS',future:'Трекинг ещё не начался',
  denied:'Нет доступа к GPS',rate:'Лимит запросов GPS',timeout:'Тайм-аут GPS',failed:'Ошибка загрузки GPS',
  limit:'Слишком много позиций',isolated:'Только отдельные позиции',partial:'Неполные данные GPS'};
function describe(track){
  if(!track)return 'GPS ещё не загружен';
  if(track.truncated)return 'Неполный трек · первые 36 ч';
  if(labels[track.status])return labels[track.status];
  const kind=track.sources.length>1?'Несколько источников':track.sources[0]==='gps_tracker'?'GPS-трекер':track.sources[0]==='mobile_app'?'Приложение':'GPS';
  return kind+' · '+track.count+' поз.'+(track.gaps?' · разрывов '+track.gaps:'');
}
globalThis.RQWorkday.gps={timing,manager,describe};
})();
