(()=>{
'use strict';
const app=globalThis.RQWorkday;
const {check,sources,solution}=app.planCore;
const root='https://courier.yandex.ru/api/',work=root+'logistician-workplace/v1/';
async function read(url,signal,limit){
  signal.throwIfAborted();
  const response=await fetch(url,{method:'GET',mode:'cors',credentials:'include',redirect:'error',
    referrerPolicy:'no-referrer',cache:'no-store',signal});
  if(response.status!==200)throw Error([401,403].includes(response.status)?'access':
    response.status===429?'rate':[404,410].includes(response.status)?'missing':'network');
  check(response.body&&Number(response.headers.get('content-length'))<=limit,'size');
  const stream=response.body.getReader(),decoder=new TextDecoder();
  let json='',n=0;
  for(;;){
    const {value,done}=await stream.read();
    if(done)break;
    n+=value.length;
    if(n>limit){await stream.cancel();throw Error('size')}
    json+=decoder.decode(value,{stream:true});
  }
  signal.throwIfAborted();
  return JSON.parse(json+decoder.decode());
}
function parseLink(text){
  check(typeof text==='string'&&text.length<=2048,'url');
  const raw=text.trim();
  check(/^https:\/\//i.test(raw)&&!/[\x00-\x20\x7f\\]/.test(raw),'url');
  let url;
  try{url=new URL(raw)}catch{throw Error('url')}
  // The UI stores window parameters before the fragment. Never use the pasted URL for a request.
  check(url.origin==='https://yandex.ru'&&!url.username&&!url.password&&
    /^\/courier\/mvrp-map\/?$/.test(url.pathname)&&!url.searchParams.has('route'),'url');
  const m=/^#([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\?route=(0|[1-9]\d{0,4})$/i.exec(url.hash);
  check(m,'url');
  return {id:m[1].toLowerCase(),idx:Number(m[2])};
}
async function plan(ctx,link,signal){
  const {id,idx}=parseLink(link);
  const scope=await read(work+'task-history/companies/'+ctx.company+'/fetch-tasks?task_id='+id,signal,1024*1024);
  const task=Array.isArray(scope?.results)&&scope.results.find(t=>t?.task_id===id);
  check(task&&(scope.company_id==null||String(scope.company_id)===ctx.company)&&
    (task.company_id==null||String(task.company_id)===ctx.company),'company');
  const res=await read(work+'solver-task/fetch-result/'+id+'?lang=ru',signal,16*1024*1024);
  check(res?.result&&!res.error,'missing');
  const opt=res.result.options;
  for(const item of [res,res.result,opt,res.result.routes?.[idx]]){
    if(item?.company_id!=null)check(String(item.company_id)===ctx.company,'company');
  }
  check(res.task_id==null||res.task_id===id,'company');
  const spans=solution(res.result,idx,ctx.day);
  const record=res.result.routes[idx],orders=record.metrics?.total_served_orders;
  return {planOrigin:'manual',plan:spans,planLabel:'Маршрут '+(idx+1)+' в решении · по ссылке',
    count:record.route.length,orderCount:Number.isSafeInteger(orders)&&orders>=0?orders:null};
}
async function gps(ctx,signal,progress){
  const {company,route,start}=ctx,end=Math.min(start+86400,Math.floor(Date.now()/1000)-5);
  check(end>start,'future');
  const all=[];
  let rejected=0;
  for(let a=start;a<end;a+=7200){
    const b=Math.min(a+7200,end);
    progress(1+(a-start)/7200,Math.ceil((end-start)/7200));
    const page=await read(root+'v2/companies/'+company+'/routes/'+route+'/courier-positions?from='+a+'&to='+b,signal,6*1024*1024);
    check(Array.isArray(page));check(all.length+page.length<=60000,'size');
    for(const row of page){
      if(!Number.isFinite(row?.timestamp)||row.timestamp<a||row.timestamp>b){rejected++;continue}
      if(row.timestamp<end)all.push({lat:row.lat,lon:row.lon,timestamp:row.timestamp,source:row.source,accuracy:row.accuracy,route_id:row.route_id,company_id:row.company_id});
    }
  }
  const fact=sources(all,ctx);
  fact.rejected+=rejected;
  return fact;
}
// Public route-plan-info is a date/depot list. Only an explicit null on the exact row means "no plan".
const numericId=x=>Number.isSafeInteger(x)&&x>0?String(x):typeof x==='string'&&/^[1-9]\d{0,18}$/.test(x)?x:'';
const optionalCompany=(v,ctx)=>v?.company_id==null||numericId(v.company_id)===ctx.company;
const matchDate=(item,ctx)=>item.date===ctx.day&&optionalCompany(item,ctx);
const infoSize=1000,detailSize=500,autoPages=3;
async function stored(ctx,signal,{auto=false}={}){
  const u=new URL(root+'v1/companies/'+ctx.company+'/route-plan-info');
  u.searchParams.set('start_date',ctx.day);u.searchParams.set('end_date',ctx.day);
  if(ctx.depot!=='all')u.searchParams.set('depot_id',ctx.depot);
  u.searchParams.set('per_page',infoSize);
  let prev=0n;
  for(let page=1;page<=20;page++){
    u.searchParams.set('page',page);
    const rows=await read(u.href,signal,2*1024*1024);
    check(Array.isArray(rows)&&rows.length<=infoSize);
    let found;
    for(const row of rows){
      const id=numericId(row?.id);
      check(id&&BigInt(id)>prev&&matchDate(row,ctx));
      prev=BigInt(id);
      if(id===ctx.route)found=row;
    }
    if(found){
      check(Object.hasOwn(found,'plan_metrics'));
      const m=found.plan_metrics;
      if(m===null)return {status:'absent'};
      check(m&&typeof m==='object'&&!Array.isArray(m));
      const amount=m.orders_count,meters=m.total_transit_distance_m,seconds=m.total_duration?.value;
      const valid=v=>Number.isFinite(v)&&v>=0;
      check(amount==null||(Number.isSafeInteger(amount)&&amount>=0));
      check(meters==null||valid(meters));
      check(m.total_duration==null||valid(seconds));
      check(['orders_count','total_transit_distance_m','total_duration'].some(key=>Object.hasOwn(m,key)));
      return {status:'present',amount,meters,seconds};
    }
    if(rows.length<infoSize||prev>BigInt(ctx.route))break;
    if(auto&&page===autoPages)throw Error('budget');
  }
  return {status:'unknown'};
}
// The analytics endpoint has no single-route filter. Never request every depot.
// Resolve the card's depot explicitly if opened through /depots/all/.
async function singleDepot(ctx,signal){
  if(ctx.depot!=='all')return ctx.depot;
  const list=await read(root+'v1/companies/'+ctx.company+'/route-info?route_id='+ctx.route+'&page=1&per_page=1',signal,4*1024*1024);
  const m=Array.isArray(list)&&list.length===1&&list[0]?.meta,d=numericId(m?.planning_area?.id);
  check(m&&d&&numericId(m.id)===ctx.route&&matchDate(m,ctx)&&numericId(m.courier?.id)===ctx.courier,'scope');
  return d;
}
function asPlan(ctx,metrics,nodes){
  check(nodes.length>0&&nodes.length<=4000,'no_details');
  nodes.sort((a,b)=>a.pos-b.pos);
  const spans=[];
  let last,orders=0,dist=0;
  for(let i=0;i<nodes.length;i++){
    const {pos,start,end,type,distance}=nodes[i];
    check(pos===i&&Number.isSafeInteger(start)&&Number.isSafeInteger(end)&&start<=end,'no_details');
    check(start>=ctx.start&&end<=ctx.start+86400,'window');
    check(Number.isFinite(distance)&&distance>=0,'no_details');
    check(['order','depot','garage'].includes(type),'no_details');
    dist+=distance;
    if(type==='order')orders++;
    // The node report has no multi_order flag. Overlay only identical visits with no additional distance.
    const previous=nodes[i-1];
    if(type==='order'&&previous?.type==='order'&&start===previous.start&&end===last&&end>start&&distance===0){
      spans.at(-1).lastIndex=orders;
      continue;
    }
    if(last!=null){
      check(start>=last,'no_details');
      if(start>last)spans.push({kind:'travel',start:last,end:start});
    }
    // A stored visit does not expose a distinct service start. Do not invent a wait/service split.
    if(end>start)spans.push({kind:'visit',start,end,node:type,index:type==='order'?orders:0});
    last=end;
  }
  check(spans.length&&metrics.amount===orders&&Number.isFinite(metrics.seconds)&&
    Math.abs(last-nodes[0].start-metrics.seconds)<=1&&Number.isFinite(metrics.meters)&&
    Math.abs(dist-metrics.meters)<=1,'stale');
  return spans;
}
async function storedTimeline(ctx,metrics,signal,{auto=false}={}){
  check(metrics?.status==='present','no_details');
  const depot=await singleDepot(ctx,signal),nodes=[];
  const u=new URL(root+'v1/analytics/companies/'+ctx.company+'/plan-fact/nodes');
  u.searchParams.set('start_date',ctx.day);u.searchParams.set('end_date',ctx.day);
  u.searchParams.set('depot_ids',depot);u.searchParams.set('per_page',detailSize);
  let zone;
  for(let page=1;page<=12;page++){
    u.searchParams.set('page',page);
    const data=await read(u.href,signal,4*1024*1024).catch(err=>{
      if(err.message==='access')throw Error('report_access');
      throw err;
    });
    check(Array.isArray(data?.data)&&data.data.length<=detailSize&&optionalCompany(data,ctx));
    for(const row of data.data){
      if(numericId(row?.route?.id)!==ctx.route)continue;
      check(matchDate(row.route,ctx)&&optionalCompany(row,ctx)&&numericId(row.depot?.id)===depot&&
        numericId(row.courier?.id)===ctx.courier,'scope');
      const p=row.plan;
      if(p===null)continue;
      check(p&&Number.isSafeInteger(p.sequence_pos)&&Number.isSafeInteger(p.arrival_time?.value),'no_details');
      if(zone===undefined){
        zone=row.depot.timezone;
        check(typeof zone==='string'&&zone.length>0&&zone.length<=80,'window');
        const parts=new Intl.DateTimeFormat('en-GB',{timeZone:zone,hourCycle:'h23',hour:'2-digit',minute:'2-digit'});
        check(parts.format(ctx.start*1000)==='00:00'&&parts.format((ctx.start+86399)*1000)==='23:59','window');
      }
      check(zone===row.depot.timezone,'window');
      nodes.push({pos:p.sequence_pos,type:p.type,start:p.arrival_time.value,end:p.departure_time?.value,distance:p.transit_distance_m});
    }
    if(data.data.length<detailSize){
      const plan=asPlan(ctx,metrics,nodes);
      return {plan,planLabel:'План из отчёта',planOrigin:'report'};
    }
    // Even a complete-looking sequence may be followed by extra nodes on later pages.
    if(auto&&page===autoPages)throw Error('budget');
  }
  throw Error('detail_size');
}
app.planApi={gps,plan,parseLink,stored,storedTimeline};

})();
