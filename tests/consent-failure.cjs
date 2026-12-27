'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'..','extension',file),'utf8');
const manifest=JSON.parse(read('manifest.template.json'));
const id='c'.repeat(32),ext='chrome-extension://'+id+'/',popup={id,url:ext+'popup.html'};
const a='101',b='202',key=company=>'rq.metrics.'+company;

function storageArea(){
  const data={};
  const keys=k=>k==null?Object.keys(data):typeof k==='string'?[k]:Array.isArray(k)?k:Object.keys(k);
  const api={
    async get(k){
      const selected=keys(k);
      if(api.fail==='get'&&selected.includes(key(a)))throw Error('get failed');
      return structuredClone(Object.fromEntries(selected.filter(n=>Object.hasOwn(data,n)).map(n=>[n,data[n]])));
    },
    async set(values){
      if(api.fail==='writes')throw Error('set failed');
      Object.assign(data,structuredClone(values));
    },
    async remove(k){
      const selected=keys(k);
      if(['remove','writes'].includes(api.fail)&&selected.includes(key(a)))throw Error('remove failed');
      for(const n of selected)delete data[n];
    }
  };
  return api;
}

function fixture(){
  const storage={local:storageArea(),session:storageArea()},calls=[];
  let listener,onInstalled,host,sequence=0;
  const crypto={getRandomValues:array=>array.fill(++sequence)};
  const runtime={id,getManifest:()=>manifest,getURL:p=>ext+p,onMessage:{addListener:f=>listener=f},
    onInstalled:{addListener:f=>onInstalled=f},
    async sendMessage(msg){calls.push([host,msg.type,msg.event?.installation]);return true}};
  const offscreen={
    hasDocument:async()=>!!host,
    createDocument:async({url})=>{host=new URL(ext+url).searchParams.get('company')},
    closeDocument:async()=>{host=null}
  };
  function restart(browser=false){
    if(browser){storage.session=storageArea();host=null}
    listener=null;
    const ctx=vm.createContext({crypto,URL,chrome:{runtime,storage,offscreen},
      importScripts:(...files)=>{for(const f of files)vm.runInContext(
        f==='pilot.js'?"globalThis.RQPilot={endpoint:'tag:10001'}":read(f),ctx)}});
    vm.runInContext(read('worker.js'),ctx);
  }
  restart();
  const send=(msg,sender=popup)=>new Promise(resolve=>{
    if(!listener(msg,sender,r=>resolve(structuredClone(r))))resolve(null);
  });
  const setting=(company,enabled)=>send({type:enabled===undefined?'rq-metrics-get':'rq-metrics-set',company,enabled});
  const hit=(company,installation)=>{
    const url='https://yandex.ru/courier/companies/'+company+'/depots/all/dashboard';
    return send({type:'rq-metrics-hit',company,installation,event:{action:'shortcut_trips',block:'fast'}},
      {id,frameId:0,url,tab:{id:5,url}});
  };
  const installation=async company=>(await storage.local.get(key(company)))[key(company)]?.installation;
  const install=reason=>onInstalled({reason});
  const open=company=>send({type:'rq-metrics-get',opening:true,company});
  return {storage,runtime,calls,restart,send,setting,hit,installation,install,open};
}

for(const failure of [null,'get','remove']){
  test('consent stays revoked '+(failure?'after local.'+failure+' fails':'after normal removal'),async()=>{
    const {storage,calls,restart,send,setting,hit,installation}=fixture();
    for(const company of [a,b])assert.equal((await setting(company,true)).enabled,true);
    const old=await installation(a),other=await installation(b);
    assert.equal(await hit(a,old),true);
    assert.deepEqual(calls,[[a,'rq-send-validated',old]]);

    storage.local.fail=failure;
    const reply=await setting(a,false);
    storage.local.fail=null; // Further reads must work, even when revocation failed.
    if(failure)assert.equal(reply.error,'revoke');
    if(!failure){
      assert.equal(reply.enabled,false);
      assert.deepEqual(await storage.local.get(key(a)),{});
    }
    async function blocked(){
      const before=calls.length;
      await Promise.all([hit(a,old),hit(a,old),send({type:'rq-metrics-view',company:a})]);
      assert.equal(calls.length,before,'revoked company reached the channel');
      assert.equal((await setting(a)).enabled,false);
      assert.equal(await hit(b,other),true);
      assert.deepEqual(calls.slice(before),[[b,'rq-send-validated',other]]);
    }
    await blocked();
    restart();
    await blocked();
    restart(true); // The browser drops both the session and the offscreen document.
    await blocked();

    assert.equal((await setting(a,false)).enabled,false);
    assert.deepEqual(await storage.local.get(key(a)),{});
    assert.equal((await setting(a,true)).enabled,true);
    const fresh=await installation(a),before=calls.length;
    assert.notEqual(fresh,old);
    assert(!await hit(a,old));
    assert.equal(await hit(a,fresh),true);
    assert.deepEqual(calls.slice(before),[[a,'rq-send-validated',fresh]]);
  });
}

test('reading a setting never sends and declined choice survives restarts',async()=>{
  const {setting,send,calls,restart,installation}=fixture();
  const first=await setting(a);
  assert(!first.enabled&&!first.declined);
  assert.equal(await installation(a),undefined);
  await send({type:'rq-metrics-view',company:a});
  assert.equal(calls.length,0);
  await setting(a,false);
  restart(true);
  const optedOut=await setting(a);
  assert(optedOut.declined&&!optedOut.enabled);
  assert(!(await setting(b)).enabled);
});

test('if disk writes fail, the session guard survives worker restart until retry',async()=>{
  const {setting,storage,calls,hit,restart,installation}=fixture();
  await setting(a,true);
  const old=await installation(a);
  storage.local.fail='writes';
  assert.equal((await setting(a,false)).error,'revoke');
  restart();
  assert.equal((await setting(a)).error,'revoke');
  await hit(a,old);
  assert.equal(calls.length,0);
  storage.local.fail=null;
  const retry=await setting(a,false);
  assert(retry.declined&&!retry.error);
  restart(true);
  assert.equal(await installation(a),undefined);
  assert((await setting(a)).declined);
});

test('0.10.2 grants remain per company, a missing legacy record never becomes consent',async()=>{
  const {storage,calls,setting,installation,hit}=fixture();
  const old='100000000000000123';
  await storage.local.set({[key(a)]:{pilot:'C'+a,endpoint:'tag:10001',installation:old,recent:[]}});
  assert.equal((await setting(a)).enabled,true);
  assert.equal(await installation(a),old);
  const unknown=await setting(b);
  assert(!unknown.enabled&&!unknown.declined);
  assert(!await hit(b,old));
  assert.equal(calls.length,0);
});

test('only a new full install defaults on when the popup detects the company',async()=>{
  const {install,open,setting,send,calls,restart,installation,hit}=fixture();
  await install('install');
  assert.equal((await setting(a)).enabled,false); // manual entry
  assert.equal(await installation(a),undefined);
  await send({type:'rq-metrics-view',company:a});
  const url='https://yandex.ru/courier/companies/'+a;
  assert.equal(await send({type:'rq-metrics-get',opening:true,company:a},{id,url,tab:{id:5,url},frameId:0}),null);
  assert.equal(calls.length,0);
  assert.equal(await installation(a),undefined);
  assert.equal((await open(a)).enabled,true);
  const old=await installation(a);
  assert.equal(await hit(a,old),true);
  assert.equal((await open(a)).enabled,true);
  assert.equal(await installation(a),old);
  assert.equal(await installation(b),undefined);
  assert.equal((await setting(a,false)).enabled,false);
  restart(true);
  await install('update');
  assert.equal((await open(a)).enabled,false);
  assert.equal(await installation(a),undefined);
  assert.equal((await open(b)).enabled,true);
  assert.equal((await setting(a,true)).enabled,true);
  assert.notEqual(await installation(a),old);
});

test('legacy update, different counter or missing install marker keep collection off',async()=>{
  const {install,open,setting,storage,installation}=fixture();
  await install('update');
  assert.equal((await open(a)).enabled,false);
  await storage.local.set({'rq.metricsDefaultEndpoint':'tag:20002'});
  assert.equal((await open(a)).enabled,false);
  assert.equal(await installation(a),undefined);
  assert.equal((await setting(a,true)).enabled,true);
  assert.equal((await open(a)).enabled,true);
  assert.equal((await open(b)).enabled,false);
});

test('a concurrent revocation wins over the new-install default',async()=>{
  const {install,open,setting,installation,restart}=fixture();
  await install('install');
  await Promise.all([open(a),setting(a,false)]);
  restart(true);
  assert.equal((await open(a)).enabled,false);
  assert.equal(await installation(a),undefined);
});

const turn=()=>new Promise(resolve=>setImmediate(resolve));
test('menu reads and opt-out do not wait for HTTP, even behind another company',async()=>{
  const {runtime,setting,installation,hit,storage}=fixture();
  await setting(a,true);await setting(b,true);
  const old=await installation(a),other=await installation(b);
  let release,menu,off;
  runtime.sendMessage=()=>new Promise(resolve=>{release=resolve});
  const first=hit(a,old);await turn();
  const queued=hit(b,other);await turn();
  setting(b).then(v=>menu=v);await turn();
  assert.equal(menu?.enabled,true);
  setting(b,false).then(v=>off=v);await turn();
  assert.equal(off?.declined,true);
  assert.equal(await installation(b),undefined);
  await setting(a,false);
  await setting(a,true);
  const fresh=await installation(a);
  assert.notEqual(fresh,old);
  release(true);
  await first;assert(!await queued);
  const state=(await storage.local.get(key(a)))[key(a)];
  assert.equal(state.installation,fresh);
  assert.equal(state.delivery,undefined);
});

test('only outstanding hits consume capacity and duplicate receipts are not rewritten',async()=>{
  const {runtime,storage,setting,hit,installation}=fixture();
  await setting(a,true);
  const uid=await installation(a);
  const set=storage.local.set;
  let calls=0,writes=0,release;
  storage.local.set=async values=>{if(values[key(a)])writes++;return set(values)};
  runtime.sendMessage=async()=>++calls===30?new Promise(resolve=>{release=resolve}):true;
  const batch=Array.from({length:30},()=>hit(a,uid));
  assert.equal(await hit(a,uid),null);
  await turn();
  assert.equal(calls,30);
  const next=hit(a,uid);
  release(true);
  assert((await Promise.all([...batch,next])).every(Boolean));
  assert.equal(calls,31);assert.equal(writes,1);
});

test('revoked backlog cannot consume the next installation’s queue capacity',async()=>{
  const {runtime,setting,installation,hit}=fixture();
  await setting(a,true);await setting(b,true);
  const old=await installation(b);
  let release;
  const sent=[];
  runtime.sendMessage=async({event})=>{
    sent.push(event.installation);
    if(sent.length===1)return new Promise(resolve=>{release=resolve});
    return true;
  };
  const first=hit(a,await installation(a));await turn();
  const backlog=Array.from({length:30},()=>hit(b,old));
  await turn();
  await setting(b,false);await setting(b,true);
  const fresh=await installation(b);
  const next=hit(b,fresh);
  release(true);
  assert(await first);
  assert(!(await Promise.all(backlog)).some(Boolean));
  assert(await next);assert.deepEqual(sent,[await installation(a),fresh]);
});
