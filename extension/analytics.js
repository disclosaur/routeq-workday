(()=>{
'use strict';
// This same allowlist is used in the extension and on the receiver.
const {all,actionIds}=globalThis.RQWorkday;
const workspace=['open','switch','native','edit','copy','import','reset','remove'];
const adjustments=['add','shortcut_add','hide','up','down','drag','resize'];
const uses=['interact','route_filter','route_table','expand','risk_open','summary_open','summary_refresh','route_day','route_courier',
  'route_add','route_remove','route_pick','point_pick','add_depot','only_depot','add_day','add_found',
  'card_open','gps_retry','gps_more',...actionIds.map(id=>'shortcut_'+id)];
const loads=['summary_loaded','day_loaded','courier_loaded','section_loaded'];
const errors=['access','format','limit','timeout','partial','unavailable'];
const record=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const exact=(x,fields)=>record(x)&&Object.keys(x).length===fields.length&&fields.every(k=>Object.hasOwn(x,k));
const number=(x,min,max)=>Number.isInteger(x)&&x>=min&&x<=max;
const pilot=x=>typeof x==='string'&&/^C[1-9][0-9]{0,19}$/.test(x);
const pseudo=x=>typeof x==='string'&&/^[1-9][0-9]{17}$/.test(x);
function layout(space){
  return space.order.filter(id=>space.visible.includes(id)).map(id=>[id,space.widths[id]||12,
    id==='routes'?space.height:space.tall.includes(id.slice(8))?1:0]);
}
function validLayout(rows){
  const seen=new Set();
  return Array.isArray(rows)&&number(rows.length,1,all.length)&&rows.every(row=>{
    if(!Array.isArray(row)||row.length!==3)return false;
    const [id,w,h]=row;
    if(!all.includes(id)||seen.has(id)||![4,6,8,12].includes(w))return false;
    seen.add(id);
    return id==='routes'?[340,460,640,840].includes(h):h===0||h===1&&id.startsWith('section-');
  });
}
function valid(e){
  const fields=['installation','pilot','version','action'];
  if(!record(e)||!pseudo(e.installation)||!pilot(e.pilot)||typeof e.version!=='string'||
    !/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(e.version))return false;
  const {action,block}=e;
  if((action==='route_filter'||action==='route_table')&&block!=='routes')return false;
  if(!workspace.includes(action)){
    if(!all.includes(block))return false;
    fields.push('block');
  }
  if(adjustments.includes(action)||workspace.includes(action)&&action!=='native'){
    if(!validLayout(e.layout))return false;
    fields.push('layout');
    const to=e.layout.findIndex(r=>r[0]===block)+1;
    if(block&&(action==='hide'?to!==0:to===0))return false;
    if(['up','down','drag','hide'].includes(action)){
      if(!number(e.from,1,e.layout.length+(action==='hide'?1:0))||e.from===to)return false;
      fields.push('from');
    }
  }else if(loads.includes(action)){
    if(!number(e.duration_ms,0,600000))return false;
    fields.push('duration_ms');
    if(Object.hasOwn(e,'error')){
      if(!errors.includes(e.error))return false;
      fields.push('error');
    }
  }else if(action==='seen'){
    if(!['pulse','risks'].includes(block))return false;
  }else if(uses.includes(action)){
    if(Object.hasOwn(e,'layout')){
      if(!validLayout(e.layout)||!e.layout.some(row=>row[0]===block))return false;
      fields.push('layout');
    }
  }else if(action!=='native')return false;
  return exact(e,fields);
}
globalThis.RQAnalytics={valid,layout,validLayout,pilot,pseudo,uses,loads,workspace,adjustments};
})();
