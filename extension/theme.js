(()=>{
'use strict';
// An installation-wide preference, independent of company layouts and analytics.
// Run before the app paints. Only a verified parent can activate the frame styles.
if(window!==window.top||globalThis.RQTheme)return;
const demo=document.documentElement?.hasAttribute('data-rq-fixture')&&location.hostname!=='yandex.ru';
const popup=location.protocol==='chrome-extension:';
const scope=path=>/^\/courier\/companies\/([0-9]+)(?:\/|$)/.exec(path)?.[1];
const company=scope(location.pathname);
if(!popup&&!demo&&!(location.origin==='https://yandex.ru'&&company))return;
const key='rq.theme.v1',store=globalThis.chrome?.storage;
const system=window.matchMedia?.('(prefers-color-scheme: dark)');
const names={system:'Как в системе',light:'Светлая',dark:'Тёмная'};
const normalize=v=>typeof v==='string'&&Object.hasOwn(names,v)?v:'system';
let mode='system',active=demo||popup,epoch=0,workspaceOwnsScope=false,known=false;
const resolved=()=>mode==='system'?(system?.matches?'dark':'light'):mode;
// DataLens owns the report document. Only change its explicit embed theme,
// never decode/rewrite filter values, the fragment, or other frame URLs.
const dashboards=new WeakMap(), originals=new WeakMap();
const reportSelector='.analytics-reports-dash__dash iframe[src]';
function reports(doc,enabled){
  const watching=dashboards.get(doc);
  const allowed=enabled&&!popup&&!demo&&/\/reports\/analytics(?:\/|$)/.test(doc.location.pathname);
  if(!allowed&&!watching)return;
  function update(frame,restore){
    const raw=frame.getAttribute('src');
    let url;
    try{url=new URL(raw)}catch{return}
    if(!['https://datalens.yandex.ru','https://datalens.yandex.cloud','https://datalens.ru'].includes(url.origin)||
      url.username||url.password||url.searchParams.getAll('_theme').length!==1)return;
    const value=url.searchParams.get('_theme');
    if(!['light','dark'].includes(value))return;
    const prev=originals.get(frame);
    if(restore&&(!prev||prev.applied!==raw))return;
    const base=prev?.applied===raw?prev.base:raw;
    const next=restore?base:raw.replace(/^([^?#]*\?(?:[^#]*?&)?_theme=)(light|dark)(?=&|#|$)/,(_,prefix)=>prefix+resolved());
    if(restore)originals.delete(frame);
    else originals.set(frame,{base,applied:next});
    if(next!==raw)frame.setAttribute('src',next);
  }
  if(!allowed){watching.disconnect();dashboards.delete(doc)}
  for(const frame of doc.querySelectorAll(reportSelector))update(frame,!allowed);
  if(allowed&&!watching){
    const observer=new MutationObserver(records=>{
      if(!doc.documentElement?.hasAttribute('data-rq-cabinet')||!doc.defaultView||
        !/\/reports\/analytics(?:\/|$)/.test(doc.location.pathname))return;
      for(const record of records){
        if(record.type==='attributes'&&record.target.matches(reportSelector))update(record.target,false);
        for(const node of record.addedNodes){
          if(node.nodeType!==1)continue;
          if(node.matches(reportSelector))update(node,false);
          for(const frame of node.querySelectorAll('iframe[src]'))if(frame.matches(reportSelector))update(frame,false);
        }
      }
    });
    observer.observe(doc.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['src']});
    dashboards.set(doc,observer);
  }
}
function mark(doc,enabled){
  const root=doc.documentElement;
  if(!root)return;
  if(root.dataset.rqTheme!==resolved())root.dataset.rqTheme=resolved();
  root.toggleAttribute('data-rq-cabinet',enabled&&!popup);
  reports(doc,enabled);
}
function applyFrame(doc){
  try{
    if(!doc?.documentElement||doc===document||doc.defaultView?.parent!==window)return;
    const url=new URL(doc.URL);
    if(url.origin!==location.origin||!scope(url.pathname)||scope(url.pathname)!==scope(location.pathname))return;
    if(!doc.defaultView.frameElement?.matches('iframe.rq-section-frame,iframe.rq-trip-frame'))return;
    if(active)mark(doc,true);
    else if(doc.documentElement.hasAttribute('data-rq-cabinet'))mark(doc,false);
  }catch{} // Navigation may revoke access before load completes.
}
function controls(){
  for(const picker of document.querySelectorAll('select[data-rq-theme-picker]')){
    picker.value=mode;
    picker.title='Оформление · '+names[mode];
  }
  if(popup)for(const radio of document.querySelectorAll('input[name="rq-theme"]'))radio.checked=mode===radio.value;
}
function render(){
  const root=document.documentElement;
  if(!root)return;
  const before=root.dataset.rqTheme;
  mark(document,active);
  controls();
  root.removeAttribute('data-rq-theme-wait');
  for(const frame of document.querySelectorAll('iframe.rq-section-frame,iframe.rq-trip-frame')){
    try{applyFrame(frame.contentDocument)}catch{}
  }
  if(before!==resolved())document.dispatchEvent(new CustomEvent('rq-theme-change'));
}
function accept(value){
  mode=normalize(value);known=true;render();
}
let lastPath=location.pathname;
function setActive(enabled){
  workspaceOwnsScope=true;
  if(active===enabled&&lastPath===location.pathname)return;
  lastPath=location.pathname;
  active=enabled;render();
}
async function set(value){
  const seq=++epoch;
  const status=document.querySelector(popup?'#feedback':'.rq-theme-status');
  const message='Тема применена только здесь. Сохранить выбор не удалось.';
  if(status?.textContent===message)status.textContent='';
  accept(value);
  try{
    if(demo)localStorage.setItem(key,mode);
    else await store.local.set({[key]:mode});
  }catch{
    if(epoch!==seq)return;
    if(status)status.textContent=message;
  }
}
function picker(){
  const field=document.createElement('label');
  field.className='rq-theme-wrap';
  const select=document.createElement('select');
  select.className='rq-select';select.dataset.rqThemePicker='';
  select.setAttribute('aria-label','Тема оформления');
  for(const [id,name] of Object.entries(names))select.append(new Option(name,id));
  select.value=mode;select.title='Оформление · '+names[mode];
  select.addEventListener('change',()=>set(select.value));
  const status=document.createElement('span');status.className='rq-theme-status';
  status.setAttribute('role','status');
  field.append(select,status);return field;
}
globalThis.RQTheme=Object.freeze({setActive,applyFrame,picker});
const ready=()=>{
  if(known)render();
  if(popup){
    for(const input of document.querySelectorAll('input[name="rq-theme"]'))
      input.addEventListener('change',()=>{if(input.checked)set(input.value)});
  }
};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',ready,{once:true});else ready();
system?.addEventListener?.('change',()=>{if(mode==='system')render()});
if(demo){
  addEventListener('storage',e=>{if(e.key===key||e.key===null)accept(e.newValue)});
  try{accept(localStorage.getItem(key))}catch{accept('system')}
  return;
}
if(!store?.local){accept('system');return}
try{store.onChanged?.addListener((changes,area)=>{
  if(area==='local'&&Object.hasOwn(changes,key)){
    ++epoch;accept(changes[key].newValue);
  }
})}catch{} // An updated extension may have invalidated this page's listener.
// Fail open even if the storage extension context is interrupted on update.
document.documentElement?.setAttribute('data-rq-theme-wait','');
const timeout=setTimeout(()=>{if(!known)accept('system')},160);
const layoutKey='rq.workday.'+company+'.v1',stamp=epoch;
Promise.resolve().then(()=>store.local.get(popup?key:[key,layoutKey])).then(data=>{
  if(!workspaceOwnsScope&&!popup)active=data[layoutKey]?.enabled!==false&&scope(location.pathname)===company;
  if(stamp===epoch)accept(data[key]);else render();
}).catch(()=>{if(!known)accept('system')}).finally(()=>clearTimeout(timeout));
})();
