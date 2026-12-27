'use strict';
importScripts('settings.js','analytics.js','pilot.js','transport.js');
const {scopeAt,keyFor,checked,init}=RQWorkday;
const {valid,layout,pilot,pseudo,uses}=RQAnalytics;
const {endpoint}=RQPilot;
const store=chrome.storage.local;
const queue=new Map(),generation=new Map(),blocked=new Set();
const session=chrome.storage.session;
const version=chrome.runtime.getManifest().version;
const preview=!endpoint;
const codeFor=id=>'C'+id;
const stateKey=company=>'rq.metrics.'+company;
const denyKey=company=>'rq.metricsOff.'+company;
const read=async key=>(await store.get(key))[key];
const enabled=(state,code)=>!!state&&state.pilot===code&&state.endpoint===endpoint&&pseudo(state.installation);
function installation(){
  const data=crypto.getRandomValues(new Uint32Array(2));
  return String(100000000000000000n+((BigInt(data[0])<<32n)|BigInt(data[1]))%900000000000000000n);
}
// 0.10.2 erased the record on refusal. Only a fresh install of the full
// package may use the advertised default. Updates and counter changes cannot.
const defaultKey='rq.metricsDefaultEndpoint';
let installing;
chrome.runtime.onInstalled?.addListener(({reason})=>{
  if(reason==='install'&&endpoint)installing=store.set({[defaultKey]:endpoint}).catch(()=>{});
  return installing;
});
const denyInSession=async key=>!!session&&(await session.get(key))[key]===true;
async function denied(company){
  const key=denyKey(company);
  return blocked.has(company)||await read(key)===true||await denyInSession(key);
}
function status(code,state,extra={}){
  const on=enabled(state,code);
  return {enabled:on,preview,pilot:code,supported:!!chrome.offscreen?.createDocument,
    delivery:on?state.delivery:null,recent:on&&preview?state.recent.filter(valid):[],...extra};
}
async function revoke(company,code){
  const key=stateKey(company),guard=denyKey(company);
  // Don't require a successful read to revoke. Set the guard before removing
  // the pseudonym. The session guard also survives a service worker restart.
  for(let i=0;i<2;i++){
    try{await store.set({[guard]:true})}catch{}
    try{await store.remove(key)}catch{
      // Scrub the ID even if deleting the record itself failed.
      try{await store.set({[key]:null})}catch{}
    }
    try{
      if(await read(guard)===true&&await read(key)===undefined)
        return status(code,null,{declined:true});
    }catch{}
  }
  return status(code,null,{declined:true,error:'revoke'});
}
async function configure(msg,company,code,epoch,latch){
  const key=stateKey(company),guard=denyKey(company);
  if(msg.type==='rq-metrics-set'&&msg.enabled===false){
    await latch;
    return revoke(company,code);
  }
  const off=await denied(company);
  const state=await read(key);
  if(msg.type==='rq-metrics-get'){
    if(off){
      if(state!==undefined||await read(guard)!==true)return status(code,null,{declined:true,error:'revoke'});
      return status(code,null,{declined:true});
    }
    // Only the popup opened inside a detected company may apply the default.
    // Plain reads, manual ID entry and a previous choice are side-effect free.
    if(msg.opening!==true||state!==undefined||!chrome.offscreen?.createDocument)return status(code,state);
    await installing;
    if(await read(guard)!==undefined||await read(defaultKey)!==endpoint)return status(code,state);
  }
  if(epoch!==generation.get(company))return status(code,null,{declined:true});
  if(!off&&enabled(state,code))return status(code,state);
  // Re-enabling after a refusal always rotates the installation ID.
  const next={pilot:code,endpoint,installation:installation(),recent:[]};
  if(session)await session.remove(guard);
  if(epoch!==generation.get(company))return status(code,null,{declined:true});
  await store.set({[key]:next,[guard]:false});
  if(epoch!==generation.get(company))return status(code,null,{declined:true});
  blocked.delete(company);
  return status(code,next);
}
async function track(msg,company,code,epoch,snapshot){
  if(epoch!==generation.get(company)||await denied(company))return;
  const key=stateKey(company),state=await read(key);
  const view=msg.type==='rq-metrics-view';
  if(!enabled(state,code)||!view&&msg.installation!==state.installation)return;
  const captured=await snapshot;
  if(!captured)return;
  const {saved}=captured;
  const config=saved?checked(saved):init();
  const space=config.spaces[config.active],rows=layout(space);
  const details=view?(config.enabled?{action:'switch',layout:rows}:{action:'native'}):msg.event;
  const event={...details,installation:state.installation,pilot:code,version};
  const {action,block}=event;
  if(uses.includes(action)&&Object.hasOwn(event,'layout'))return;
  if(!valid(event)||config.enabled===(action==='native'))return;
  // Accept layout changes only after storage reflects this exact snapshot.
  if(event.layout&&JSON.stringify(rows)!==JSON.stringify(event.layout))return;
  if(block&&action!=='hide'&&!rows.some(r=>r[0]===block))return;
  if(epoch!==generation.get(company))return;
  // A fresh default is visible, but it has not yet been saved by the user.
  if(uses.includes(action)&&saved&&
     (msg.observed===undefined||msg.observed===JSON.stringify(rows)))event.layout=rows;
  if(!valid(event))return;
  if(preview){
    state.recent=[event,...state.recent].slice(0,20);
    await store.set({[key]:state});return true;
  }
  const ok=await sendTag(event,company,epoch).catch(()=>false);
  if(epoch===generation.get(company)){
    state.delivery={action,ok};
    await store.set({[key]:state});
  }
  return ok;
}
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(!endpoint)return;
  if(sender.id!==chrome.runtime.id||!/^\d+$/.test(msg?.company||'')||typeof msg.company!=='string')return;
  const company=msg.company,code=codeFor(company);
  if(!pilot(code))return;
  const setting=['rq-metrics-get','rq-metrics-set'].includes(msg.type);
  let latch;
  if(setting||msg.type==='rq-metrics-view'){
    if(sender.url!==chrome.runtime.getURL('popup.html'))return;
    if(msg.type==='rq-metrics-set'&&typeof msg.enabled!=='boolean')return;
    if(msg.type==='rq-metrics-set'&&msg.enabled===false){
      blocked.add(company);
      generation.set(company,(generation.get(company)||0)+1);
      const guard=denyKey(company);
      latch=Promise.all([stopTag(company),session?.set({[guard]:true}).catch(()=>{}),
        store.set({[guard]:true}).catch(()=>{})]);
    }
  }else{
    if(msg.type!=='rq-metrics-hit'||!sender.tab||sender.frameId!==0)return;
    if(!msg.event||typeof msg.event!=='object'||Array.isArray(msg.event)||
       ['installation','pilot','version'].some(key=>Object.hasOwn(msg.event,key)))return;
    if(typeof sender.url!=='string'||!sender.url.startsWith('https://yandex.ru/courier/companies/'))return;
    if(sender.tab.url!==undefined&&(typeof sender.tab.url!=='string'||
       !sender.tab.url.startsWith('https://yandex.ru/courier/companies/')))return;
    // On pushState Chrome keeps the document's initial sender.url. The
    // browser-provided top-level tab URL tracks the current dashboard.
    if(new URL(sender.url).origin!=='https://yandex.ru')return;
    const url=new URL(sender.tab.url||sender.url),scope=scopeAt(url.pathname);
    if(url.origin!=='https://yandex.ru'||scope?.company!==company||!scope.dashboard)return;
  }
  const previous=queue.get(company),epoch=generation.get(company);
  if(!setting&&previous?.depth>=30)return;
  // Read company storage at admission. A slow earlier HTTP response must not
  // move this click to a different layout or promote a first unsaved click.
  const snapshot=setting?null:read(keyFor(company)).then(saved=>({saved}),()=>null);
  const job=(previous?.job||Promise.resolve()).then(()=>setting?
    configure(msg,company,code,epoch,latch):track(msg,company,code,epoch,snapshot))
    .catch(()=>setting?status(code,null,{error:msg.enabled===false?'revoke':'storage'}):null);
  const entry={job,depth:(previous?.depth||0)+1};
  queue.set(company,entry);
  job.then(result=>{
    if(queue.get(company)===entry)queue.delete(company);
    reply(result??null);
  });
  return true;
});
