'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../extension/trips-gps.js'),'utf8');
const turn=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(n=4){
  const timers=new Map(),calls=[],waiting=[],RQWorkday={};
  let active=true,paints=0,peak=0,time=1800000000000;
  vm.runInNewContext(src,{RQWorkday,URL,AbortController,Date:{now:()=>time},
    setTimeout(fn,ms){timers.set(fn,time+ms);return fn},clearTimeout(fn){timers.delete(fn)}});
  function advance(ms){
    time+=ms;
    for(const [fn,deadline] of timers)if(deadline<=time){timers.delete(fn);fn()}
  }
  const from=1700000000;
  const rows=Array.from({length:n},(_,i)=>({route:String(1000+i),timing:{from,last:from+14399}}));
  const tracker=RQWorkday.gps.manager({company:'101',current:()=>active,coordinate:()=>true,notify:()=>paints++,
    readPage(url,signal){
      calls.push({url:url.href,signal});
      const start=Number(url.searchParams.get('from'));
      return new Promise(resolve=>{
        waiting.push(()=>resolve([0,5].map(i=>({timestamp:start+i,lat:55,lon:37+i/100}))));
        peak=Math.max(peak,waiting.length);
      });
    }});
  async function finish(){waiting.splice(0).forEach(f=>f());await turn()}
  return {tracker,rows,calls,finish,advance,leave:()=>{active=false},get paints(){return paints},
    get peak(){return peak},get timers(){return timers.size}};
}

test('hidden tabs park GPS between windows, resume without gaps or duplicate reads',async()=>{
  const f=fixture(),{tracker,rows,calls}=f;
  tracker.setHidden(true);tracker.sync(rows);assert.equal(calls.length,0);
  tracker.setHidden(false);assert.equal(calls.length,3);
  tracker.setHidden(true);await f.finish();f.advance(60000);
  assert.equal(calls.length,3);assert.equal(f.paints,0);assert.equal(f.timers,0);
  tracker.setHidden(false);await turn();assert.equal(calls.length,6);
  tracker.setHidden(true);await f.finish();f.advance(60000);
  assert.equal(f.paints,0);assert.equal(calls.length,6);
  tracker.setHidden(false);await f.finish();await f.finish();f.advance(120);
  assert.equal(f.paints,1);assert.equal(f.peak,3);
  assert.equal(calls.length,8);assert.equal(new Set(calls.map(c=>c.url)).size,8);
  assert(rows.every(r=>r.gps.status==='ok'&&r.gps.count===4&&r.gps.lines===2&&r.gps.gaps===1));
  assert(calls.every(c=>!c.signal.aborted));
  tracker.reset();assert.equal(f.timers,0);
});

test('reset or changing companies while hidden cancels active and parked jobs',async()=>{
  for(const parked of [true,false]){
    const f=fixture(),{tracker,rows,calls}=f;
    tracker.sync(rows);tracker.setHidden(true);
    if(parked)await f.finish();
    f.leave();tracker.reset();tracker.setHidden(false);
    await f.finish();f.advance(60000);
    assert.equal(calls.length,3);assert(calls.every(c=>c.signal.aborted));
    assert(rows.every(r=>!r.gps));assert.equal(f.paints,0);assert.equal(f.timers,0);
  }
});

test('deselecting a parked route never restarts it or extends the active deadline',async()=>{
  const f=fixture(2),{tracker,rows,calls}=f;
  tracker.sync(rows);f.advance(20000);tracker.setHidden(true);await f.finish();
  tracker.sync(rows.slice(1));f.advance(90000);tracker.setHidden(false);await turn();
  assert.equal(calls.length,3);assert(calls[2].url.includes('/1001/'));
  assert(!rows[0].gps);assert(calls[0].signal.aborted);assert(!calls[2].signal.aborted);
  f.advance(10001);assert(calls[2].signal.aborted);
  tracker.reset();await f.finish();assert.equal(f.timers,0);
});

test('focus gets the next slot even outside the first batch, without interrupting active reads',async()=>{
  const f=fixture(28),{tracker,rows,calls}=f;
  const route=i=>new URL(calls[i].url).pathname.split('/').at(-2);
  tracker.sync(rows,false,'1027');
  assert.equal(route(0),'1027');
  assert.equal(rows.filter(r=>r.gps).length,24);
  tracker.sync(rows,false,'1014');
  tracker.sync(rows,false,'1014');
  await f.finish();await f.finish();
  assert.equal(route(6),'1014');
  tracker.sync(rows,false,'1025');
  tracker.sync(rows,false,'1026');
  assert.equal(rows.filter(r=>r.gps).length,24);
  await f.finish();await f.finish();
  assert.equal(route(12),'1026');assert.equal(route(13),'1025');
  for(let i=0;i<16;i++)await f.finish();
  assert.equal(calls.length,48);assert.equal(rows.filter(r=>!r.gps).length,4);
  const last=rows.filter(r=>!r.gps).at(-1);
  tracker.sync(rows,false,last.route);
  await f.finish();await f.finish();
  assert.equal(route(48),last.route);assert.equal(calls.length,50);
  tracker.sync(rows,true,last.route);
  await f.finish();await f.finish();
  assert.equal(f.peak,3);assert.equal(calls.length,56);
  assert.equal(new Set(calls.map(c=>c.url)).size,56);
  assert(calls.every(c=>!c.signal.aborted));assert(rows.every(r=>r.gps.status==='ok'));
  tracker.reset();assert.equal(f.timers,0);
});

test('adding a focused route while the queue is full or hidden preserves the batch cap',async()=>{
  const f=fixture(25),{tracker,rows,calls}=f;
  tracker.setHidden(true);tracker.sync(rows.slice(0,24));
  tracker.sync(rows,false,'1024');
  assert(!rows[23].gps);assert.equal(calls.length,0);
  tracker.setHidden(false);
  assert(calls[0].url.includes('/1024/'));assert.equal(calls.length,3);
  tracker.sync(rows,false,'1024');
  tracker.sync(rows,false,'1023');
  assert.equal(calls.length,3);assert.equal(rows.filter(r=>r.gps).length,24);
  tracker.reset();await f.finish();assert.equal(f.timers,0);assert(rows.every(r=>!r.gps));
});

test('untrackable focus outside a full batch never displaces a usable route',async()=>{
  for(const [fields,status] of [[{timing:null},'unknown'],[{partial:true},'unknown'],[{timing:{from:1900000000}},'future']]){
    const f=fixture(25),{tracker,rows,calls}=f;
    Object.assign(rows[24],fields);
    tracker.sync(rows);tracker.sync(rows,false,rows[24].route);
    assert.equal(rows[24].gps.status,status);
    for(let i=0;i<16;i++)await f.finish();
    assert.equal(calls.length,48);assert(rows.slice(0,24).every(r=>r.gps?.status==='ok'));
    tracker.reset();assert.equal(f.timers,0);
  }
});
