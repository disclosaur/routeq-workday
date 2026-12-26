// Reads only the four named columns of a Metrika Logs API hits export.
// The selected date range comes from the export. No database or credentials needed.
'use strict';
const fs=require('node:fs');
require('../extension/settings.js');
require('../extension/analytics.js');
const {all,title}=globalThis.RQWorkday;
const {pilot,pseudo,uses,adjustments,workspace,loads,validLayout}=globalThis.RQAnalytics;
const historical=new Set([...all,'filters','starts']);
const currentId=id=>id==='filters'?'routes':id==='starts'?'pulse':id;
function parse(tsv,origin){
  const lines=tsv.trimEnd().split(/\r?\n/),header=lines.shift().replace(/^\uFEFF/,'').split('\t');
  const fields=['date','dateTime','clientID','URL'].map(k=>header.indexOf('ym:pv:'+k));
  if(fields.includes(-1))throw Error('Нужны date, dateTime, clientID и URL из выгрузки хитов');
  const rows=[];
  let legacy=0;
  if(origin!=='https://yandex.ru')throw Error('Проверьте домен выгрузки');
  for(const line of lines){
    const values=line.split('\t'),[day,at,clientID,url]=fields.map(i=>values[i]);
    if(!/^\d{4}-\d\d-\d\d$/.test(day)||!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(at)||!at.startsWith(day))continue;
    let u;try{u=new URL(url)}catch{continue}
    const [,root,code,rawAction,rawBlock,...rest]=u.pathname.split('/');
    const block=currentId(rawBlock);
    const action=rawAction==='interact'&&block==='routes'?
      (rawBlock==='filters'?'route_filter':'route_table'):rawAction;
    if(u.origin===origin&&root==='workday'&&['P00','P01'].includes(code)){legacy++;continue}
    const scoped=pilot(code);
    const company_id=scoped?code.slice(1):null;
    // The tag can assign a different clientID on each sandbox creation.
    // Use the installation string supplied by the opt-in worker for this pilot.
    const installation=u.searchParams.get('installation');
    if(!pseudo(installation)||u.hash||u.searchParams.getAll('layout').length>1||
       u.searchParams.getAll('installation').length!==1||
       u.searchParams.getAll('sizes').length>1||
       [...u.searchParams.keys()].some(k=>k!=='installation'&&k!=='layout'&&!(scoped&&k==='sizes')))continue;
    if(u.origin!==origin||u.username||u.password||root!=='workday'||rest.length||!scoped||
       !['seen',...uses,...adjustments,...workspace,...loads].includes(action))continue;
    if(workspace.includes(action)?block!=='_':!all.includes(block))continue;
    if(['route_filter','route_table'].includes(action)&&block!=='routes')continue;
    const ids=u.searchParams.get('layout')?.split('.')||null;
    if(action==='seen'&&!['pulse','risks'].includes(rawBlock))continue;
    if(ids&&(action==='native'||action==='seen'||loads.includes(action)))continue;
    if(ids&&(ids.some(id=>!historical.has(id))||new Set(ids).size!==ids.length))continue;
    const keep=id=>id===currentId(id)||!ids.includes(currentId(id));
    const visible=ids?.filter(keep).map(currentId)||null;
    let layout=null;
    if(u.searchParams.has('sizes')){
      const sizes=u.searchParams.get('sizes').split('.');
      if(sizes.length!==ids?.length||sizes.some(s=>!/^(4|6|8|12)_(0|1|340|460|640|840)$/.test(s)))continue;
      const source=ids.map((id,i)=>[id,...sizes[i].split('_').map(Number)]);
      if(source.some(row=>row[0]==='filters'||row[0]==='starts'?row[2]!==0:!validLayout([row])))continue;
      // Old filter-only snapshots have no recorded table height.
      layout=source.filter(([id])=>keep(id)).map(([id,w,h])=>[currentId(id),w,id==='filters'?null:h]);
    }
    rows.push({day,at,installation,code,company_id,action,block,visible,layout});
  }
  if(lines.length!==rows.length+legacy)throw Error('Выгрузка содержит посторонние или некорректные хиты. Проверьте счётчик, домен и формат.');
  return rows.sort((a,b)=>a.at.localeCompare(b.at));
}
function aggregate(rows){
  const companies=new Map();
  for(const e of rows){
    const key=e.company_id?'C'+e.company_id:e.code;
    if(!companies.has(key))companies.set(key,{code:e.code,company_id:e.company_id,installs:new Map()});
    const group=companies.get(key),installs=group.installs;
    if(e.code===key)group.code=key;
    if(!installs.has(e.installation))installs.set(e.installation,{active:false,days:new Map(),seen:new Map(),last:new Set(),counts:new Map()});
    const user=installs.get(e.installation);
    const used=uses.includes(e.action);
    if(used||adjustments.includes(e.action)||['edit','copy','import','switch','reset','remove'].includes(e.action))user.active=true;
    if(used||adjustments.includes(e.action)){
      const count=user.counts.get(e.block)||{uses:0,moves:0,resizes:0,filterClicks:0,tableClicks:0};
      if(used)count.uses++;
      if(e.action==='route_filter')count.filterClicks++;
      if(e.action==='route_table')count.tableClicks++;
      if(['up','down','drag'].includes(e.action))count.moves++;
      if(e.action==='resize')count.resizes++;
      user.counts.set(e.block,count);
    }
    if(e.visible||e.action==='native'){
      const visible=e.visible||[];
      // Logs give second precision. Resolve different snapshots in the same
      // second conservatively, independent of the order of the export rows.
      user.last=user.at===e.at?new Set(visible.filter(id=>user.last.has(id))):new Set(visible);
      const snapshot=JSON.stringify(e.layout||visible.map(id=>[id,null,null]));
      user.snapshot=user.at===e.at&&user.snapshot!==snapshot?null:snapshot;
      user.at=e.at;
    }
    if(e.action==='seen'){
      if(!user.seen.has(e.block))user.seen.set(e.block,new Set());
      user.seen.get(e.block).add(e.day);
    }
    if(!used||!e.visible?.includes(e.block))continue;
    if(!user.days.has(e.block))user.days.set(e.block,new Set());
    user.days.get(e.block).add(e.day);
  }
  return companies;
}
function report(rows){
  const output=[];
  for(const {code,company_id,installs} of aggregate(rows).values()){
    const active=[...installs.values()].filter(u=>u.active);
    for(const id of all){
      const repeat=active.filter(u=>u.last.has(id)&&u.days.get(id)?.size>=2).length;
      const counts=active.map(u=>u.counts.get(id)).filter(Boolean);
      const sum=field=>counts.reduce((n,c)=>n+c[field],0);
      const item={pilot:code,company_id,block:id,name:title(id),active:active.length,
        present:active.filter(u=>u.last.has(id)).length,used:counts.filter(c=>c.uses>0).length,
        uses:sum('uses'),moves:sum('moves'),resizes:sum('resizes'),
        repeat:id==='pulse'?null:repeat,percent:active.length&&id!=='pulse'?+(100*repeat/active.length).toFixed(2):null};
      if(id==='routes'){item.filterClicks=sum('filterClicks');item.tableClicks=sum('tableClicks')}
      if(['pulse','risks'].includes(id))item.seenTwice=active.filter(u=>u.seen.get(id)?.size>=2).length;
      output.push(item);
    }
  }
  return output;
}
// Each company gets a single vote per widget regardless of its installation count.
function compare(rows){
  const companies=[],blocks=all.map(id=>({block:id,name:title(id),present:0,used:0,repeat:id==='pulse'?null:0}));
  let activePairs=0;
  for(const {company_id,installs} of aggregate(rows).values()){
    const active=[...installs.values()].filter(u=>u.active);
    if(!company_id||!active.length)continue;
    activePairs+=active.length;
    const layouts=new Map();
    let unknown=0,native=0;
    for(const user of active){
      if(!user.snapshot){unknown++;continue}
      if(user.snapshot==='[]'){native++;continue}
      layouts.set(user.snapshot,(layouts.get(user.snapshot)||0)+1);
    }
    companies.push({company_id,active:active.length,native,unknown,
      layouts:[...layouts].map(([key,count])=>({count,blocks:JSON.parse(key)}))});
    for(const b of blocks){
      if(active.some(u=>u.last.has(b.block)))b.present++;
      if(active.some(u=>u.counts.get(b.block)?.uses))b.used++;
      if(b.repeat!==null&&active.some(u=>u.last.has(b.block)&&u.days.get(b.block)?.size>=2))b.repeat++;
    }
  }
  return {activeCompanies:companies.length,activePairs,blocks,companies};
}
// Count virtual hits separately from user activity. No installation IDs in output.
function actions(rows){
  const groups=new Map();
  for(const {day,company_id,block,action,installation} of rows){
    const key=[day,company_id,block,action].join('/');
    if(!groups.has(key))groups.set(key,{day,company_id,block,action,hits:0,installs:new Set()});
    const group=groups.get(key);
    group.hits++;
    group.installs.add(installation);
  }
  return [...groups.values()].map(({installs,...item})=>({...item,installations:installs.size}));
}
module.exports={report,parse,compare,actions};
if(require.main===module){
  const [file,origin,mode]=process.argv.slice(2);
  if(!file||!origin)throw Error('Передайте путь к TSV и HTTPS-домен счётчика');
  if(mode&&!['--companies','--actions'].includes(mode))throw Error('Укажите --companies, --actions или опустите ключ');
  const output=mode==='--actions'?actions:mode==='--companies'?compare:report;
  const result=output(parse(fs.readFileSync(file,'utf8'),origin));
  console.log(JSON.stringify(result,null,2));
}
