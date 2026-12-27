'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'..','extension',name),'utf8');

test('one switch changes the actual setting in one step and help is independent',async()=>{
  const html=read('popup.html');
  const metrics=html.match(/<section id="metrics"[^>]*>([\s\S]*?)<\/section>/)[1];
  assert.equal(metrics.match(/role="switch"/g)?.length,1);
  assert.deepEqual([...metrics.matchAll(/<button[^>]*id="([^"]+)"/g)].map(m=>m[1]),['metric-help','retry']);
  const node=()=>({dataset:{},addEventListener(){},setAttribute(){},replaceChildren(...v){this.children=v}});
  const elements=Object.fromEntries([...html.matchAll(/ id="([^"]+)"/g)].map(m=>[m[1],node()]));
  const document={getElementById:id=>elements[id],querySelector:node,createElement:node};
  const calls=[];
  let company='101',enabled=false;
  const chrome={storage:{local:{get:async()=>({})}},
    tabs:{query:async()=>[{id:1,url:'https://yandex.ru/courier/companies/'+company}]},
    runtime:{async sendMessage(m){
      calls.push([m.type,m.company,m.type==='rq-metrics-get'?m.opening:m.enabled]);
      if(m.type==='rq-metrics-set')enabled=m.enabled;
      return {enabled,supported:true,pilot:'C'+m.company};
    }}};
  const ctx=vm.createContext({chrome,document,URL,RQPilot:{endpoint:'tag:10001'}});
  for(const file of ['settings.js','popup.js'])vm.runInContext(read(file),ctx);
  const settle=()=>new Promise(resolve=>setImmediate(resolve));
  await settle();
  const {collect,policy,retry}=elements;
  assert.equal(collect.checked,false);
  assert.equal(collect.disabled,false);
  assert.equal(retry.hidden,true);
  elements['metric-help'].onclick();
  assert.equal(policy.hidden,false);
  elements['metric-help'].onclick();
  assert.equal(policy.hidden,true);
  assert.deepEqual(calls,[['rq-metrics-get','101',true]]);
  for(const value of [true,false]){
    collect.checked=value;
    await collect.onchange();
    assert.equal(enabled,value);
    assert.equal(collect.checked,value);
    assert.equal(retry.hidden,true);
  }
  assert.deepEqual(calls.slice(1),[['rq-metrics-set','101',true],['rq-metrics-set','101',false]]);
  company='202';
  await elements.native.children[0].onclick();
  await settle();
  assert.deepEqual(calls.at(-1),['rq-metrics-get','202',false]);
});
