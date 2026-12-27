(()=>{
'use strict';
const {companyAt,keyFor,checked,init}=globalThis.RQWorkday;
const feedback=document.getElementById('feedback'),choose=document.getElementById('choose'),main=document.querySelector('main');
let key='',saving=false,manual=false;
const read=async k=>{
  const stored=(await chrome.storage.local.get(k))[k];
  return stored?checked(stored):init();
};
async function currentKey(){
  const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
  if(!Number.isInteger(tab?.id))throw Error();
  if(tab.url){
    const u=new URL(tab.url);
    if(u.origin!=='https://yandex.ru')throw Error();
    return keyFor(companyAt(u.pathname));
  }
  const reply=await chrome.tabs.sendMessage(tab.id,{type:'rq-workday-scope'},{frameId:0});
  return keyFor(reply?.company);
}
const byId=id=>document.getElementById(id);
const metrics=byId('metrics'),collect=byId('collect'),help=byId('metric-help'),policy=byId('policy');
const status=byId('metric-status'),retry=byId('retry'),delivery=byId('delivery');
let telemetrySeq=0,changing=false,refresh=false;
byId('counter').textContent='Яндекс Метрика · счётчик отключён';
function explain(open){
  help.setAttribute('aria-expanded',String(open));
  policy.hidden=!open;
}
help.onclick=()=>explain(policy.hidden);
metrics.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!policy.hidden){e.preventDefault();explain(false);help.focus()}
});
function showFailure(revoking){
  metrics.hidden=false;retry.hidden=false;delivery.hidden=true;
  collect.checked=false;collect.disabled=true;
  status.className='metric-error';
  status.textContent=revoking?
    'Отключение не подтверждено. Повторите попытку. Если ошибка останется, отключите расширение в браузере.':
    'Не удалось проверить настройку. Для остановки отправки нажмите «Отключить статистику».';
  retry.textContent=revoking?'Повторить отключение':'Отключить статистику';
}
async function telemetry(target,enabled,opening=false){
  const company=/^rq\.workday\.(\d+)\.v1$/.exec(target)?.[1];
  if(!company||!globalThis.RQPilot?.endpoint)return;
  const seq=++telemetrySeq;
  changing=true;refresh=false;
  const current=()=>seq===telemetrySeq&&key===target;
  byId('metric-company').textContent='Компания '+company+' · для всего профиля браузера';
  collect.disabled=true;retry.disabled=true;
  try{
    // Revocation targets the displayed company even if the active tab changed.
    if((enabled===true||opening)&&!manual&&await currentKey()!==target){
      if(current())unavailable();
      return;
    }
    if(!current())return;
    // Chromium can keep the previous worker alive during an unpacked update.
    // Older workers understand a plain get and ignore the optional opening flag.
    const msg=enabled===undefined?{type:'rq-metrics-get',company,opening:opening&&!manual}:
      {type:'rq-metrics-set',company,enabled};
    const state=await chrome.runtime.sendMessage(msg);
    if(!current())return;
    if(!state||state.error||state.pilot!=='C'+company||typeof state.enabled!=='boolean'||
        enabled!==undefined&&state.enabled!==enabled){
      showFailure(enabled===false||state?.error==='revoke');return;
    }
    metrics.hidden=false;retry.hidden=true;status.className='';
    collect.checked=state.enabled;
    collect.disabled=!state.supported&&!state.enabled;
    status.textContent=!state.supported?'Отправка недоступна в этом браузере.':
      state.enabled?'Передаём в Метрику ID компании и действия с блоками, чтобы улучшать интерфейс.':
      'Статистика выключена.';
    delivery.hidden=!state.enabled;
    delivery.textContent=!state.delivery?'Ожидаем первое действие.':(
      state.delivery.ok?'Метрика ответила на запрос «'+state.delivery.action+'». Появление в отчёте проверьте отдельно.':
      'Ответ Метрики на «'+state.delivery.action+'» не подтверждён. Рабочий день продолжает работать.');
  }catch{if(current())showFailure(enabled===false)}
  finally{
    if(current()){
      changing=false;retry.disabled=false;
      if(refresh&&retry.hidden)telemetry(target);
    }
  }
}
retry.onclick=()=>telemetry(key,false);
collect.onchange=()=>telemetry(key,collect.checked);
function unavailable(){
  key='';main.hidden=true;choose.hidden=false;
  feedback.textContent='Не удалось определить компанию. Откройте кабинет или укажите его ссылку выше.';
}
function option(label,idx,selected){
  const btn=document.createElement('button');
  btn.type='button';btn.textContent=label;btn.dataset.choice=idx;
  btn.setAttribute('aria-pressed',String(selected));
  btn.onclick=async()=>{
    if(saving||!key)return;
    saving=true;
    const target=key;
    try{
      const latest=await read(target);
      if(!manual){
        let now;
        try{now=await currentKey()}catch{return unavailable()}
        if(now!==target){
          await show(now);feedback.textContent='Компания изменилась. Выберите раскладку ещё раз.';return;
        }
      }
      if(idx>=0&&latest.spaces[idx]?.name!==label){
        render(latest);feedback.textContent='Список изменился. Выберите раскладку ещё раз.';return;
      }
      const changed=latest.enabled!==(idx>=0)||idx>=0&&latest.active!==idx;
      latest.enabled=idx>=0;
      if(latest.enabled)latest.active=idx;
      await chrome.storage.local.set({[target]:latest});
      const saved=await read(target);
      if(target!==key)return;
      render(saved);
      if(saved.enabled!==latest.enabled||saved.active!==latest.active)throw Error();
      if(changed&&chrome.runtime?.sendMessage){
        const company=target.split('.')[2];
        chrome.runtime.sendMessage({type:'rq-metrics-view',company}).catch(()=>{});
      }
      feedback.textContent='Вид сохранён для этой компании.';
      document.querySelector('[aria-pressed=true]')?.focus();
    }catch{feedback.textContent='Не удалось сохранить выбор. Проверьте доступ к хранилищу расширения.'}
    finally{saving=false}
  };
  return btn;
}
function render(c){
  document.getElementById('native').replaceChildren(option('Штатный вид',-1,!c.enabled));
  document.getElementById('layouts').replaceChildren(...c.spaces.map((s,i)=>option(s.name,i,c.enabled&&i===c.active)));
  feedback.textContent='Раскладка сохраняется для этой компании.';
}
async function show(target,opening=false){
  key=target;choose.hidden=true;main.hidden=true;metrics.hidden=true;
  explain(false);
  let data;
  try{data=await read(target)}catch{}
  if(key!==target)return;
  main.hidden=false;
  if(data)render(data);
  else{
    byId('native').replaceChildren();byId('layouts').replaceChildren();
    feedback.textContent='Не удалось прочитать раскладки. Откройте меню ещё раз.';
  }
  telemetry(target,undefined,opening);
}
choose.onsubmit=async e=>{
  e.preventDefault();
  const raw=document.getElementById('company').value.trim();
  let id=raw;
  try{
    if(!/^\d+$/.test(raw)){
      const u=new URL(raw);
      if(u.origin!=='https://yandex.ru'||u.username||u.password)throw Error();
      id=companyAt(u.pathname);
    }
    const target=keyFor(id);
    manual=true;await show(target);
  }catch{choose.hidden=false;feedback.textContent='Проверьте ссылку или числовой ID компании.'}
};
currentKey().then(target=>show(target,true)).catch(unavailable);
globalThis.chrome?.storage?.onChanged?.addListener((delta,area)=>{
  if(!key||area!=='local')return;
  const target=key,company=key.split('.')[2];
  if(!saving&&Object.hasOwn(delta,key))read(key).then(c=>{if(key===target)render(c)}).catch(()=>{});
  // Only react to consent changes, not delivery receipts for individual clicks.
  const entry=delta['rq.metrics.'+company];
  if(Object.hasOwn(delta,'rq.metricsOff.'+company)||entry?.oldValue?.installation!==entry?.newValue?.installation){
    if(changing)refresh=true;
    else if(retry.hidden)telemetry(target);
  }
});
})();
