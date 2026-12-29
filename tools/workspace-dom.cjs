'use strict';
// Run with jsdom 26. No external resources or extension APIs are required.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {JSDOM}=require('jsdom');
const client=['settings','analytics','theme','history','trips-gps','trips','workspace']
  .map(name=>fs.readFileSync(path.join(__dirname,'../extension',name+'.js'),'utf8')).join('\n');
const base='https://yandex.ru/courier/companies/42/depots/all/';
const dashboard=`<div class="dashboard__container">
<div class="dashboard__dashboard-title"><span class="dashboard-title__title-orders">240 заказов</span></div>
<div class="dashboard__dashboard-orders">
  <a class="bb-ui-orders-status-chart__label"><span class="bb-ui-orders-status-chart__label-count">180</span>
  <span class="bb-ui-orders-status-chart__label-subTitle">доставлены вовремя</span></a>
  <a class="bb-ui-orders-status-chart__label" href="${base}orders"><span class="bb-ui-orders-status-chart__label-count">10</span>
  <span class="bb-ui-orders-status-chart__label-subTitle">нет прогноза</span></a>
</div>
<div class="dashboard__dashboard-count"><div class="dashboard-count">Было <span class="dashboard-count__total">38</span> маршрутов</div></div>
<div class="dashboard__dashboard-couriers-navigation"></div><div class="dashboard__dashboard-couriers"></div>
</div>`;
async function start(t,mock=false){
  const w=new JSDOM('<html'+(mock?' data-rq-fixture':'')+'><body>'+dashboard+'</body></html>',{
    url:mock?'https://example.invalid/':base+'dashboard?date=2026-12-23',runScripts:'outside-only',pretendToBeVisual:true
  }).window;
  t.after(()=>w.close());
  const doc=w.document,q=s=>doc.querySelector(s),qa=s=>[...doc.querySelectorAll(s)];
  const listeners=[],key='rq.workday.42.v1';
  const save=async delta=>{
    for(const [k,v] of Object.entries(delta)){
      store[k]=structuredClone(v);
      for(const listener of listeners)listener({[k]:{newValue:structuredClone(v)}},'local');
    }
  };
  const store={};
  w.chrome={storage:{local:{get:async()=>structuredClone(store),set:save},onChanged:{addListener:fn=>listeners.push(fn)}}};
  const stats={scans:0,created:0};
  const query=w.Element.prototype.querySelectorAll,create=doc.createElement;
  w.Element.prototype.querySelectorAll=function(selector){
    if(selector.includes('.bb-ui-orders-status-chart__label'))stats.scans++;
    return query.call(this,selector);
  };
  doc.createElement=function(...args){stats.created++;return create.apply(this,args)};
  let tick;
  w.setInterval=(fn,ms)=>{if(ms===1000)tick=fn};
  let hidden=false;
  Object.defineProperty(doc,'hidden',{get:()=>hidden});
  const hide=value=>{hidden=value;doc.dispatchEvent(new w.Event('visibilitychange'))};
  const settle=()=>new Promise(resolve=>w.requestAnimationFrame(()=>w.requestAnimationFrame(()=>resolve())));
  const change=(node,value)=>{node.value=value;node.dispatchEvent(new w.Event('change'))};
  const button=text=>qa('.rq-btn').find(n=>n.textContent===text);
  const navigations=[];
  // Keep the live jsdom location for SPA changes and observe full page loads.
  const location={
    get href(){return w.location.href},get origin(){return w.location.origin},
    get pathname(){return w.location.pathname},get hostname(){return w.location.hostname},
    get protocol(){return w.location.protocol},assign:url=>navigations.push(url)
  };
  new w.Function('location',client)(location);
  await new Promise(resolve=>setImmediate(resolve));
  return {w,doc,q,qa,button,change,stats,hide,tick,settle,save,store,key,navigations};
}
test('Day navigation waits for later writes and warns on a failed last save despite earlier storage events',async t=>{
  const {w,q,button,change,save,navigations}=await start(t);
  const writes=[],warnings=[];
  w.chrome.storage.local.set=data=>new Promise((resolve,reject)=>writes.push({resolve,reject,data}));
  w.confirm=message=>{warnings.push(message);return false};
  const flush=()=>new Promise(resolve=>setImmediate(resolve));
  const select=q('.rq-bar select');
  change(select,'1');
  button('›').click();
  change(select,'2');
  assert.equal(writes.length,2);
  await save(writes[0].data);
  writes[0].resolve();await flush();
  assert.deepEqual(navigations,[]);
  writes[1].reject(Error('save failed'));await flush();
  assert.equal(warnings.length,1);assert.match(warnings[0],/Раскладка не сохранилась/);
  assert.deepEqual(navigations,[]);
  assert.equal(q('.rq-monitor-date').value,'2026-12-23');
  change(select,'3');
  button('›').click();
  await save(writes[2].data);
  writes[2].resolve();await flush();
  assert.equal(warnings.length,1);
  assert.deepEqual(navigations,[base+'dashboard?date=2026-12-24']);
});
test('A pending day selection cannot navigate another company or silently leave a planning form',async t=>{
  const {w,q,button,change,navigations}=await start(t);
  const warnings=[];
  w.confirm=message=>{warnings.push(message);return false};
  q('.rq-fast [aria-controls="rqwd-section-create"]').click();
  await new Promise(resolve=>setImmediate(resolve));
  button('›').click();
  assert.equal(warnings.length,1);assert.match(warnings[0],/планирование/);
  assert.deepEqual(navigations,[]);
  let done;
  w.chrome.storage.local.set=()=>new Promise(resolve=>{done=resolve});
  change(q('.rq-bar select'),'1');
  const stale=button('›');
  stale.click();
  w.history.pushState({},'/',base.replace('/42/','/43/')+'dashboard');
  done();await new Promise(resolve=>setImmediate(resolve));
  stale.click();
  assert.deepEqual(navigations,[]);
});
test('Stable controls, focus, scroll, repeated moves and external settings',async t=>{
  const {w,doc,q,qa,button,change,stats,save,store,key,settle}=await start(t);
  const orders=q('.rq-fast [aria-controls="rqwd-section-orders"]');
  orders.click();
  const iframe=q('.rq-section-orders iframe');assert(iframe);
  const theme=q('[data-rq-theme-picker]');change(theme,'dark');
  button('Настроить').click();
  const panel=q('#rqwd-panel'),rows=qa('.rq-option'),controls=qa('#rqwd-panel *,.rq-bar *,.rq-short,.rq-day-toggle,.rq-grip,.rq-pulse .rq-ring,.rq-risk');
  assert.equal(rows.length,17);
  const width=rows[0].querySelector('select'),down=rows[0].querySelector('button:last-child'),risk=rows[1].querySelector('input');
  panel.scrollTop=153;width.focus();
  const before=stats.created;
  change(width,'4');assert.equal(doc.activeElement,width);
  assert.equal(q('.rq-pulse').dataset.rqSpan,'4');
  down.focus();down.click();down.click();assert.equal(doc.activeElement,down);
  assert.equal(qa('.rq-option')[2],rows[0]);
  const dragStart=new w.Event('dragstart',{bubbles:true});dragStart.dataTransfer={setData(){}};
  rows[0].querySelector('.rq-dots').dispatchEvent(dragStart);
  rows[1].dispatchEvent(new w.Event('drop',{bubbles:true,cancelable:true}));
  assert.equal(qa('.rq-option')[0],rows[0]);
  risk.click();assert(q('.rq-risks').hasAttribute('data-rq-off'));risk.click();
  assert.equal(panel.scrollTop,153);assert(controls.every(n=>n.isConnected));
  assert.equal(stats.created-before,0);
  assert.equal(q('.rq-section-orders iframe'),iframe);
  assert.equal(q('[data-rq-theme-picker]'),theme);assert.equal(theme.value,'dark');
  const next=structuredClone(store[key]);
  next.spaces[0].name='Смена';next.spaces[0].widths.pulse=8;
  await save({[key]:next});
  assert.equal(q('.rq-field').value,'Смена');assert.equal(width.value,'8');
  change(width,'12');assert.equal(store[key].spaces[0].widths.pulse,12);
  await settle();assert.equal(stats.scans,1);
});
test('Native changes coalesce, irrelevant mutations stay idle, observe replacements and release old roots',async t=>{
  const {w,q,button,stats,tick,hide,settle}=await start(t);
  assert.equal(stats.scans,1);assert.equal(q('.rq-big').textContent,'180 из 240');
  for(let i=0;i<15;i++)tick();
  q('.dashboard__dashboard-couriers').textContent='noise';
  q('.dashboard__dashboard-orders').style.color='red';
  await settle();assert.equal(stats.scans,1);
  const count=q('.dashboard-count__total');
  count.firstChild.data='15';
  q('.dashboard-title__title-orders').textContent='245 заказов';
  q('.bb-ui-orders-status-chart__label:last-child').href=base+'orders?status=1';
  q('.bb-ui-orders-status-chart__label:last-child span').textContent='30';
  await settle();assert.equal(stats.scans,2);
  assert.equal(q('.rq-big').textContent,'180 из 245');
  assert.equal(q('.rq-foot').textContent,'Было 15 маршрутов');
  assert.equal(q('.rq-risk').href,base+'orders?status=1');
  assert.match(q('.rq-risk').textContent,/30/);
  const old=q('.dashboard__dashboard-count'),copy=old.cloneNode(true);
  copy.querySelector('span').textContent='99';old.replaceWith(copy);
  await settle();assert.equal(q('.rq-foot').textContent,'Было 99 маршрутов');
  count.textContent='45';await settle();assert.equal(stats.scans,3);
  copy.querySelector('span').textContent='33';tick();assert.match(q('.rq-foot').textContent,/33/);
  hide(true);copy.querySelector('span').textContent='55';await settle();assert.equal(stats.scans,4);
  hide(false);assert.match(q('.rq-foot').textContent,/55/);
  const now=w.Date.now();w.Date.now=()=>now+31000;tick();tick();assert.equal(stats.scans,6);
  button('Штатный вид').click();copy.querySelector('span').textContent='66';await settle();
  assert.equal(stats.scans,6);assert(!q('.rq-bar'));
});
test('Mock stays reactive when summary cards are hidden and restored',async t=>{
  const {q,qa,button,settle,stats}=await start(t,true);
  button('За день').click();const strip=q('.rq-day');assert(strip);
  button('Настроить').click();
  const [pulse,risks]=qa('.rq-option input');
  pulse.click();risks.click();q('.dashboard-count__total').textContent='47';
  await settle();assert.equal(stats.scans,1);
  pulse.click();assert.match(q('.rq-foot').textContent,/47/);assert.equal(stats.scans,2);
  assert.equal(q('.rq-day'),strip);
});

test('idle cabinet map waits for visibility, preserves active filters and never unloads a planning form',async t=>{
  const {w,q,hide,button}=await start(t);
  const timers=new Set(),set=w.setTimeout.bind(w),clear=w.clearTimeout.bind(w);
  w.setTimeout=(fn,ms,...a)=>{if(ms!==30000)return set(fn,ms,...a);timers.add(fn);return fn};
  w.clearTimeout=id=>{if(!timers.delete(id))clear(id)};
  const expire=()=>{for(const fn of [...timers]){timers.delete(fn);fn()}};
  const frame=k=>q('.rq-section-'+k+' iframe');
  function ready(k){
    const el=frame(k),doc=el.contentDocument;
    doc.open();doc.write('<div class="app__wrapper"><div class="content"><section>Ready</section></div></div>');doc.close();
    el.onload();assert(el.classList.contains('rq-loaded'));return el;
  }
  for(const k of ['create','map'])q('.rq-fast [aria-controls="rqwd-section-'+k+'"]').click();
  const form=ready('create'),map=ready('map');
  hide(true);assert.equal(timers.size,1);hide(false);expire();assert.equal(frame('map'),map);
  hide(true);expire();assert(!frame('map'));assert(button('Вернуть карту'));assert.equal(frame('create'),form);
  hide(false);await new Promise(r=>set(r,15));
  const next=ready('map');assert.notEqual(next,map);
  next.contentDocument.dispatchEvent(new w.Event('wheel'));
  hide(true);expire();assert.equal(timers.size,0);assert.equal(frame('map'),next);assert.equal(frame('create'),form);
  hide(false);button('Штатный вид').click();hide(true);assert.equal(timers.size,0);
});

test('switch and copy during a company transition leave both layouts intact',async t=>{
  for(const mode of ['switch','copy']){
    const {w,q,button,store,change}=await start(t);
    const errors=[];w.addEventListener('error',event=>errors.push(event.message));
    button('Настроить').click();
    const select=q('.rq-bar select'),copy=button('Дублировать');
    w.history.pushState({},'/',base.replace('/42/','/43/')+'dashboard');
    if(mode==='switch')change(select,'1');else copy.click();
    await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(errors,[]);assert.deepEqual(store,{});
    assert.equal(q('.rq-bar select').selectedIndex,0);assert.equal(q('.rq-bar select').length,4);
  }
});
