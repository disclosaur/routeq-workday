'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),path=require('node:path');
const dir=path.resolve(process.argv.slice(2).find(s=>!s.startsWith('--'))||'dist/RouteQ-Workday');
const output=path.resolve('results/plan-fact');
require('node:fs').mkdirSync(output,{recursive:true});
const company='101',date='2026-06-08',zero=Date.parse(date+'T09:00:00+03:00')/1000;
const route='https://yandex.ru/courier/companies/101/depots/all/couriers/17/routes/27?date='+date;
const id='11111111-2222-3333-4444-555555555555';
const link='https://yandex.ru/courier/mvrp-map?win=529#'+id+'?route=3';
const fixture='<!doctype html><html lang="ru"><meta charset="utf-8"><style>body{margin:0;padding:16px;background:var(--rq-bg);color:var(--rq-ink);font:14px Arial,sans-serif}.courier-route{display:flex;flex-direction:column}.courier-route__route-settings,.courier-route__left-section{display:flex;align-items:center;justify-content:space-between;gap:6px}.courier-route__map{height:92px;background:var(--rq-inset);display:grid;place-items:center}.courier-route__route-settings{padding:10px}</style><main class="courier" data-test-anchor="single-courier-page-view"><div class="courier-route"><div class="courier-route__map">Карта · тестовая страница</div><div class="courier-route__route-settings"><div class="courier-route__left-section">Маршрут № 24</div><div class="courier-route__right-section">8 июня 2026</div></div><p>Заказы</p></div></main></html>';
const raw={options:{date,time_zone:3},routes:[{},{},{},{
 route:[{node:{type:'depot'},arrival_time_s:32400,service_start_time_s:32400,departure_time_s:32700,waiting_duration_s:0},
 {node:{type:'location'},arrival_time_s:34200,service_start_time_s:34260,departure_time_s:34800,transit_duration_s:1500,waiting_duration_s:60},
 {node:{type:'location'},multi_order:true,arrival_time_s:34200,service_start_time_s:34260,departure_time_s:34800,transit_duration_s:0,waiting_duration_s:60}],
 metrics:{total_served_orders:2,total_duration_s:2400,total_transit_duration_s:1500,total_waiting_duration_s:60,total_service_duration_s:840}
}]};
const points=Array.from({length:42},(_,i)=>({timestamp:zero+60*i,lat:55,lon:24+.003*(Math.max(0,Math.min(i-4,9))+Math.max(0,Math.min(i-21,12))),source:'mobile_app'}));
(async()=>{
 const ctx=await chromium.launchPersistentContext('',{channel:'chromium',headless:true,chromiumSandbox:true,offline:true,
 proxy:{server:'http://127.0.0.1:9'},viewport:{width:1140,height:940},
 args:['--no-first-run','--disable-gpu','--disable-quic','--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking','--disable-extensions-except='+dir,'--load-extension='+dir]});
 try{
 const errors=[],reads=[],unexpected=[];
 let gpsFail=false,large=false,incomplete=false,holdDetail=false,multi=false,waitHistory=false,unlockLink,linkGate=new Promise(r=>unlockLink=r),unlockDetail,detailGate=new Promise(r=>unlockDetail=r),stall=false,release,blocked=new Promise(r=>release=r),denied=false,denyReport=false,failHistory=false;
 const node=(i,type,a,b,d)=>({route:{id:27,date},courier:{id:17},depot:{id:10,timezone:'Europe/Moscow'},
   plan:{type,sequence_pos:i,arrival_time:{value:zero+a},departure_time:{value:zero+b},transit_distance_m:d}});
 const waitUntil=async f=>{for(let i=0;i<60;i++){if(await f())return;await new Promise(r=>setTimeout(r,80))}throw Error('timeout '+String(f)+' reads '+reads.length)};
 await ctx.route('**/*',async r=>{
  const req=r.request(),u=new URL(req.url());
  if(req.url()===route)return r.fulfill({contentType:'text/html',body:fixture});
  if(u.origin!=='https://courier.yandex.ru'||req.method()!=='GET'){unexpected.push(u.hostname);return r.abort()}
  const data=(json,status=200)=>r.fulfill({json,status,headers:{'access-control-allow-origin':'https://yandex.ru','access-control-allow-credentials':'true'}});
  if(u.searchParams.has('win')||u.hash){unexpected.push('leaked link');return r.abort()}
  if(u.pathname==='/api/v1/companies/101/route-plan-info'){
   const day=u.searchParams.get('start_date');reads.push('summary');
   if(denied)return data({},403);
   if(incomplete)return data([{id:27,date:day,plan_metrics:{orders_count:1}}]);
   return data([{id:27,date:day,plan_metrics:day===date?{orders_count:1,total_transit_distance_m:12000,total_duration:{value:2400}}:null}]);
  }
  if(u.pathname==='/api/v1/companies/101/route-info'&&u.searchParams.get('route_id')==='27'){
   reads.push('depot');return data([{meta:{id:27,date,courier:{id:17},planning_area:{id:10}}}]);
  }
  if(u.pathname==='/api/v1/analytics/companies/101/plan-fact/nodes'&&u.searchParams.get('depot_ids')==='10'){
   reads.push('detail');
   if(holdDetail)await detailGate;
   if(large&&Number(u.searchParams.get('page'))<=3)return data({data:Array(500).fill({route:{id:99}})});
   if(denyReport)return data({},403);
   return data({data:[node(0,'depot',0,300,0),node(1,'order',1800,2400,12000)]});
  }
  if(u.pathname==='/api/v2/companies/101/routes/27/courier-positions'){
   reads.push('gps');if(gpsFail)return data({},503);
   if(stall){await blocked;return r.abort().catch(()=>{})}
   const set=multi?[...points,...points.slice(0,6).map(p=>({...p,source:'gps_tracker'}))]:points;
   return data(set.filter(p=>p.timestamp>=Number(u.searchParams.get('from'))&&p.timestamp<Number(u.searchParams.get('to'))));
  }
  if(u.pathname.endsWith('/task-history/companies/101/fetch-tasks')&&u.searchParams.get('task_id')===id){reads.push('history');if(waitHistory)await linkGate;return failHistory?data({},503):data({results:[{task_id:id}]})}
  if(u.pathname.endsWith('/solver-task/fetch-result/'+id)){reads.push('solver');return data({result:raw})}
  unexpected.push(u.hostname);return r.abort();
 });
 const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:6500});
 assert.equal(await worker.evaluate(()=>chrome.runtime.id),'oinedkgdfbddhldjioknhdmfadebmdai');
 await worker.evaluate(()=>chrome.storage.local.set({'rq.theme.v1':'dark','rq.metrics.101':{enabled:false}}));
 const page=await ctx.newPage();page.setDefaultTimeout(5000);
 page.on('pageerror',e=>errors.push(e.message.slice(0,70)));
 await page.goto(route);
 const toggle=page.locator('[data-rq-plan-toggle]'),panel=page.locator('[data-rq-plan-panel]');
 await toggle.waitFor();assert.equal(await toggle.count(),1);
 const session=await ctx.newCDPSession(page);
 const names=async()=>(await session.send('Accessibility.getFullAXTree')).nodes.filter(n=>!n.ignored).map(n=>n.name?.value||'').join('\n');
 const has=async text=>(await names()).includes(text);
 const see=async text=>{try{await waitUntil(()=>has(text))}catch{throw Error('Missing '+text+' | '+(await names()).slice(0,350))}};
 const nodes=async()=>(await session.send('Accessibility.getFullAXTree')).nodes.filter(n=>!n.ignored);
 const count=key=>reads.filter(k=>k===key).length;
 const click=async(label,role)=>{
   await see(label);
   const item=(await nodes()).find(n=>(!role||n.role.value===role)&&n.name?.value===label);
   assert(item,'No accessible control '+label);
   const id={backendNodeId:item.backendDOMNodeId};
   await session.send('DOM.scrollIntoViewIfNeeded',id);
   const {model:{border:b}}=await session.send('DOM.getBoxModel',id);
   await page.mouse.click((b[0]+b[4])/2,(b[1]+b[5])/2);
 };
 const btn=label=>click(label,'button');
 const press=key=>page.keyboard.press(key);
 const details=()=>click('Подробности','StaticText');
 const snap=async name=>{await page.mouse.move(1,1);await page.screenshot({path:path.join(output,name+'.png')})};
 const no=async text=>{try{await waitUntil(async()=>!(await has(text)))}catch{await snap('failure');throw Error('unexpected '+text)}};
 const close=async()=>{await toggle.click();await panel.waitFor({state:'detached'})};
 const open=async()=>{await toggle.click();await panel.waitFor()};
 const ready=async()=>{
   await see('Стоянка по GPS · 8 мин');await see('09:13–09:21 · по плану в пути');
   await see('09:17');await see('План · в пути');await see('GPS · стоянка');
 };
 const fillLink=async value=>{await click('Ссылка на рейс из решения','textbox');await page.keyboard.insertText(value)};
 const refresh=async()=>{await details();await btn('Обновить');await no('Открыть файл')};
 assert.equal(reads.length,0);
 await toggle.evaluate(b=>b.click());assert.equal(reads.length,0);
 holdDetail=true;
 await open();
 await waitUntil(()=>count('detail')===1&&count('gps')===12);
 await see('GPS из приложения');await see('Загрузка плана…');
 assert.equal(count('summary'),1);assert.equal(count('depot'),1);assert.equal(reads.length,15);
 holdDetail=false;unlockDetail();await ready();await see('План из Мониторинга · GPS из приложения');
 for(const t of ['Загрузить GPS','На шкалу','Другой план','План по ссылке','Открыть файл','Интервалы','К стоянке'])await no(t);
 await snap('extension');await panel.screenshot({path:path.join(output,'one-click.png')});
 await close();await open();await ready();assert.equal(reads.length,15);
 await toggle.focus();await press('Tab');await press('End');await see('К стоянке');await btn('К стоянке');await ready();
 await details();await see('1 заказ · 12 км · 40 мин');await see('25 мин');await see('На точке');
 await snap('details');
 await btn('Другой план');await fillLink('bad');await see('Проверьте ссылку');assert.equal(reads.length,15);
 await press('ControlOrMeta+a');await press('Backspace');
 failHistory=true;await page.keyboard.insertText(link);
 await see('Ошибка загрузки');assert.equal(reads.at(-1),'history');await see('План из Мониторинга');
 failHistory=false;await btn('Повторить');await see('Маршрут 4 в решении');await see('Сравнить');
 await see('В Мониторинге 1 заказ, по ссылке 2 заказа.');await see('План из Мониторинга');
 await snap('confirm');
 assert.deepEqual(reads.slice(-3),['history','history','solver']);
 await btn('Сравнить');await see('План по ссылке · GPS из приложения');await ready();
 await toggle.focus();await press('Tab');await press('End');await press('ArrowLeft');await press('ArrowLeft');
 await see('обслуживание · точки 1–2');await snap('link');
 await details();await see('25 мин');await btn('Вернуть исходный план');await see('План из Мониторинга');await details();
 await close();await open();await ready();assert.equal(reads.length,18);
 console.log('One click, parallel GPS, cached reopen, keyboard, link parsing + retry + explicit confirmation + restore OK.');
 await worker.evaluate(()=>chrome.storage.local.set({'rq.theme.v1':'light'}));
 await page.waitForSelector('html[data-rq-theme=light]');await page.setViewportSize({width:390,height:780});
 await snap('card-light');assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 denyReport=true;await refresh();
 await see('Нет доступа к отчёту по точкам');await see('GPS из приложения');await see('План по ссылке');
 await no('План · ');await no('План из Мониторинга');await see('1 заказ · 12 км · 40 мин');
 await snap('partial');
 await btn('План по ссылке');waitHistory=true;await fillLink(link);await press('Enter');
 await waitUntil(()=>count('history')===3);await press('Backspace');waitHistory=false;unlockLink();
 await see('Проверьте ссылку');await no('Сравнить');assert.equal(count('solver'),1);
 await btn('Отмена');await see('План по ссылке');
 const gpsBefore=count('gps');denyReport=false;await close();await open();await ready();
 assert.equal(count('gps'),gpsBefore);assert.equal(count('detail'),3);
 await page.setViewportSize({width:1140,height:940});
 gpsFail=true;await refresh();await see('GPS не загрузился');await see('План из Мониторинга');
 await no('GPS · ');await no('План по ссылке');
 const detailsBefore=count('detail');gpsFail=false;await btn('Повторить GPS');await ready();
 assert.equal(count('detail'),detailsBefore);
 incomplete=true;await refresh();await see('Есть только сводка плана');await see('GPS из приложения');
 assert.equal(count('detail'),detailsBefore);await no('План · ');await see('План по ссылке');
 incomplete=false;large=true;await refresh();await see('Большой отчёт за день');await see('GPS из приложения');
 assert.equal(count('detail'),detailsBefore+3);await no('План из Мониторинга');
 const gpsSaved=count('gps');await btn('Загрузить план');await ready();
 assert.equal(count('detail'),detailsBefore+7);assert.equal(count('gps'),gpsSaved);large=false;
 console.log('Light/narrow, no report access, stale input, one failed source, retry, summary only, bounded automatic report OK.');
 multi=true;await refresh();await ready();await no('Источник GPS');await details();await see('Источник GPS');
 const switchSource=async key=>{
   const control=(await nodes()).find(n=>n.role.value==='combobox'&&n.name.value==='Источник GPS');
   await session.send('DOM.focus',{backendNodeId:control.backendDOMNodeId});
   await session.send('Input.dispatchKeyEvent',{type:'char',text:key,key});
 };
 const beforeSwitch=reads.length;
 await switchSource('g');await see('План из Мониторинга · GPS-трекер');
 await switchSource('п');await ready();assert.equal(reads.length,beforeSwitch);
 const dialog=page.waitForEvent('filechooser');await btn('Открыть файл');
 // Assemble a synthetic export in memory. An executable tag in the file must remain inert.
 const snapData={meta:{date,route:27},positions:points};
 const planData={date,routeIndex:0,segments:[{start:zero*1000,end:(zero+2400)*1000,sec:2400,kind:'travel'}]};
 const html='<input id="url" type="url" value="'+route+'"><script>throw 1</script>'+
   [['snapshot-data',snapData],['plan-data',planData]].map(([key,data])=>
     '<script type="application/json" id="'+key+'">'+JSON.stringify(data)+'</script>').join('');
 const zip=require('node:child_process').execFileSync('python3',['-c',
   'import io,sys,zipfile\nb=io.BytesIO()\nwith zipfile.ZipFile(b,"w",zipfile.ZIP_DEFLATED) as z: z.writestr("route-plan-fact.html",sys.stdin.buffer.read())\nsys.stdout.buffer.write(b.getvalue())'],{input:html});
 // A path gives Chromium a native file selection. In-memory Playwright events are untrusted.
 const fs=require('node:fs'),tmp=fs.mkdtempSync(path.join(output,'fixture-'));
 const archive=path.join(tmp,'route.zip');
 fs.writeFileSync(archive,zip,{flag:'wx'});
 await (await dialog).setFiles(archive);
 await see('План из файла · GPS из файла');await details();await btn('Вернуться к данным маршрута');
 fs.unlinkSync(archive);fs.rmdirSync(tmp);
 await ready();await see('План из Мониторинга · GPS из приложения');await details();
 console.log('Multiple sources, verified file, restore OK.');
 multi=false;holdDetail=true;detailGate=new Promise(r=>unlockDetail=r);
 await refresh();await see('GPS из приложения');await see('Загрузка плана…');
 await details();await btn('Другой план');await fillLink(link);await press('Enter');
 await see('В Мониторинге 1 заказ, по ссылке 2 заказа.');await btn('Сравнить');await ready();
 assert.equal(count('solver'),2);
 holdDetail=false;unlockDetail();
 await page.waitForTimeout(500);await see('План по ссылке · GPS из приложения');
 await details();await btn('Вернуть исходный план');await see('План из Мониторинга');await details();
 await close();
 const beforeTTL=reads.length;
 if(process.argv.includes('--ttl')){
   await page.waitForTimeout(61000);
   assert.equal(reads.length,beforeTTL);
   await open();await ready();assert.equal(reads.length,beforeTTL+15);
   console.log('60s cache expiry OK.');
 }else{
   await open();await ready();assert.equal(reads.length,beforeTTL);
 }
 console.log('Late automatic data, paste + Enter with no duplicate GET OK.');
 stall=true;await refresh();await see('План из Мониторинга');await see('Загрузка GPS');
 const beforeSPA=reads.length;
 await page.evaluate(()=>history.pushState(null,'','?date=2026-06-09'));
 await panel.waitFor({state:'detached'});await toggle.waitFor();
 assert.equal(reads.length,beforeSPA);assert.equal(await toggle.getAttribute('aria-expanded'),'false');
 release();stall=false;await open();await see('В Мониторинге нет плана');await see('Недостаточно точек GPS');
 await no('План из Мониторинга');await no('Стоянка по GPS');await no('Время на маршруте');
 assert.equal(reads.length,beforeSPA+13);assert.equal(reads.slice(beforeSPA).includes('detail'),false);
 denied=true;await refresh();await see('Нет доступа к плану');await see('Недостаточно точек GPS');
 await no('В Мониторинге нет плана');denied=false;
 await page.evaluate(()=>history.pushState(null,'','?date=2026-06-08'));
 await panel.waitFor({state:'detached'});await toggle.waitFor();const beforeReturn=reads.length;
 await open();await ready();assert.equal(reads.length,beforeReturn+15);
 const beforeRoute=reads.length;
 await page.evaluate(()=>history.pushState(null,'',location.href.replace('/routes/27?', '/routes/28?')));
 await panel.waitFor({state:'detached'});await toggle.waitFor();
 assert.equal(await toggle.getAttribute('aria-expanded'),'false');assert.equal(reads.length,beforeRoute);
 await page.evaluate(()=>history.pushState(null,'',location.href.replace('/routes/28?', '/routes/27?')));
 await toggle.waitFor();await open();await ready();assert.equal(reads.length,beforeRoute+15);
 await page.evaluate(()=>history.pushState(null,'','/courier/companies/102/depots/all/dashboard'));
 await toggle.waitFor({state:'detached'});assert.equal(await panel.count(),0);
 assert.deepEqual(errors,[]);assert.deepEqual(unexpected,[]);
 console.log('Unpacked MV3 offline, no unexpected requests, remount + abort + SPA OK.');
 }finally{await ctx.close()}
})().catch(e=>{console.error(e.message.slice(0,450));process.exitCode=1});
