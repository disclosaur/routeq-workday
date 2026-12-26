(()=>{
'use strict';
// Company IDs stay strings. The storage format keeps existing per-company layouts.
const companyAt=path=>/^\/courier\/companies\/([0-9]+)(?:\/|$)/.exec(path)?.[1]||'';
function keyFor(id){
  if(typeof id!=='string'||!/^[0-9]+$/.test(id))throw Error('Missing company');
  return 'rq.workday.'+id+'.v1';
}
function scopeAt(path){
  const company=companyAt(path);
  if(!company)return null;
  const root='/courier/companies/'+company;
  const rest=path.slice(root.length).replace(/\/$/,'');
  const depot=/^\/depots\/(all|[0-9]+)(?:\/|$)/.exec(rest)?.[1]||'all';
  const base=root+'/depots/'+depot+'/';
  return {company,base,dashboard:!rest||rest==='/dashboard'||root+rest===base+'dashboard',entry:!rest||root+rest===base+'mvrp/import'};
}
const native={
  title:['Дата и операции','title'], status:['Статусы заказов','orders'],
  routes:['Маршруты и фильтры','couriers']
};
const extra={pulse:'Итоги смены', risks:'Требуют внимания',fast:'Быстрые действия',reports:'Отчёты'};
const baseIds=[...Object.keys(native),...Object.keys(extra)];
const v1Ids=[...baseIds,'starts','filters','history'];
const actions={
  orders:['Заказы','orders'],map:['Карта','map-v2'],create:['Новое планирование','mvrp/import'],
  history:['История','mvrp/task-history'],couriers:['Курьеры','couriers'],plan:['План / Факт','reports/plan-fact'],
  charts:['Графики','reports/plan-fact/charts'],quality:['Качество работы курьера','reports/courier-quality-report'],
  analytics:['Аналитика','reports/analytics'],trips:['Маршруты на карте',null]
};
const actionIds=Object.keys(actions);
const sectionId=k=>'section-'+k;
for(const k of actionIds)extra[sectionId(k)]=actions[k][0];
const all=[...baseIds,...actionIds.map(sectionId)];
const v5Ids=[...all,'starts'];
const v4Ids=[...v5Ids,'filters'];
const v3Ids=v4Ids.filter(k=>k!=='section-trips');
const versions={1:v1Ids,2:[...v3Ids,'history'],3:v3Ids,4:v4Ids,5:v5Ids,6:all};
const title=id=>native[id]?.[0]||extra[id];
const defaults=[
  ['Выпуск и контроль','pulse risks fast routes'],
  ['Диспетчерская','pulse risks fast routes status'],
  ['Быстрый старт','title fast status routes'],
  ['Руководитель','pulse risks reports status fast']
];
function preset(i){
  const [name,list]=defaults[i];
  const visible=list.split(' ');
  return {name,order:[...visible,...all.filter(k=>!visible.includes(k))],visible,
    widths:{pulse:i===3?4:6,risks:i===3?4:6,reports:4,fast:12},
    actions:['orders','map','trips','create','history','plan'],height:460,compact:false,tall:[]};
}
const init=()=>({version:6,active:0,enabled:true,spaces:defaults.map((_,i)=>preset(i))});
function checked(input){
  if(!input||!Number.isInteger(input.version)||!Object.hasOwn(versions,input.version)||!Array.isArray(input.spaces)||input.spaces.length<1||input.spaces.length>12||!Number.isInteger(input.active)||!input.spaces[input.active])throw Error();
  const result={version:6,active:input.active,enabled:input.enabled===true,spaces:[]};
  const ids=(arr,allowed)=>Array.isArray(arr)&&arr.length<=allowed.length&&new Set(arr).size===arr.length&&arr.every(x=>typeof x==='string'&&allowed.includes(x));
  for (const s of input.spaces){
    const known=versions[input.version];
    if(typeof s.name!=='string'||!s.name.trim()||s.name.length>42||!ids(s.order,known)||s.order.length!==known.length||!ids(s.visible,known)||!s.visible.length||!ids(s.actions,actionIds)||!s.actions.length)throw Error();
    const widths={};
    for(const id of all)if([4,6,8,12].includes(s.widths?.[id]))widths[id]=s.widths[id];
    // Keep the table's slot, except where only the filter strip was visible.
    const filterOnly=s.visible.includes('filters')&&!s.visible.includes('routes');
    // If only the counter was shown, the summary inherits its place and width.
    const startsOnly=s.visible.includes('starts')&&!s.visible.includes('pulse');
    const merge=ids=>ids.filter(k=>k!=='history'&&k!==(filterOnly?'routes':'filters')&&k!==(startsOnly?'pulse':'starts'))
      .map(k=>k==='filters'?'routes':k==='starts'?'pulse':k);
    const order=[...merge(s.order),...all.filter(k=>!s.order.includes(k))];
    const visible=merge(s.visible),actions=[...s.actions];
    if(input.version<4&&actions.join(',')==='orders,map,create,history,plan')actions.splice(2,0,'trips');
    if(startsOnly)widths.pulse=[4,6,8,12].includes(s.widths?.starts)?s.widths.starts:12;
    if(filterOnly)widths.routes=[4,6,8,12].includes(s.widths?.filters)?s.widths.filters:12;
    if(s.visible.includes('history')||s.visible.includes('starts')&&!startsOnly){
      // Reclaim only a row that actually lost a card. Respect the user's
      // custom widths in unrelated rows and avoid bringing hidden cards back.
      const rows=[];
      let used=12;
      for(const id of s.order.filter(k=>s.visible.includes(k))){
        const span=[4,6,8,12].includes(s.widths?.[id])?s.widths[id]:12;
        if(used+span>12){rows.push([]);used=0}
        rows[rows.length-1].push(id);used+=span;
      }
      for(const row of rows){
        if(!row.includes('history')&&(!row.includes('starts')||startsOnly))continue;
        const peers=merge(row);
        if(peers.length===1)widths[peers[0]]=12;
        if(peers.length===2)for(const id of peers)widths[id]=6;
      }
      if(!visible.length){
        visible.push('fast');widths.fast=12;
        if(!actions.includes('history'))actions.push('history');
      }
    }
    result.spaces.push({name:s.name.trim(),order,visible,widths,compact:!!s.compact,actions,tall:ids(s.tall,actionIds)?[...s.tall]:[],height:[340,460,640,840].includes(s.height)?s.height:460});
  }
  return result;
}
globalThis.RQWorkday={companyAt,keyFor,scopeAt,native,extra,all,actions,actionIds,sectionId,title,preset,init,checked};
})();
