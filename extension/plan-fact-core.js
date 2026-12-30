(()=>{
'use strict';
const app=globalThis.RQWorkday;
const check=(v,m='format')=>{if(!v)throw Error(m)};
const finite=Number.isFinite;
const kinds=['mobile_app','gps_tracker','unknown'];
function midnight(day){
  check(typeof day==='string'&&/^(20\d\d)-\d\d-\d\d$/.test(day)&&finite(Date.parse(day))&&
    new Date(day).toISOString().slice(0,10)===day,'date');
  return Date.parse(day+'T00:00:00+03:00')/1000;
}
function card(link){
  try{
    const u=new URL(link);
    const m=/^\/courier\/companies\/([1-9]\d{0,18})\/depots\/(all|[1-9]\d{0,18})\/couriers\/([1-9]\d{0,18})\/routes\/([1-9]\d{0,18})\/?$/.exec(u.pathname);
    if(u.origin!=='https://yandex.ru'||u.username||u.password||!m||u.searchParams.getAll('date').length!==1)return null;
    const day=u.searchParams.get('date'),start=midnight(day);
    return {company:m[1],depot:m[2],courier:m[3],route:m[4],day,start,key:[...m.slice(1),day].join('/')};
  }catch{return null}
}
function verifySequence(items,start){
  check(items.length>0&&items.length<=12000);
  let prev=items[0].start;
  for(const s of items){
    check(finite(s.start)&&finite(s.end)&&s.start>=start&&s.end<=start+86400,'window');
    check(s.start===prev&&s.end>s.start);
    prev=s.end;
  }
  return items;
}
function nodeType(v){return ['depot','location','break'].includes(v)?v:'other'}
function savedPlan(p,date){
  check(p?.date===date,'date');
  check(Array.isArray(p.segments)&&p.segments.length<=12000);
  return verifySequence(p.segments.map(s=>{
    check(s&&['travel','service','wait'].includes(s.kind)&&finite(s.start)&&finite(s.end)&&
      finite(s.sec)&&Math.abs(s.end-s.start-s.sec*1000)<2);
    return {kind:s.kind,start:s.start/1000,end:s.end/1000,node:nodeType(s.node),
      index:Number.isInteger(s.index)&&s.index>0&&s.index<=4000?s.index:0};
  }),midnight(date));
}
function solution(result,idx,date){
  check(result?.options?.date===date,'date');
  check([3,'3'].includes(result.options.time_zone)&&!result.options.absolute_time,'window');
  check(Array.isArray(result.routes)&&Number.isSafeInteger(idx)&&idx>=0&&idx<result.routes.length,'route');
  const record=result.routes[idx], nodes=record?.route,zero=midnight(date),out=[];
  check(Array.isArray(nodes)&&nodes.length>0,'empty_route');
  check(nodes.length<=4000,'size');
  const add=(kind,a,b,node,index)=>{
    check(finite(a)&&finite(b)&&b>=a);
    if(b>a)out.push({kind,start:zero+a,end:zero+b,node:nodeType(node),index});
  };
  const agrees=(v,x)=>check(finite(v)&&v>=0&&Math.abs(x-v)<=1,'duration');
  let last,stop,point=0;
  for(const s of nodes){
    check(s&&finite(s.arrival_time_s)&&finite(s.departure_time_s),'point_time');
    const a=s.arrival_time_s,c=s.departure_time_s,raw=s.service_start_time_s;
    const wait=s.waiting_duration_s??0;
    check(finite(wait)&&wait>=0,'point_time');
    const b=raw==null?a+wait:typeof raw==='string'&&/^\d+(?:\.\d+)?$/.test(raw.trim())?Number(raw):raw;
    check(finite(b)&&a<=b&&b<=c,'point_time');
    check(a>=0&&c<=86400,'window');
    if(s.waiting_duration_s!=null)agrees(wait,b-a);
    const type=s.node?.type,index=type==='location'?++point:0;
    // A continuation can repeat the entire stop, or start when the first order's wait ends.
    // Only collapse shared time when the solver marks it and both service boundaries agree.
    if(s.multi_order===true&&last!=null&&a<last){
      check(index&&stop&&a>=stop.arrival&&b===stop.service&&c===last&&
        (s.transit_duration_s==null||s.transit_duration_s===0),'plan_overlap');
      for(let j=stop.offset;j<out.length;j++){
        if(out[j].kind==='service'||a===stop.arrival)out[j].lastIndex=index;
      }
      continue;
    }
    if(last!=null){
      check(a>=last,'plan_overlap');
      add('travel',last,a);
      if(s.transit_duration_s!=null)agrees(s.transit_duration_s,a-last);
    }
    stop=index?{arrival:a,service:b,offset:out.length}:null;
    add('wait',a,b,type,index);add('service',b,c,type,index);last=c;
  }
  check(out.length,'empty_route');
  verifySequence(out,zero);
  if(record.metrics){
    for(const [kind,key] of [['travel','transit'],['wait','waiting'],['service','service']]){
      const v=record.metrics['total_'+key+'_duration_s'];
      if(v!=null)agrees(v,total(out,kind));
    }
    if(record.metrics.total_duration_s!=null)agrees(record.metrics.total_duration_s,last-nodes[0].arrival_time_s);
  }
  return out;
}
function meters(a,b){
  const k=Math.PI/180;
  const h=Math.sin((a.lat-b.lat)*k/2)**2+Math.cos(a.lat*k)*Math.cos(b.lat*k)*Math.sin((a.lon-b.lon)*k/2)**2;
  return 12742000*Math.asin(Math.min(1,Math.sqrt(h)));
}
const total=(list,kind)=>list.reduce((v,s)=>v+(s.kind===kind?s.end-s.start:0),0);
function classify(pts,withTrace){
  // Keep the original timestamps. Adjacent GPS sources must never share an interval.
  const speed=(a,b)=>3.6*meters(a,b)/(b.t-a.t);
  const usable=p=>!p.bad;
  const kept=[];
  for(let i=0;i<pts.length;i++){
    const a=kept.at(-1),b=pts[i],c=pts[i+1];
    if(a&&c&&usable(a)&&usable(b)&&usable(c)&&c.t-a.t<=300&&speed(a,b)>160&&speed(b,c)>160&&speed(a,c)<=160)continue;
    kept.push(b);
  }
  const spans=[];
  for(let i=0;i<kept.length-1;i++){
    const a=kept[i],b=kept[i+1],d=meters(a,b),dt=b.t-a.t;
    const kind=a.bad||b.bad||dt>300||d*3.6>160*dt?'gap':
      d>Math.max(10,(a.noise+b.noise)/2)&&(d*3.6>=3*dt||d>50)?'move':'uncertain';
    spans.push({start:a.t,end:b.t,kind});
  }
  // With at most one observation per second, each failed stop test looks ahead at most 180 s.
  // A successful test consumes the whole cluster and never crosses missing observations.
  for(let i=0;i<spans.length;){
    let j=i;
    while(j<spans.length&&spans[j].kind!=='gap'&&meters(kept[i],kept[j+1])<=50)j++;
    if(j-i>=2&&kept[j].t-kept[i].t>=180){
      for(;i<j;i++)spans[i].kind='stop';
    }else i++;
  }
  for(let i=0;i<spans.length;i++){
    if(spans[i].kind!=='uncertain')continue;
    let a=i,b=i+1;
    const can=k=>spans[k]?.kind==='move'||spans[k]?.kind==='uncertain';
    while(a>0&&can(a-1)&&kept[i].t-kept[a-1].t<=15)a--;
    while(b<spans.length&&can(b)&&kept[b+1].t-kept[i+1].t<=15)b++;
    const d=meters(kept[a],kept[b]);
    if(d>Math.max(10,(kept[a].noise+kept[b].noise)/2)&&d*3.6>=3*(kept[b].t-kept[a].t))spans[i].kind='move';
  }
  const result=[];
  for(const s of spans){
    const p=result.at(-1);
    if(p&&p.kind===s.kind)p.end=s.end;
    else result.push(s);
  }
  return {spans:result,trace:withTrace?kept:undefined,count:kept.length};
}
function sources(rows,ctx,withTrace=false){
  check(Array.isArray(rows)&&rows.length<=60000,'size');
  const pools=new Map(),reports=[];
  let rejected=0;
  for(const row of rows){
    const t=row?.timestamp,s=row?.source??'unknown';
    if(!finite(t)||t<ctx.start||t>=ctx.start+86400||!kinds.includes(s)||
      !finite(row.lat)||!finite(row.lon)||Math.abs(row.lat)>90||Math.abs(row.lon)>180||
      (row.company_id!=null&&String(row.company_id)!==ctx.company)||
      (row.route_id!=null&&String(row.route_id)!==ctx.route)){
      rejected++;continue;
    }
    if(!pools.has(s))pools.set(s,new Map());
    const set=pools.get(s),second=Math.floor(t),old=set.get(second);
    if(old){
      if(old.t===t&&(old.lat!==row.lat||old.lon!==row.lon))old.bad=true;
      continue;
    }
    const acc=row.accuracy??10;
    set.set(second,{lat:row.lat,lon:row.lon,t,bad:!finite(acc)||acc<0||acc>100,noise:Math.min(acc,40)});
  }
  for(const [name,set] of pools){
    if(set.size<2)continue;
    const points=[...set.values()].sort((a,b)=>a.t-b.t);
    const {spans,count,trace}=classify(points,withTrace);
    reports.push({name,count,spans,trace,coverage:spans.at(-1).end-spans[0].start-total(spans,'gap')});
  }
  return {rejected,reports:reports.sort((a,b)=>b.coverage-a.coverage||b.count-a.count)};
}
function overlap(plan,actual){
  const hits=[];
  for(let i=0,j=0;i<plan.length&&j<actual.length;){
    const p=plan[i],a=actual[j],start=Math.max(p.start,a.start),end=Math.min(p.end,a.end);
    if(p.kind==='travel'&&a.kind==='stop'&&end-start>=180)hits.push({start,end});
    if(p.end<=a.end)i++;else j++;
  }
  return hits.sort((a,b)=>(b.end-b.start)-(a.end-a.start));
}
function at(list,t){
  let lo=0,hi=list.length;
  while(lo<hi){
    const mid=(lo+hi)>>1;
    if(list[mid].end<=t)lo=mid+1;else hi=mid;
  }
  return list[lo]?.start<=t?list[lo]:null;
}
app.planCore={card,midnight,savedPlan,solution,sources,total,overlap,at,check};
})();
