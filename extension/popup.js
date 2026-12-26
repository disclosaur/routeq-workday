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
const metrics=document.getElementById('metrics'),collect=document.getElementById('collect');
async function telemetry(target,enabled){
  const company=/^rq\.workday\.(\d+)\.v1$/.exec(target)?.[1];
  if(!company||!chrome.runtime?.sendMessage)return;
  collect.disabled=true;
  try{
    if(enabled!==undefined&&!manual&&await currentKey()!==target)throw Error();
    const state=await chrome.runtime.sendMessage({type:enabled===undefined?'rq-metrics-get':'rq-metrics-set',company,enabled});
    if(target!==key)return;
    if(!state){metrics.hidden=true;return}
    const {preview,recent}=state;
    if(!state.supported){
      metrics.hidden=true;
      feedback.textContent='Статистика недоступна в этом браузере. Настройка рабочего дня доступна.';
      return;
    }
    metrics.hidden=false;collect.checked=state.enabled;
    document.getElementById('metric-title').textContent='Делиться статистикой · компания '+company;
    document.getElementById('policy').textContent='Только для этой компании. В Яндекс Метрику (счётчик отключён) передаются ID компании, базовый адрес кабинета, случайный код установки для этой компании, версия, действия, порядок и размеры блоков, время загрузки и категории ошибок. Метрика также видит IP и может получить идентификатор посетителя, параметры браузера, размер окна и часовой пояс. При отключении удаляется локальный код этой компании. Раскладки сохраняются.';
    const result=document.getElementById('delivery');
    result.hidden=!state.enabled;
    result.textContent=!state.delivery?'Ожидаем первое действие.':(
      state.delivery.ok?'Метрика ответила на запрос «'+state.delivery.action+'». Появление в отчёте проверьте отдельно.':
      'Ответ Метрики на «'+state.delivery.action+'» не подтверждён. Рабочий день продолжает работать.');
    document.getElementById('recent').hidden=!preview||!state.enabled;
    metrics.querySelector('pre').textContent=recent.length?recent.map(e=>JSON.stringify(e,null,2)).join('\n'):'Пока нет событий. Откройте рабочий день и нажмите на нужный блок.';
  }catch{
    if(key===target){metrics.hidden=true;if(enabled!==undefined)feedback.textContent='Не удалось подтвердить выбор. Откройте меню ещё раз.'}
  }finally{if(key===target)collect.disabled=false}
}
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
  feedback.textContent='Вид применяется к дашбордам этой компании в этом браузере.';
}
async function show(target){
  key=target;choose.hidden=true;main.hidden=true;metrics.hidden=true;
  const data=await read(target);
  if(key!==target)return;
  render(data);main.hidden=false;telemetry(target);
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
currentKey().then(show).catch(unavailable);
globalThis.chrome?.storage?.onChanged?.addListener((delta,area)=>{
  if(key&&!saving&&area==='local'&&Object.hasOwn(delta,key))read(key).then(render).catch(()=>{});
});
})();
