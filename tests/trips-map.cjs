'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../extension/trips.js'),'utf8');
function fixture(){
  const timers=new Map(),RQWorkday={},document={hidden:false,documentElement:{dataset:{}}};
  let now=0,observe,watching=false,live=true;
  const pane={};
  class IntersectionObserver {
    constructor(cb){observe=cb}
    observe(target){assert.equal(target,pane);watching=true}
    disconnect(){watching=false}
  }
  class CustomEvent extends Event {constructor(type,opts){super(type,opts);this.detail=opts.detail}}
  const context={window:{IntersectionObserver},IntersectionObserver,RQWorkday,document,URL,Event,CustomEvent,
    location:{origin:'https://yandex.ru'},Date:{now:()=>now},
    setTimeout(fn,ms){timers.set(fn,now+ms);return fn},clearTimeout(fn){timers.delete(fn)}};
  vm.runInNewContext(src.replace('globalThis.RQWorkday.trips=trips;','Object.assign(RQWorkday,{mapLifetime,nativeView});'),context);
  function advance(ms){
    now+=ms;
    for(const [fn,deadline] of timers)if(deadline<=now){timers.delete(fn);fn()}
  }
  return {...RQWorkday,pane,document,advance,leave:()=>{live=false},current:()=>live,
    view:isIntersecting=>observe([{isIntersecting}]),get watching(){return watching},get timers(){return timers.size}};
}

test('overview unload uses one continuous absence and waits for both tab and pane on resume',()=>{
  const f=fixture(),events=[];
  const map=f.mapLifetime(f.pane,f.current,()=>events.push('release'),()=>events.push('resume'));
  map.setActive(true);f.view(false);f.advance(29999);f.view(true);f.advance(1);
  assert.deepEqual(events,[]);assert.equal(f.timers,0);
  f.view(false);f.advance(15000);map.setActive(true);f.document.hidden=true;map.visibility();f.advance(15000);
  assert.deepEqual(events,['release']);assert(map.setActive(true));assert.equal(f.timers,0);
  f.view(true);assert.deepEqual(events,['release']);
  f.document.hidden=false;map.visibility();map.visibility();assert.deepEqual(events,['release','resume']);
  f.document.hidden=true;map.visibility();f.advance(30000);assert.equal(events.at(-1),'release');
  map.setActive(false);f.document.hidden=false;map.visibility();assert.equal(events.length,3);
  map.stop();assert(!f.watching);
});

test('card, reset, stale company and disposal cannot revive an old overview',()=>{
  const f=fixture(),map=f.mapLifetime(f.pane,f.current,()=>assert.fail('stale unload'),()=>assert.fail('stale resume'));
  map.setActive(true);f.view(false);assert.equal(f.timers,1);
  map.setActive(false);assert.equal(f.timers,0);f.document.hidden=true;map.visibility();f.advance(60000);
  map.setActive(true);f.leave();f.advance(30000);f.view(true);assert.equal(f.timers,0);
  map.stop();assert(!f.watching);
});

test('only an acknowledged layer releases the preview and teardown cancels stale callbacks',()=>{
  const f=fixture(),events=[],slot={classList:{add(){},remove(){},toggle(){}},append(){}};
  const url='https://yandex.ru/courier/companies/1/depots/1/couriers/2/routes/3?date=2026-12-25';
  let layer,frame;
  const doc={URL:url,querySelector:q=>q.startsWith('.courier-route')?{}:null,
    body:{append:node=>{node.isConnected=true}},
    createElement(){
      layer=Object.assign(new EventTarget(),{style:{},dataset:{},ownerDocument:doc,remove(){this.isConnected=false}});
      layer.addEventListener('rq-trips-release',()=>events.push('destroy'));
      return layer;
    }};
  const native=f.nativeView({slot,current:f.current,select(){},ready:()=>events.push('ready'),failed:()=>events.push('failed'),
    el:()=>frame={contentDocument:doc,setAttribute(){},remove(){events.push('removed')}}});
  const show=()=>native.show(url,'map',[{index:0,route:'3',markers:[[55,37,1,'1','1']],paths:[]}],'3',true);
  show();assert(!native.visible);assert.deepEqual(events,[]);
  layer.dispatchEvent(new Event('rq-trips-painted'));assert(native.visible);
  assert.deepEqual(events,['ready']);native.stop();assert.equal(f.timers,0);assert(!native.visible);
  assert.equal(frame.onload,null);assert.equal(frame.onerror,null);
  layer.dispatchEvent(new Event('rq-trips-painted'));assert.deepEqual(events,['ready','destroy','removed']);
  show();f.advance(19000);assert.equal(f.timers,0);
  assert.deepEqual(events.slice(-3),['destroy','removed','failed']);
  show();layer.dispatchEvent(new Event('rq-trips-painted'));frame.onerror();assert.equal(f.timers,0);
  assert.deepEqual(events.slice(-4),['ready','destroy','removed','failed']);
});
