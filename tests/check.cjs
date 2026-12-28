'use strict';
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const test = require('node:test');
const {createHash,createPublicKey} = require('node:crypto');
const {parse,report,compare,actions} = require('../metrika/report.cjs');
const {init,checked,all,scopeAt} = globalThis.RQWorkday;
const {valid} = globalThis.RQAnalytics;
const root = path.join(__dirname,'..','extension');
const read = f => fs.readFileSync(path.join(root,f),'utf8');

test('The source template needs packaging and has no external connections',()=>{
  const m=JSON.parse(read('manifest.template.json'));
  assert.equal(m.manifest_version,3);
  assert.deepEqual(m.permissions,['storage']);
  for(const name of ['optional_permissions','host_permissions','optional_host_permissions',
    'web_accessible_resources','externally_connectable','update_url'])assert(!Object.hasOwn(m,name));
  const prefix='https://yandex.ru/courier/companies/*';
  for(const s of m.content_scripts){
    assert.deepEqual(s.matches,[s.world==='MAIN'?prefix+'/depots/*/couriers/*/routes/*':prefix]);
    if(s.world==='MAIN')assert.deepEqual(s.js,['trips-map.js']);
  }
  assert.deepEqual(m.sandbox.pages,['frame.html']);
  for(const v of Object.values(m.content_security_policy)){
    assert(v.includes("connect-src 'none'")&&v.includes("script-src 'self'"));
    assert(!v.includes('unsafe-'));
  }
  assert(!fs.existsSync(path.join(root,'manifest.json')));
  assert(!fs.existsSync(path.join(root,'pilot.js')));
  assert(!fs.existsSync(path.join(root,'tag.js')));
  assert.match(read('frame.js'),/const id=0;/);
  assert.match(read('worker.js'),/if\(!endpoint\)return/);
  assert.match(read('frame.js'),/credentials:'omit'/);
  assert.match(read('frame.js'),/webvisor:false/);
  assert.match(read('offscreen.js'),/channel\.postMessage/);
  assert(!read('offscreen.js').includes('frame.contentWindow.postMessage'));
  assert(!/\bchrome\.|\bfetch\(|\blocalStorage/.test(read('trips-map.js')));
  for(const name of fs.readdirSync(root).filter(n=>n.endsWith('.js'))){
    assert(!/\beval\(|\.innerHTML\s*=|document\.write\(|new Function\(/.test(read(name)),name);
  }
});
test('Unpacked extension keeps the same Chromium ID across releases',()=>{
  const der=Buffer.from(JSON.parse(read('manifest.template.json')).key,'base64');
  const format={type:'spki',format:'der'};
  const key=createPublicKey({...format,key:der});
  assert.equal(key.asymmetricKeyType,'rsa');
  assert.deepEqual(key.export(format),der);
  const id=createHash('sha256').update(der).digest('hex').slice(0,32)
    .replace(/[0-9a-f]/g,n=>String.fromCharCode(97+parseInt(n,16)));
  assert.equal(id,'oinedkgdfbddhldjioknhdmfadebmdai');
});
test('Scope, saved layout, strict import and migration to 17 blocks',()=>{
  assert.equal(scopeAt('/courier/companies/12345').company,'12345');
  assert.equal(scopeAt('/courier/companies/12345x'),null);
  const c=init();
  assert.equal(all.length,17);
  assert.equal(c.spaces.length,4);
  assert.equal(c.version,6);
  assert.deepEqual(checked(c),c);
  const legacy=structuredClone(c);
  legacy.version=5;
  for(const s of legacy.spaces){s.order.unshift('starts');s.widths.starts=4}
  legacy.spaces[0].visible=['starts'];
  legacy.spaces[1].visible=['starts','pulse','fast'];
  legacy.spaces[2].visible=['fast'];
  const [a,b,d]=checked(legacy).spaces;
  assert.deepEqual(a.visible,['pulse']);
  assert.equal(a.order[0],'pulse');assert.equal(a.widths.pulse,4);
  assert.deepEqual(b.visible,['pulse','fast']);
  assert.deepEqual(d.visible,['fast']);
  assert.throws(()=>checked({...legacy,version:6}));
  c.spaces[0].actions.push('other');assert.throws(()=>checked(c));
});
const id='123456789012345678',base='https://yandex.ru';
const header=['date','dateTime','clientID','URL'].map(k=>'ym:pv:'+k).join('\t');
const make=(day,code='C12345',action='shortcut_trips/fast',extra='&layout=fast.routes&sizes=6_0.12_460',installation=id)=>{
  const d='2026-01-0'+day;
  return [d,d+' 10:00:00','0',base+'/workday/'+code+'/'+action+'?installation='+installation+extra].join('\t');
};
const rows=(...entries)=>parse([header,...entries].join('\n'),base);
test('One active pair per company, repeat on distinct days, no test traffic',()=>{
  const data=rows(make(1),make(1),make(2),make(2,'C67890'),make(1,'P00'),make(1,'P01'));
  assert.equal(data.length,4);
  const stats=report(data).filter(x=>x.block==='fast');
  assert.deepEqual(stats.map(x=>[x.active,x.uses,x.repeat,x.percent]),[[1,3,1,100],[1,1,0,0]]);
  assert.equal(compare(data).activePairs,2);
  assert.equal(compare(data).blocks.find(x=>x.block==='fast').repeat,1);
  assert.equal(actions(data)[0].hits,2);assert.equal(actions(data)[0].installations,1);
  assert(!JSON.stringify(actions(data)).includes(id));
  const off=rows(make(1),make(2),make(3,'C12345','native/_',''));
  assert.equal(report(off).find(x=>x.block==='fast').repeat,0);
  const old=rows(make(1,'C12345','interact/starts','&layout=starts.pulse&sizes=4_0.6_0'));
  assert.deepEqual(old[0].layout,[['pulse',6,0]]);
  assert.equal(report(old).find(x=>x.block==='pulse').seenTwice,0);
});
test('Only declared fields and valid snapshots are accepted',()=>{
  const hit={action:'route_table',block:'routes',installation:id,pilot:'C12345',version:'0.10.2'};
  assert(valid(hit));
  for(const field of ['title','search','coordinates','url','order','route_id','freeText']){
    assert(!valid({...hit,[field]:'synthetic'}));
  }
  assert(!valid({...hit,block:'fast'}));
  for(const action of ['native/_','seen/pulse','seen/fast','section_loaded/fast']){
    assert.throws(()=>rows(make(1,'C12345',action)));
  }
  assert.throws(()=>rows(make(1,'C12345','seen/fast','')));
  assert.throws(()=>rows(make(1)+'&extra=1'));
});
