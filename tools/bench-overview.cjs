'use strict';
// Local test of a real iframe with a minimal Maps stand-in and a real 30 s idle period.
// Measures retained JS heap, not native map memory, GPU usage or browser RSS.
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const {mount}=require('./bench-trips.cjs');

function fakeMaps(){
  class Geometry {
    constructor(coords,props,opts){
      this.coords=coords;this.props=props;this.opts=opts;
      this.events={add:(k,cb)=>{this.click=cb}};
    }
  }
  window.ymaps={
    ready:cb=>cb(),Placemark:Geometry,Polyline:Geometry,
    templateLayoutFactory:{createClass:html=>html},
    GeoObjectCollection:class{
      entries=[];
      add(o){this.entries.push(o)}
      getBounds(){return [[55.6,37.5],[55.8,37.7]]}
    },
    Map:class{
      geoObjects={removeAll:()=>{window.group=null},add:g=>{window.group=g}};
      container={fitToViewport(){}};
      setBounds(){} destroy(){window.group=null}
    }
  };
}
async function run(browser,dir,previous){
  const ctx=await browser.newContext({viewport:{width:1360,height:840},serviceWorkers:'block'});
  try{
    const origin='https://workday.invalid/',errors=[];
    const adapter=fs.readFileSync(path.join(dir,'trips-map.js'),'utf8');
    await ctx.route('**/*',r=>{
      if(!r.request().url().startsWith(origin))return r.abort();
      const body=r.request().url()===origin?
        '<section class="rq-ui rq-section-trips" id="rqwd-section-trips"><div id="host"></div></section><div style="height:3000px"></div>':
        '<div class="courier-route"></div><script>('+fakeMaps.toString()+')();'+adapter+'</script>';
      return r.fulfill({contentType:'text/html',body:'<!doctype html><body>'+body+'</body>'});
    });
    const page=await ctx.newPage();
    page.on('pageerror',e=>errors.push(e.message));
    const session=await ctx.newCDPSession(page);
    await session.send('Performance.enable');
    const snapshot=async()=>{
      await session.send('HeapProfiler.collectGarbage');
      const {metrics}=await session.send('Performance.getMetrics');
      const state=await page.evaluate(()=>{
        const frame=document.querySelector('iframe.rq-trip-frame'),group=frame?.contentWindow.group;
        return {svgNodes:document.querySelectorAll('.rq-trip-svg *').length,frame:!!frame,
          objects:group?.entries.length||0,gps:probe.calls.gps,selected:document.querySelector('.rq-trip-detail .rq-trip-name')?.textContent};
      });
      return {...state,heapMiB:+(metrics.find(m=>m.name==='JSHeapUsedSize').value/1048576).toFixed(2)};
    };
    await page.goto(origin);
    await page.addStyleTag({path:path.join(dir,'workspace.css')});
    for(const f of ['settings.js','trips-gps.js','trips.js'])await page.addScriptTag({path:path.join(dir,f)});
    await page.evaluate(mount,{routes:24,stops:70});
    const ready=()=>page.waitForFunction(()=>document.querySelector('.rq-trip-visible iframe')?.contentWindow.group?.entries.length===1704);
    await page.evaluate(()=>document.querySelector('.rq-trip-top .rq-primary').click());
    await page.waitForSelector('.rq-trip-row');await page.evaluate(()=>document.querySelector('.rq-day-tools .rq-primary').click());
    await ready();
    await page.evaluate(()=>document.querySelector('iframe').contentWindow.group.entries.find(o=>o.props.iconContent==='23').click());
    await ready();
    const active=await snapshot();
    assert.equal(active.gps,24);assert.match(active.selected,/23/);
    if(previous)return {active};
    assert.equal(active.svgNodes,0);
    await page.evaluate(()=>scrollTo(0,document.body.scrollHeight));
    await page.waitForFunction(()=>!document.querySelector('iframe.rq-trip-frame'),null,{timeout:37000});
    const idle=await snapshot();
    assert.equal(idle.objects,0);assert.equal(idle.svgNodes,0);
    const start=Date.now();
    await page.evaluate(()=>scrollTo(0,0));await ready();
    const resumeMs=Date.now()-start,back=await snapshot();
    assert.equal(back.gps,active.gps);assert.equal(back.selected,active.selected);assert.equal(back.svgNodes,0);
    assert.deepEqual(errors,[]);
    await page.evaluate(()=>probe.dispose());
    return {active,idle,back,resumeMs};
  }finally{await ctx.close()}
}
(async()=>{
  const [base,next]=process.argv.slice(2);
  assert(base&&next,'node tools/bench-overview.cjs BASE_DIR NEXT_DIR');
  const browser=await chromium.launch({channel:'chromium',headless:true,chromiumSandbox:true,
    proxy:{server:'http://127.0.0.1:9'},args:['--disable-quic','--host-resolver-rules=MAP * ~NOTFOUND']});
  try{
    console.log('previous',JSON.stringify(await run(browser,base,true)));
    console.log('current',JSON.stringify(await run(browser,next,false)));
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
