'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
globalThis.RQWorkday={};
for(const name of ['core','file','api'])require('../extension/plan-fact-'+name+'.js');
const {sources,solution,overlap,total,at,card,midnight}=RQWorkday.planCore;
const {gps,plan,parseLink}=RQWorkday.planApi;
const url='https://yandex.ru/courier/companies/101/depots/all/couriers/17/routes/27?date=2026-06-08';
const ctx=card(url),start=ctx.start;
// Model a completed day independently of the CI clock.
const systemNow=Date.now;
Date.now=()=> (start+2*86400)*1000;
test.after(()=>{Date.now=systemNow});
const row=(delta,lat=55,source='mobile_app')=>({timestamp:start+delta,lat,lon:23,source});
const id='11111111-2222-3333-4444-555555555555';
const link='https://yandex.ru/courier/mvrp-map#'+id+'?route=1';
const make=()=>({options:{time_zone:3,date:ctx.day},routes:[{},{
 route:[{node:{type:'depot'},arrival_time_s:0,service_start_time_s:0,departure_time_s:60,waiting_duration_s:0},
 {node:{type:'location'},arrival_time_s:600,service_start_time_s:650,departure_time_s:750,transit_duration_s:540,waiting_duration_s:50}],
 metrics:{total_duration_s:750,total_transit_duration_s:540,total_waiting_duration_s:50,total_service_duration_s:160}
}]});
test('card scoped by exact company, courier, route and date',()=>{
 assert.equal(ctx.route,'27');assert.equal(ctx.company,'101');
 for(const bad of [url.replace('yandex.ru','bad.invalid'),url+'&date=2026-06-08',url.replace('06-08','02-30'),url.split('?')[0],url.replace('27?','27x?')])assert.equal(card(bad),null);
});
test('manual route from exact URL, no implicit first route',()=>{
 assert.equal(parseLink(link).idx,1);
 for(const bad of [link.split('?')[0],link.replace('yandex.ru','yandex.ru.evil.invalid'),link+'&x=y',link.replace('=1','=-1')])assert.throws(()=>parseLink(bad),/url/);
});
test('plan, wait and transit are distinct; reject bad times and wrong day',()=>{
 const sol=make(),p=solution(sol,1,ctx.day);assert.equal(total(p,'travel'),540);assert.equal(total(p,'service'),160);
 assert.equal(at(p,start+600).kind,'wait');assert.equal(at(p,start+750),null);
 assert.throws(()=>solution(sol,0,ctx.day));assert.throws(()=>solution(sol,1,'2026-06-07'),/date/);
 sol.options.time_zone=4;assert.throws(()=>solution(sol,1,ctx.day),/window/);
 sol.options.time_zone=3;sol.routes[1].route[1].transit_duration_s=50;assert.throws(()=>solution(sol,1,ctx.day),/duration/);
});
test('gaps, duplicates, sources and overlap without cross-device jumps',()=>{
 const data=sources([row(0),row(60),row(60),row(240),row(610),row(620,55.001),
   row(111,55,'gps_tracker'),row(121,55.001,'gps_tracker'),{...row(111),route_id:999}],ctx);
 assert.equal(data.reports.length,2);assert.equal(data.rejected,1);
 const fact=data.reports[0].spans;
 assert.equal(total(fact,'stop'),240);assert.equal(total(fact,'gap'),370);assert.equal(total(fact,'move'),10);
 const hits=overlap(solution(make(),1,ctx.day),fact);
 assert.deepEqual(hits,[{start:start+60,end:start+240}]);
 assert.equal(at(fact,start-1),null);assert.equal(at(fact,start+240).kind,'gap');
});
test('no position on a jump or poor accuracy, no stop from just two observations',()=>{
 const f=rows=>sources(rows,ctx).reports[0].spans;
 assert.equal(f([row(1),row(205)])[0].kind,'uncertain');
 assert.equal(f([row(0),row(20,56)])[0].kind,'gap');
 assert.equal(f([row(0),{...row(20),accuracy:200}])[0].kind,'gap');
 assert.equal(f([row(0),row(30,56),row(60,55.002)])[0].kind,'move');
 assert.equal(sources([],ctx).reports.length,0);
});
test('bounded GPS, no tracking info in results or outbound payloads',async()=>{
 const signal=new AbortController().signal;
 let calls=0;
 global.fetch=async (url,opt)=>{
  const u=new URL(url);assert.equal(u.origin,'https://courier.yandex.ru');assert(u.pathname.endsWith('/companies/101/routes/27/courier-positions'));
  const a=Number(u.searchParams.get('from')),b=Number(u.searchParams.get('to'));
  assert.equal(a,start+calls*7200);assert.equal(b-a,7200);
  assert.equal(opt.method,'GET');assert.equal(opt.referrerPolicy,'no-referrer');assert.equal(opt.redirect,'error');assert.equal(opt.cache,'no-store');
  calls++;return Response.json(calls===1?[row(60),row(100),row(250)]:[]);
 };
 const data=await gps(ctx,signal,()=>{});assert.equal(calls,12);
 assert(!JSON.stringify(data).includes('lat'));assert.equal(data.reports[0].spans[0].kind,'stop');
});
test('history gate blocks nonmatching task before any solver request',async()=>{
 let calls=0;const signal=new AbortController().signal;
 global.fetch=async()=>{calls++;return Response.json({results:[{task_id:'other'}]})};
 await assert.rejects(plan(ctx,link,signal),/company/);assert.equal(calls,1);
 global.fetch=async u=>u.endsWith('task_id='+id)?Response.json({results:[{task_id:id}]}):Response.json({result:make()});
 const linked=await plan(ctx,link,signal);assert.equal(linked.count,2);assert.equal(linked.plan.length,4);
});
test('denial, partial download, cancellation fail closed',async()=>{
 for(const error of [403,429,500]){
  let count=0;global.fetch=async()=>++count===1?Response.json([row(60),row(100)]):new Response('error',{status:error});
  await assert.rejects(gps(ctx,new AbortController().signal,()=>{}),/access|rate|network/);
  assert.equal(count,2);
 }
 let calls=0;global.fetch=async()=>{calls++};await assert.rejects(gps(ctx,AbortSignal.abort(),()=>{}));assert.equal(calls,0);
});
test('file import stays bound to card even when route date matches',async()=>{
 const snapshot={meta:{route:27,date:ctx.day},positions:[row(0),row(100),row(250)]};
 const raw={date:ctx.day,routeIndex:1,segments:[{start:start*1000,end:(start+300)*1000,sec:300,kind:'travel'}]};
 const file=new File(['<input id="url" type="url" value="'+url+'"><script>throw 1</script>'+
   ['snapshot-data','plan-data'].map((key,i)=>'<script type="application/json" id="'+key+'">'+JSON.stringify(i?raw:snapshot)+'</script>').join('')],'report.html');
 assert.equal((await RQWorkday.planFile(file,ctx)).reports.length,1);
 for(const key of ['company','courier','route','day'])await assert.rejects(RQWorkday.planFile(file,{...ctx,[key]:'888'}),/match/);
});
test('conflicting company fields and partial success never produce a comparison',async()=>{
 const signal=new AbortController().signal;
 for(const response of [{company_id:102,results:[{task_id:id}]},{results:[{task_id:id,company_id:102}]}]){
  let count=0;global.fetch=async()=>{count++;return Response.json(response)};
  await assert.rejects(plan(ctx,link,signal),/company/);assert.equal(count,1);
 }
 global.fetch=async()=>Response.json([row(0),row(120)],{status:206});
 await assert.rejects(gps(ctx,signal,()=>{}),/network/);
});

const {stored,storedTimeline}=RQWorkday.planApi;
const withWin='https://yandex.ru/courier/mvrp-map?win=529#'+id+'?route=3';
const signal=()=>new AbortController().signal;
test('win is a UI option, use zero-based route from the fragment, never fetch the pasted URL',async()=>{
 assert.deepEqual(parseLink(' '+withWin+'  '),{id,idx:3});
 assert.equal(parseLink(link.replace('#','/#').replace('=1','=0')).idx,0);
 assert.equal(parseLink(withWin.replace(id,'ABCDEFAB-2222-3333-4444-555555555555')).id,'abcdefab-2222-3333-4444-555555555555');
 const calls=[];
 global.fetch=async (url,opt)=>{
  calls.push(url);assert.equal(opt.method,'GET');assert.equal(opt.referrerPolicy,'no-referrer');
  assert.equal(new URL(url).origin,'https://courier.yandex.ru');assert(!/[#]|win|route=/.test(url));
  if(calls.length===1)return Response.json({results:[{task_id:id,company_id:101}]});
  const result=make();result.routes=[{},{},{},result.routes[1]];
  return Response.json({result,task_id:id});
 };
 const r=await plan(ctx,withWin,signal());assert.equal(r.count,2);assert.equal(r.planOrigin,'manual');
 assert.match(r.planLabel,/Маршрут 4 в решении/);assert.equal(calls.length,2);
 assert(calls[0].endsWith('/companies/101/fetch-tasks?task_id='+id));assert(calls[1].endsWith('/fetch-result/'+id+'?lang=ru'));
});
test('forged origins, bad paths, malformed and ambiguous route selectors fail before fetch',async()=>{
 let calls=0;global.fetch=async()=>{calls++};
 for(const bad of [withWin+'&route=2',withWin.replace('win=529','route=3'),withWin.replace('#','%23'),
   withWin.replace('https:','http:'),withWin.replace('yandex.ru','evil.invalid@yandex.ru'),
   withWin.replace('yandex.ru','yandex.ru:444'),withWin.replace('yandex.ru','yandex.ru.evil.invalid'),
   withWin.replace('mvrp-map','mvrp-maps'),withWin.replace('win','w\nin'),withWin.replace('map','map\\'),
   withWin.replace(id,id+'f'),withWin.replace('?route=3',''),...['','03','-3','+2','1.5','3a','123456'].map(v=>withWin.replace('=3','='+v))])
   await assert.rejects(plan(ctx,bad,signal()),/url/);
 assert.equal(calls,0);
});
const fixed={...ctx,depot:'10'};
const meta={id:27,date:ctx.day,courier:{id:17},planning_area:{id:10}};
const summary={status:'present',amount:1,meters:12000,seconds:2400};
const record=(m,id=27)=>({id,date:ctx.day,plan_metrics:m});
const metric={orders_count:1,total_transit_distance_m:12000,total_duration:{value:2400}};
function checkGet(url,opt,path){
 assert.equal(opt.method,'GET');assert.equal(opt.redirect,'error');assert.equal(opt.referrerPolicy,'no-referrer');
 const u=new URL(url);assert.equal(u.origin,'https://courier.yandex.ru');assert.equal(u.pathname,'/api/v1/'+path);
 return u.searchParams;
}
test('only explicit null on the exact route is absent, zeros and nullable fields retain presence',async()=>{
 for(const [m,expected] of [[metric,summary],[null,{status:'absent'}],
  [{orders_count:0,total_transit_distance_m:0,total_duration:{value:0}},{status:'present',amount:0,meters:0,seconds:0}],
  [{orders_count:null,total_transit_distance_m:null,total_duration:null},{status:'present',amount:null,meters:null,seconds:undefined}]]){
  global.fetch=async(url,opt)=>{
   const q=checkGet(url,opt,'companies/101/route-plan-info');
   assert.equal(q.get('start_date'),ctx.day);assert.equal(q.get('end_date'),ctx.day);assert.equal(q.get('depot_id'),null);
   return Response.json([record(null,10),record(m),record(metric,28)]);
  };
  assert.deepEqual(await stored(ctx,signal()),expected);
 }
 for(const items of [[],[record(null,29)]]){
  global.fetch=async()=>Response.json(items);assert.deepEqual(await stored(ctx,signal()),{status:'unknown'});
 }
});
test('malformed summaries, partial pages and permissions cannot be mistaken for absence',async()=>{
 for(const items of [[{id:27,date:ctx.day}],[record([])],[record({})],[record({orders_count:-1})],
   [record(null),record(null)],[record(null,28),record(null)],[{...record(null),company_id:102}],
   [{...record(null),date:'2026-06-07'}],{}]){
  global.fetch=async()=>Response.json(items);await assert.rejects(stored(ctx,signal()),/format/);
 }
 for(const [status,reason] of [[401,/access/],[403,/access/],[404,/missing/],[429,/rate/],[206,/network/]]){
  global.fetch=async()=>new Response('[]',{status});await assert.rejects(stored(ctx,signal()),reason);
 }
 let calls=0;global.fetch=async()=>{calls++};await assert.rejects(stored(ctx,AbortSignal.abort()));assert.equal(calls,0);
});
test('summary pagination respects depot filter, sorted order and cap',async()=>{
 let page=0;
 global.fetch=async(url,opt)=>{
  const q=checkGet(url,opt,'companies/101/route-plan-info');
  assert.equal(q.get('depot_id'),'10');assert.equal(q.get('page'),String(++page));assert.equal(q.get('per_page'),'1000');
  return Response.json(Array.from({length:1000},(_,i)=>record(i===0&&page===2?metric:null,(page-1)*1000+i+1)));
 };
 assert.deepEqual(await stored({...fixed,route:'1001'},signal()),summary);assert.equal(page,2);
 page=0;assert.equal((await stored({...fixed,route:'20001'},signal())).status,'unknown');assert.equal(page,20);
});
const node=(pos,type,a,b,distance)=>({route:{id:27,date:ctx.day},depot:{id:10,timezone:'Europe/Moscow'},
 courier:{id:17},plan:{sequence_pos:pos,type,arrival_time:{value:start+a},departure_time:{value:start+b},transit_distance_m:distance}});
const visits=()=>[node(0,'depot',0,300,0),node(1,'order',1800,2400,12000)];
test('report scoped to one depot, only selected route, paged, visits distinct from service',async()=>{
 let calls=0;const [depot,order]=visits();
 global.fetch=async(url,opt)=>{
  if(++calls===1){
   assert.equal(checkGet(url,opt,'companies/101/route-info').get('route_id'),'27');
   return Response.json([{meta}]);
  }
  const q=checkGet(url,opt,'analytics/companies/101/plan-fact/nodes');
  assert.equal(q.get('depot_ids'),'10');assert.equal(q.get('page'),String(calls-1));
  assert.equal(q.get('start_date'),ctx.day);assert.equal(q.get('end_date'),ctx.day);
  return Response.json({data:calls===2?[order,...Array(499).fill({route:{id:28}})]:[depot,{...order,plan:null}]});
 };
 const r=await storedTimeline(ctx,summary,signal());assert.equal(calls,3);
 assert.deepEqual(r.plan.map(p=>p.kind),['visit','travel','visit']);assert.equal(total(r.plan,'travel'),1500);
 assert.equal(r.planOrigin,'report');assert.equal(r.plan.at(-1).index,1);
});
test('report refuses incomplete, conflicting, stale, wrong timezone and inaccessible data',async()=>{
 for(const [edit,err] of [
  [n=>{n[1].plan.departure_time=null},/no_details/],[n=>n.shift(),/no_details/],
  [n=>{n[0].plan.sequence_pos=1},/no_details/],[n=>{n[1].plan.transit_distance_m=300},/stale/],
  [n=>{n[1].company_id=103},/scope/],[n=>{n[1].depot.id=2},/scope/],[n=>{n[1].courier.id=1},/scope/],
  [n=>{n[1].route.id=28},/stale/],[n=>{n[0].depot.timezone='UTC'},/window/],[n=>n.splice(0),/no_details/]]){
  const n=visits();edit(n);global.fetch=async()=>Response.json({data:n});await assert.rejects(storedTimeline(fixed,summary,signal()),err);
 }
 global.fetch=async()=>new Response('',{status:403});await assert.rejects(storedTimeline(fixed,summary,signal()),/report_access/);
 let calls=0;global.fetch=async()=>{calls++;return Response.json([{meta:{...meta,id:29}}])};
 await assert.rejects(storedTimeline(ctx,summary,signal()),/scope/);assert.equal(calls,1);
 await assert.rejects(storedTimeline(ctx,summary,AbortSignal.abort()));assert.equal(calls,1);
});

test('optional solver times, numeric strings and second rounding, no invented departure',()=>{
 const fixture=make(),nodes=fixture.routes[1].route;
 fixture.options.time_zone='3';nodes[0].service_start_time_s='0';delete nodes[0].waiting_duration_s;
 delete nodes[1].service_start_time_s;nodes[1].transit_duration_s=540.5;
 const x=solution(fixture,1,ctx.day);assert.equal(total(x,'wait'),50);assert.equal(total(x,'travel'),540);
 nodes[0].service_start_time_s='wrong';assert.throws(()=>solution(fixture,1,ctx.day),/point_time/);
 delete nodes[0].service_start_time_s;delete nodes[1].departure_time_s;assert.throws(()=>solution(fixture,1,ctx.day),/point_time/);
});

test('multi_order: count waiting and service once, keep all point numbers and following transit',()=>{
 const r=make(),record=r.routes[1],nodes=record.route;
 const shared={...nodes[1],multi_order:true,transit_duration_s:0};
 nodes.push(shared,{...shared},{...nodes[1],arrival_time_s:900,service_start_time_s:900,departure_time_s:990,transit_duration_s:150,waiting_duration_s:0});
 record.metrics={total_duration_s:990,total_transit_duration_s:690,total_service_duration_s:250,total_waiting_duration_s:50};
 const p=solution(r,1,ctx.day);
 assert.equal(p.length,6);assert.equal(total(p,'service'),250);assert.equal(total(p,'travel'),690);assert.equal(total(p,'wait'),50);
 assert.equal(at(p,start+700).index,1);assert.equal(at(p,start+700).lastIndex,3);
 assert.equal(at(p,start+620).lastIndex,3);assert.equal(at(p,start+900).index,4);
 assert(p.every((s,i)=>s.start<s.end&&(i===0||p[i-1].end===s.start)));
});
test('multi_order: continuation after waiting starts at service, no extra waiting or false travel',()=>{
 const r=make(),nodes=r.routes[1].route;
 nodes.push({...nodes[1],multi_order:true,transit_duration_s:0,arrival_time_s:650,waiting_duration_s:0});
 const p=solution(r,1,ctx.day);
 assert.equal(p.length,4);assert.equal(p.at(-1).lastIndex,2);assert.equal(p.at(-2).lastIndex,undefined);
 assert.equal(total(p,'travel'),540);assert.equal(total(p,'wait'),50);
});
test('overlapping visits still fail if unmarked, inconsistent, not locations or have a move',()=>{
 for(const patch of [{multi_order:false},{departure_time_s:751},{transit_duration_s:1},{node:{type:'depot'}},{arrival_time_s:599,waiting_duration_s:51}]){
  const r=make(),nodes=r.routes[1].route;
  nodes.push({...nodes[1],multi_order:true,transit_duration_s:0,...patch});
  assert.throws(()=>solution(r,1,ctx.day),/plan_overlap/);
 }
});
test('stored report: same dates and zero extra distance merge as one visit but count both orders',async()=>{
 const items=visits(),extra=structuredClone(items[1]);
 extra.plan.sequence_pos=2;extra.plan.transit_distance_m=0;items.push(extra);
 global.fetch=async()=>Response.json({data:items});
 const m={...summary,amount:2},res=await storedTimeline(fixed,m,signal());
 assert.equal(res.plan.length,3);assert.equal(res.plan.at(-1).lastIndex,2);assert.equal(total(res.plan,'visit'),900);
 await assert.rejects(storedTimeline(fixed,summary,signal()),/stale/);
 extra.plan.transit_distance_m=1;await assert.rejects(storedTimeline(fixed,m,signal()),/no_details/);
 extra.plan.transit_distance_m=0;extra.plan.departure_time.value++;await assert.rejects(storedTimeline(fixed,m,signal()),/no_details/);
});

test('automatic lookup stops after three pages and never draws a truncated plan',async()=>{
 let pages=0;
 global.fetch=async()=>{
  const base=pages++*1000;
  return Response.json(Array.from({length:1000},(_,i)=>record(null,base+i+1)));
 };
 await assert.rejects(stored({...fixed,route:'3001'},signal(),{auto:true}),/budget/);
 assert.equal(pages,3);
 pages=0;
 global.fetch=async()=>{
  const batch=++pages===1?visits():[];
  while(batch.length<500)batch.push({route:{id:99}});
  return Response.json({data:pages>3?[]:batch});
 };
 await assert.rejects(storedTimeline(fixed,summary,signal(),{auto:true}),/budget/);
 assert.equal(pages,3);
 pages=0;
 const r=await storedTimeline(fixed,summary,signal(),{auto:false});
 assert.equal(pages,4);assert.equal(r.plan.length,3);
});
test('short GPS stops and gaps are not reported as stops during planned travel',()=>{
 const p=[{kind:'travel',start:100,end:500},{kind:'visit',start:500,end:1500}];
 assert.deepEqual(overlap(p,[{kind:'stop',start:0,end:279},{kind:'gap',start:279,end:900},{kind:'stop',start:900,end:1400}]),[]);
 assert.deepEqual(overlap(p,[{kind:'stop',start:320,end:730}]),[{start:320,end:500}]);
});
