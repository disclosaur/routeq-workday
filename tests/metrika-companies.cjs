'use strict';
// Exercise the exact packaged service worker. Hold an HTTP reply open while
// the user switches accounts, revokes one consent or queues a second request.
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const assert=require('node:assert/strict');
const base=path.resolve(__dirname,'..','extension');
const read=file=>fs.readFileSync(path.join(base,file),'utf8');
const manifest=JSON.parse(read('manifest.template.json'));
const ext='chrome-extension://'+'b'.repeat(32)+'/',id='b'.repeat(32);
const popup={id,url:ext+'popup.html'};
const companyURL=c=>'https://yandex.ru/courier/companies/'+c+'/depots/all/dashboard';
const state={},calls=[],snapshots=[],key=c=>'rq.metrics.'+c;
const a='12345',b='9223372036854775807';
let listener,host,release;
const local={
  get:async k=>({[k]:structuredClone(state[k])}),
  set:async v=>Object.assign(state,structuredClone(v)),
  remove:async k=>{delete state[k]}
};
const runtime={id,getManifest:()=>manifest,getURL:p=>ext+p,onMessage:{addListener:f=>listener=f},
  sendMessage:async msg=>{
    assert.equal(msg.type,'rq-send-validated');
    assert.equal(msg.event.pilot,'C'+host);
    assert.equal(msg.event.installation,state[key(host)].installation);
    calls.push([host,msg.event.action]);
    snapshots.push(structuredClone(msg.event.layout));
    if(msg.event.action!=='summary_open')return true;
    return new Promise(resolve=>{release=ok=>{release=null;resolve(ok)}});
  }};
const offscreen={
  hasDocument:async()=>!!host,
  createDocument:async({url})=>{assert(!host);host=new URL(ext+url).searchParams.get('company')},
  closeDocument:async()=>{host=null;release?.(false)}
};
const ctx=vm.createContext({crypto,URL,chrome:{runtime,storage:{local},offscreen},
  importScripts:(...files)=>{for(const f of files)vm.runInContext(f==='pilot.js'?"globalThis.RQPilot={endpoint:'tag:10001'}":read(f),ctx)}});
vm.runInContext(read('worker.js'),ctx);
function send(m,sender){
  return new Promise(resolve=>{
    if(!listener(m,sender,r=>resolve(structuredClone(r))))resolve(null);
  });
}
const setting=(company,enabled)=>send({type:enabled===undefined?'rq-metrics-get':'rq-metrics-set',company,enabled},popup);
const hit=(company,action,current=company,installation=state[key(company)]?.installation)=>
  send({type:'rq-metrics-hit',company,event:{action,block:'fast'},installation},
    {id,frameId:0,url:companyURL(a),tab:{id:5,url:companyURL(current)}});
const flush=()=>new Promise(r=>setImmediate(r));
(async()=>{
  for(const company of ['0','00','-1','1/2','1?x=3','1.1','a','',42]){
    assert.equal(await setting(company,true),null);
  }
  const previous={pilot:'P01',endpoint:ctx.RQPilot.endpoint,installation:'123456789012345678'};
  state[key(a)]=previous;
  assert.equal((await setting(a)).enabled,false);
  assert(!await hit(a,'shortcut_trips'));
  assert((await setting(a,true)).enabled);
  assert((await setting(b,true)).enabled);
  const old=state[key(a)].installation;
  const event={action:'shortcut_trips',block:'fast'};
  const msg={type:'rq-metrics-hit',company:a,installation:old,event};
  const sender={id,frameId:0,url:companyURL(a),tab:{id:5,url:companyURL(a)}};
  assert.equal(await send({type:'rq-metrics-set',company:a,enabled:false},sender),null);
  for(const other of [{...sender,frameId:1},{...sender,id:'external'},{...sender,url:''},
        {...sender,url:'https://example.org/'},{...sender,tab:{id:5,url:companyURL(b)}}]){
    assert.equal(await send(msg,other),null);
  }
  for(const key of ['installation','version','pilot','address','coordinates','route_id','freeText']){
    assert.equal(await send({...msg,event:{...event,[key]:'test'}},sender),null);
  }
  assert.deepEqual(calls,[]);
  assert.notEqual(old,previous.installation);
  assert.notEqual(old,state[key(b)].installation);
  assert(!await hit(a,'shortcut_trips',b));
  assert(!await hit(b,'shortcut_trips',b,old));
  assert.deepEqual(calls,[]);
  // B is already queued but still has no frame. Its opt-out must spare A.
  const first=hit(a,'summary_open');await flush();
  const queued=hit(b,'shortcut_trips');await flush();
  const revokeB=setting(b,false);await flush();
  assert.equal(host,a);release(true);
  assert(await first);assert(!await queued);await revokeB;
  assert.equal(state[key(b)],undefined);assert.equal(host,a);
  assert.deepEqual(calls,[[a,'summary_open']]);
  // Closing A during the request must discard its backlog, not B's next hit.
  await setting(b,true);
  const pending=hit(a,'summary_open');await flush();
  const late=hit(a,'shortcut_trips'),next=hit(b,'shortcut_trips');
  await flush();const stop=setting(a,false);
  assert(!await pending);assert(!await late);assert(await next);await stop;
  assert.equal(state[key(a)],undefined);assert.equal(host,b);
  assert.deepEqual(calls,[[a,'summary_open'],[a,'summary_open'],[b,'shortcut_trips']]);
  await setting(a,true);
  assert(!await hit(a,'shortcut_trips',a,old));assert.equal(calls.length,3);
  const space=ctx.RQWorkday.keyFor(a);
  const config=structuredClone(ctx.RQWorkday.init());
  config.spaces[0].widths.fast=4;
  const holding=hit(a,'summary_open');await flush();
  const beforeFirstSave=hit(a,'shortcut_trips');
  state[space]=config;
  const atFour=hit(a,'shortcut_trips');
  config.spaces[0].widths.fast=8;
  const atEight=hit(a,'shortcut_trips');
  release(true);
  assert((await Promise.all([holding,beforeFirstSave,atFour,atEight])).every(Boolean));
  assert.equal(snapshots.at(-3),undefined);
  assert.deepEqual(snapshots.slice(-2).map(rows=>rows.find(r=>r[0]==='fast')[1]),[4,8]);
  await setting(a,false);await setting(b,false);assert(!host);
  console.log('PASS: packaged worker, opt-in migration, large string ID, mismatched tab, independent revocation, queued layouts unsaved -> 4 -> 8.');
})().catch(err=>{console.error(err.name,err.stack.match(/metrika-companies.cjs:\d+:\d+/)?.[0]);process.exitCode=1});
