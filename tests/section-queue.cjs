'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../extension/workspace.js'),'utf8');
const code=source.slice(source.indexOf('function sectionQueue('),source.indexOf('let sectionLoads;'));

function fixture(withObservers=true){
  const sections=new Map(),loads=[],timers=new Map(),observers={},container={isConnected:true},document={hidden:false};
  let now=0,id=0,pressure;
  class IntersectionObserver {
    constructor(cb,opts){
      assert.equal(opts.root,container);
      observers[opts.rootMargin?'near':'visible']=this;
      this.watch=new Set();this.cb=cb;
    }
    observe(n){this.watch.add(n)}
    unobserve(n){this.watch.delete(n)}
    disconnect(){this.watch.clear()}
  }
  class PerformanceObserver {
    static supportedEntryTypes=['longtask'];
    constructor(cb){pressure=ms=>cb({getEntries:()=>[{duration:ms}]})}
    observe(opts){assert.equal(opts.type,'longtask')}
    disconnect(){pressure=null}
  }
  const window=withObservers?{IntersectionObserver,PerformanceObserver}:{};
  const ctx={window,...window,document,sections,container,config:{active:0},onDash:()=>true,
    sectionId:k=>k,sectionURL:k=>k,space:()=>({visible:[...sections.keys()]}),
    setTimeout(fn,delay){timers.set(++id,{fn,at:now+delay});return id},clearTimeout:key=>timers.delete(key),
    button:(label,click)=>({label,click}),embedSection:k=>loads.push(k)};
  const queue=vm.runInNewContext(code+'\nsectionQueue(container)',ctx);
  function add(k){
    const host={classList:{add(){},remove(){}},isConnected:true,append(btn){this.button=btn},replaceChildren(){}};
    const item={url:k,host,layout:0};sections.set(k,item);queue.add(k,item);return item;
  }
  function advance(ms=0){
    now+=ms;
    for(const [key,t] of timers)if(t.at<=now){timers.delete(key);t.fn()}
  }
  function signal(field,names,value=true){
    observers[field].cb([...names].map(k=>({target:sections.get(k).host,isIntersecting:value})));
  }
  return {queue,document,loads,add,advance,signal,pressure:ms=>pressure(ms),
    closed:()=>!pressure&&timers.size===0&&Object.values(observers).every(o=>!o.watch.size)};
}
test('visible beats preloads, manual focus wins the next slot, disposal cannot start removed work',()=>{
  const f=fixture(),[a,b,c,d,e]='abcde'.split('').map(f.add);
  f.signal('near','abcde');f.signal('visible','bcd');f.advance();
  assert.deepEqual(f.loads,['b','c']);
  e.host.button.click();assert.equal(f.loads.length,2);
  b.release();b.release();f.advance();assert.deepEqual(f.loads,['b','c','e']);
  a.dispose();c.dispose();f.advance();assert.deepEqual(f.loads,['b','c','e','d']);
  d.release();e.release();f.advance();assert.equal(f.loads.length,4);
  f.queue.close();assert(f.closed());
});
test('only one preload, a newly visible block can start, hidden tabs hold the queue',()=>{
  const f=fixture(),[a,b,c,d]='abcd'.split('').map(f.add);
  f.signal('near','abc');f.advance();assert.deepEqual(f.loads,['a']);
  f.signal('visible','c');f.advance();assert.deepEqual(f.loads,['a','c']);
  f.document.hidden=true;c.release();a.release();f.signal('visible','b');d.start();f.advance();
  assert.equal(f.loads.length,2);
  f.document.hidden=false;f.queue.refresh();f.advance();
  assert.deepEqual(f.loads,['a','c','d','b']);
  f.queue.close();assert(f.closed());
});
test('long tasks hold speculative work, cap automatic starts and extend the cooldown without evicting open forms',()=>{
  const f=fixture(),[a,b,c,d]='abcd'.split('').map(f.add);
  f.pressure(120);f.signal('near','abcd');f.signal('visible','ab');f.advance();
  assert.deepEqual(f.loads,['a']);
  d.start();assert.deepEqual(f.loads,['a','d']);
  d.release();f.advance(2200);f.pressure(180);f.advance(800);
  assert.deepEqual(f.loads,['a','d']);
  a.release();f.advance();assert.deepEqual(f.loads,['a','d','b']);
  b.release();f.advance(2199);assert.equal(f.loads.length,3);
  f.advance(1);assert.deepEqual(f.loads,['a','d','b','c']);
  c.release();f.queue.close();assert(f.closed());
});
test('fast tasks do not throttle, off-screen or stale targets stay parked, close removes timers',()=>{
  const f=fixture(),[a,b,c,d]='abcd'.split('').map(f.add);
  f.pressure(119);d.url='expired';f.signal('visible','abcd');f.signal('visible','c',false);
  f.advance();assert.deepEqual(f.loads,['a','b']);
  f.pressure(500);a.release();b.release();f.advance(3000);assert.equal(f.loads.length,2);
  f.signal('visible','c');f.queue.close();f.advance(3000);assert.equal(f.loads.length,2);assert(f.closed());
});
test('no observer APIs still respects the two-frame cap and resumes on release',()=>{
  const f=fixture(false),[a,b,c]='abc'.split('').map(f.add);
  assert.deepEqual(f.loads,['a','b']);a.release();f.advance();assert.deepEqual(f.loads,['a','b','c']);
  b.dispose();c.dispose();f.queue.close();assert(f.closed());
});
