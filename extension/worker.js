'use strict';
importScripts('settings.js','analytics.js','pilot.js','transport.js');
const {scopeAt,keyFor,checked,init}=RQWorkday;
const {valid,layout,pilot,pseudo,uses}=RQAnalytics;
const {endpoint}=RQPilot;
const store=chrome.storage.local;
const queue=new Map(),pending=new Map(),generation=new Map();
const version=chrome.runtime.getManifest().version;
const preview=!endpoint;
const codeFor=id=>'C'+id;
const stateKey=company=>'rq.metrics.'+company;
const read=async key=>(await store.get(key))[key];
const enabled=(state,code)=>!!state&&state.pilot===code&&state.endpoint===endpoint&&pseudo(state.installation);
function installation(){
  const data=crypto.getRandomValues(new Uint32Array(2));
  return String(100000000000000000n+((BigInt(data[0])<<32n)|BigInt(data[1]))%900000000000000000n);
}
async function configure(msg,company,code){
  const key=stateKey(company);
  let state=await read(key);
  if(msg.type==='rq-metrics-set'){
    if(msg.enabled===false){
      pending.get(company)?.abort();
      await stopTag(company);await store.remove(key);state=null;
    }else if(msg.enabled===true&&!enabled(state,code)){
      state={pilot:code,endpoint,installation:installation(),recent:[]};
      await store.set({[key]:state});
    }
  }
  const on=enabled(state,code);
  return {enabled:on,preview,pilot:code,supported:!!chrome.offscreen?.createDocument,delivery:on?state.delivery:null,recent:on&&preview?state.recent.filter(valid):[]};
}
async function track(msg,company,code,epoch,snapshot){
  if(epoch!==generation.get(company))return;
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
  if(setting||msg.type==='rq-metrics-view'){
    if(sender.url!==chrome.runtime.getURL('popup.html'))return;
    if(msg.type==='rq-metrics-set'&&typeof msg.enabled!=='boolean')return;
    if(msg.type==='rq-metrics-set'&&msg.enabled===false){
      void stopTag(company);generation.set(company,(generation.get(company)||0)+1);
      pending.get(company)?.abort();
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
  const job=(previous?.job||Promise.resolve()).then(()=>setting?configure(msg,company,code):track(msg,company,code,epoch,snapshot)).catch(()=>null);
  const entry={job,depth:(previous?.depth||0)+1};
  queue.set(company,entry);
  job.then(result=>{
    if(queue.get(company)===entry)queue.delete(company);
    reply(result??null);
  });
  return true;
});
