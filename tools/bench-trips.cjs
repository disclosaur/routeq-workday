'use strict';
// Optional dev dependency: Playwright with Chromium. Supply two extension/ directories.
// No account, browser profile, SDK, counter or remote responses are used.
const {chromium}=require('playwright');
const path=require('node:path');
const assert=require('node:assert/strict');

function mount({routes,stops}){
  const day='2025-01-02',company='101',from=1735812000;
  const el=(tag,cls='',str='')=>{
    const n=document.createElement(tag);n.className=cls;n.textContent=str;return n;
  };
  const div=(cls,text)=>el('div',cls,text);
  const button=(label,fn,cls='',desc='')=>{
    const n=el('button','rq-btn '+cls,label);n.type='button';n.onclick=fn;
    if(desc)n.setAttribute('aria-label',desc);return n;
  };
  const choose=(options,value,fn)=>{
    const n=el('select');for(const [v,t] of options)n.add(new Option(t,v));
    n.value=value;n.onchange=()=>fn(n.value);return n;
  };
  const point=(i,j)=>({lat:55.6+(i%24)*.004,lon:37.5+j*.002});
  const route=i=>({
    meta:{id:10000+i,company_id:101,date:day,courier:{id:500+i},planning_area:{id:1},
      track_start_timestamp:from,last_update_info:{courier_position:{time:{value:from+3600}}}},
    nodes:Array.from({length:stops},(_,j)=>({type:'order',value:{id:1+j,point:point(i,j)}}))
  });
  const calls={routes:0,depots:0,gps:0};
  window.fetch=async href=>{
    const u=new URL(href),start=(Number(u.searchParams.get('page'))-1)*100;
    let data;
    if(u.pathname.endsWith('/route-info')){
      calls.routes++;
      data=Array.from({length:Math.min(100,routes-start)},(_,j)=>route(start+j));
    }else if(u.pathname.endsWith('/depots')){
      calls.depots++;data=start?[]:[{id:1,name:'A'}];
    }else if(u.pathname.endsWith('/courier-positions')){
      calls.gps++;
      const i=Number(u.pathname.split('/').at(-2))-10000;
      data=Array.from({length:300},(_,j)=>({...point(i,j/5),timestamp:from+j*10,source:'mobile_app'}));
    }else throw Error('Unexpected request');
    await new Promise(resolve=>setTimeout(resolve,8));
    return {ok:true,json:async()=>data};
  };
  const q=s=>document.querySelector(s);
  const dispose=RQWorkday.trips({host:q('#host'),company,base:'/courier/companies/101/depots/all/',day,
    el,div,button,choose,table:()=>null,current:()=>true});
  const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
  async function waitFor(fn){
    const t=performance.now();
    while(!fn()){
      if(performance.now()-t>20000)throw Error('Missing result: '+q('.rq-trip-notice').textContent);
      await frame();
    }
  }
  window.probe={dispose,calls,async load(){
    const t=performance.now();
    q('.rq-trip-top .rq-primary').click();
    await waitFor(()=>q('.rq-trip-row'));
    const list=performance.now();
    q('.rq-day-tools .rq-primary').click();
    await waitFor(()=>q('g[data-pick] text'));
    const first=performance.now();
    await frame();
    const nextFrame=performance.now();
    await waitFor(()=>document.querySelectorAll('[data-gps]').length===24);
    await frame();
    const ready=performance.now();
    return {list:list-t,selection:first-list,nextFrame:nextFrame-list,total:ready-t,calls};
  },check(){
    const labels=[...document.querySelectorAll('g[data-pick] text')].map(n=>n.textContent);
    const paths=[...document.querySelectorAll('polyline[data-gps]')];
    return {labels:labels.length,numbered:labels.every((s,i)=>s===String(1+i%stops)),
      lines:paths.length,positions:paths.reduce((sum,n)=>sum+n.points.numberOfItems,0)};
  },async pan(){
    const svg=q('.rq-trip-svg'),before=q('g[data-pick]').getBoundingClientRect().x;
    const event=clientX=>({button:0,target:svg,clientX,clientY:100});
    let handlers=0;
    // Simulated pointer stream. Skip capture, which requires a trusted pointer.
    svg.setPointerCapture=()=>{};
    svg.onpointerdown(event(100));
    const t=performance.now();
    for(let i=1;i<=12;i++){
      const now=performance.now();svg.onpointermove(event(100+i*2));handlers+=performance.now()-now;
      await frame();
    }
    const now=performance.now();svg.onpointerup(event(124));handlers+=performance.now()-now;
    await frame();
    const pan=performance.now()-t,delta=q('g[data-pick]').getBoundingClientRect().x-before;
    return {handlers,pan,delta};
  }};
}
async function run(browser,dir,rate,routes,stops){
  const ctx=await browser.newContext({viewport:{width:1360,height:840},serviceWorkers:'block'});
  try{
    await ctx.route('**/*',r=>r.request().url()==='https://workday.invalid/'?
      r.fulfill({contentType:'text/html',body:'<!doctype html><section class="rq-ui rq-section-trips"><div id="host"></div></section>'}):
      r.fulfill({contentType:'text/html',body:'<div class="auth__stub"></div>'}));
    const page=await ctx.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    const session=await ctx.newCDPSession(page);
    await session.send('Performance.enable');
    await session.send('Emulation.setCPUThrottlingRate',{rate});
    const metrics=async()=>Object.fromEntries((await session.send('Performance.getMetrics')).metrics.map(m=>[m.name,m.value]));
    const gc=async()=>{await session.send('HeapProfiler.collectGarbage');return metrics()};
    await page.goto('https://workday.invalid/');
    await page.addStyleTag({path:path.join(dir,'workspace.css')});
    for(const f of ['settings.js','trips-gps.js','trips.js'])await page.addScriptTag({path:path.join(dir,f)});
    await page.evaluate(mount,{routes,stops});
    const start=await gc(),load=await page.evaluate(()=>probe.load()),end=await metrics();
    const retained=await gc(),counts=await page.evaluate(()=>probe.check());
    const drag=await page.evaluate(()=>probe.pan());
    await page.evaluate(()=>probe.dispose());
    assert.deepEqual(errors,[]);
    assert.deepEqual(load.calls,{routes:Math.ceil(routes/100)+1,depots:2,gps:24});
    assert.deepEqual(counts,{labels:routes*stops>2000?stops:routes*stops,numbered:true,lines:24,positions:7200});
    assert(Math.abs(drag.delta-24)<1,JSON.stringify(drag));
    return {...load,...counts,...drag,task:(end.TaskDuration-start.TaskDuration)*1000,
      heapMiB:(retained.JSHeapUsedSize-start.JSHeapUsedSize)/1048576};
  }finally{await ctx.close()}
}
module.exports={mount};
if(require.main===module)(async()=>{
  const [base,next,n='5']=process.argv.slice(2);
  assert(base&&next&&Number.isInteger(+n)&&+n>0,'node tools/bench-trips.cjs BASE_DIR NEXT_DIR [runs]');
  const browser=await chromium.launch({channel:'chromium',headless:true,chromiumSandbox:true,
    proxy:{server:'http://127.0.0.1:9'},args:['--disable-quic','--host-resolver-rules=MAP * ~NOTFOUND']});
  try{
    console.log(JSON.stringify({browser:browser.version()}));
    for(const rate of [1,4])for(const [routes,stops] of [[1000,60],[24,70]]){
      const samples=[[],[]];
      for(let i=0;i<+n;i++)for(const ix of i%2?[1,0]:[0,1]){
        const sample=await run(browser,ix?next:base,rate,routes,stops);
        samples[ix].push(sample);
        console.log(JSON.stringify({rate,routes,stops,ix,i,...sample}));
      }
      const median=values=>{
        const v=values.sort((a,b)=>a-b),mid=Math.floor(v.length/2);
        return +((v[mid]+v[v.length-1-mid])/2).toFixed(2);
      };
      for(const [ix,rows] of samples.entries()){
        const keys=['list','selection','nextFrame','total','task','heapMiB','handlers','pan'];
        console.log(JSON.stringify({rate,routes,ix,median:Object.fromEntries(keys.map(k=>[k,median(rows.map(r=>r[k]))]))}));
      }
    }
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
