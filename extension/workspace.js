(()=>{
'use strict';
const VERSION='0.10.2';
if(window.top!==window)return;
const mock=document.documentElement.hasAttribute('data-rq-fixture') && location.hostname!=='yandex.ru';
if(mock && !['file:','http:','https:'].includes(location.protocol))return;
if(!mock && location.origin!=='https://yandex.ru')return;
const {companyAt,keyFor,scopeAt,native,extra,all,actions,actionIds,sectionId,title,preset,init,checked}=globalThis.RQWorkday;
const route=()=>mock?{company:'demo',base:'',dashboard:true}:scopeAt(location.pathname);
let company='',base='',key='',revision=0,ready=false,entryLink;
const inScope=(r=route())=>!!r&&r.company===company&&r.base===base;
const onDash=()=>{const r=route();return ready&&inScope(r)&&r.dashboard};
const el=(tag,cls='',str='')=>{const n=document.createElement(tag);if(cls)n.className=cls;if(str)n.textContent=str;return n};
const div=(cls,text)=>el('div',cls,text);
function button(label,fn,cls='',desc=''){
  const n=el('button','rq-btn '+cls,label);n.type='button';n.onclick=fn;
  if(desc){n.title=desc;n.setAttribute('aria-label',desc)}return n;
}
function choose(options,value,fn,label){
  const n=el('select','rq-select');n.setAttribute('aria-label',label);
  for(const [k,v] of options){const o=el('option','',v);o.value=String(k);n.append(o)}
  n.value=String(value);n.onchange=()=>fn(n.value);return n;
}
const q=(root,sel)=>root?.querySelector(sel);
const qa=(root,sel)=>Array.from(root?.querySelectorAll(sel)||[]);
const text=n=>n?.textContent?.trim().replace(/\s+/g,' ')||'';
// The same local calendar and date bounds as the native planning history.
function reportDay(){
  const d=new Date(),pad=n=>String(n).padStart(2,'0');
  return safeDate()||[d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
}
function dayURL(day){
  const u=new URL(base+'mvrp/task-history',location.origin);
  for(const [key,time] of [['taskCreatedAtFrom','00:00:00'],['taskCreatedAtTo','23:59:59']]){
    const local=day+'T'+time,offset=-new Date(local).getTimezoneOffset();
    const part=n=>String(Math.abs(n)).padStart(2,'0');
    u.searchParams.set(key,local+(offset<0?'-':'+')+part(Math.trunc(offset/60))+':'+part(offset%60));
  }
  return u;
}
// Use the seven current filter labels. Keep short captions for the inline summary.
const kinds=new Map([
  ['Исходный','Исходные'],['Корректировка','Корректировки'],
  ['Экспорт в Мониторинг','В Мониторинг'],['Экспорт в систему (JSON)','JSON'],
  ['Экспорт во внутренние системы','Во внутренние системы'],
  ['Частичный экспорт','Частичный экспорт'],['API','API']
]);
const kindByTag=new Map([...kinds.keys()].map(name=>[name.toLowerCase(),name]));
function addKind(summary,type){
  const tags=type.trim().toLowerCase().split(/\s*,\s*/);
  // A retired destination also disqualifies a combined partial export.
  if(tags.includes('экспорт в яндекс доставку'))return true;
  if(tags.some(tag=>!kindByTag.has(tag)))return false;
  const partial=tags.includes('частичный экспорт');
  if(tags.length>1&&(!partial||tags.length!==2))return false;
  const name=partial?'Частичный экспорт':kindByTag.get(tags[0]);
  summary.counts[name]=(summary.counts[name]||0)+1;
  summary.total++;
  return true;
}
let config=init(),container=null,bar,panel,launcher,editing=false,drag='',daily,lastData='',lastHref='',saveError=false;
const nodes=new Map();
// No content from the dashboard, user-defined labels, dates or URLs enters an event.
const analytics=globalThis.RQAnalytics;
let optIn='',consentEpoch=0,confirmedLayout=null;
function hit(action,block,details={}){
  if(mock||!optIn||!onDash()||!analytics||document.hidden&&action==='open')return;
  try{
    const event={action,...details};
    if(block)event.block=block;
    if(analytics.adjustments.includes(action)||analytics.workspace.includes(action)&&action!=='native')
      event.layout=analytics.layout(space());
    const observed=analytics.uses.includes(action)?JSON.stringify(analytics.layout(space())):undefined;
    chrome.runtime.sendMessage({type:'rq-metrics-hit',company,installation:optIn,event,
      observed:observed===confirmedLayout?observed:null}).catch(()=>{});
  }catch{} // An invalidated extension context must never break the dashboard.
}
// Read-only cards have no reliable action. Measure exposure separately.
const exposure=new Map();
function checkExposure(){
  if(!optIn||!container||editing||document.hidden||!onDash()||!config.enabled){
    for(const [id,state] of exposure)if(!state.sent)exposure.delete(id);
    return;
  }
  for(const id of ['pulse','risks']){
    const el=nodes.get(id),prev=exposure.get(id);
    if(prev?.sent)continue;
    if(!space().visible.includes(id)||!el?.isConnected){exposure.delete(id);continue}
    const rect=el.getBoundingClientRect(),box=container.getBoundingClientRect();
    const height=Math.min(rect.bottom,box.bottom,innerHeight)-Math.max(rect.top,box.top,0);
    const width=Math.min(rect.right,box.right,innerWidth)-Math.max(rect.left,box.left,0);
    if(!rect.width||!rect.height||height<rect.height/2||width<rect.width/2){exposure.delete(id);continue}
    if(!prev)exposure.set(id,{start:performance.now()});
    else if(performance.now()-prev.start>=2000){prev.sent=true;hit('seen',id)}
  }
}
function consent(value){
  const before=optIn;
  optIn=value?.pilot==='C'+company&&analytics?.pseudo(value?.installation)?value.installation:'';
  if(before!==optIn)exposure.clear();
  if(optIn&&before!==optIn&&container&&config.enabled)hit('open');
}
function readConsent(){
  optIn='';
  const generation=++consentEpoch;
  if(mock||!company||!analytics||!globalThis.chrome?.runtime?.sendMessage)return;
  const id='rq.metrics.'+company;
  chrome.storage.local.get(id).then(row=>{if(generation===consentEpoch)consent(row[id])}).catch(()=>{});
}
function timed(action,block){
  if(!optIn)return ()=>{};
  const start=performance.now(),initial=optIn,atCompany=company;
  let done=false;
  return (error='')=>{
    if(done||initial!==optIn||company!==atCompany)return;
    done=true;
    const duration_ms=Math.min(600000,Math.max(0,Math.round(performance.now()-start)));
    hit(action,block,error?{duration_ms,error}:{duration_ms});
  };
}
function position(id){return space().order.filter(k=>space().visible.includes(k)).indexOf(id)+1}
let epoch=0;
function closeDay(){
  if(!daily)return;
  clearTimeout(daily.timer);daily.controller?.abort();daily.frame?.remove();daily=undefined;
}
function clearContext(){
  epoch++;closeDay();lastData='';
}
function context(){
  const stamp=epoch,owner=container,url=location.href;
  return ()=>stamp===epoch&&owner===container&&owner?.isConnected&&config.enabled&&onDash()&&url===location.href;
}
// Read only on demand. A depot-specific dashboard retains its own scoped UI as source.
function loadDay(){
  const owner=space().visible.includes('fast')&&space().actions.includes('history')?'fast':'section-history';
  hit(daily?'summary_refresh':'summary_open',owner);
  const loaded=timed('summary_loaded',owner);
  closeDay();
  const day=reportDay(),current=context();
  const request=daily={day,layout:config.active,loading:true,counts:{},total:0};
  drawDay();
  function finish(issue=''){
    if(request!==daily||!request.loading)return;
    clearTimeout(request.timer);request.controller?.abort();delete request.controller;
    request.frame?.remove();delete request.frame;
    request.loading=false;request.issue=issue;
    if(current()&&reportDay()===day){
      loaded(!issue?'':request.total?'partial':/доступа/i.test(issue)?'access':/секунд/i.test(issue)?'timeout':/лимит/i.test(issue)?'limit':'unavailable');
      drawDay();
    }else closeDay();
  }
  if(mock){
    for(const kind of demoHistory)addKind(request,kind);
    return finish();
  }
  const target=dayURL(day);
  function progress(rows){
    request.scanned=rows;
    const label=q(container,'.rq-day-progress');
    if(label)label.textContent='Считаю по истории… Проверено строк · '+rows;
  }
  const valid=()=>daily===request&&request.loading&&current()&&reportDay()===day;
  if(base.endsWith('/depots/all/')&&typeof fetch==='function'){
    const controller=request.controller=new AbortController();
    globalThis.RQWorkday.historyPages({company,from:target.searchParams.get('taskCreatedAtFrom'),
      to:target.searchParams.get('taskCreatedAtTo'),signal:controller.signal,current:valid,finish,
      commit(types,rows){for(const kind of types)addKind(request,kind);progress(rows)},
      fallback:readTable
    }).catch(()=>finish('Не удалось проверить историю.'));
    return;
  }
  readTable();
  function readTable(){
    if(!valid())return;
    const frame=request.frame=el('iframe','rq-day-source');
    frame.title='Сводка за день';frame.setAttribute('aria-hidden','true');
    frame.tabIndex=-1;frame.inert=true;frame.referrerPolicy='no-referrer';
    frame.setAttribute('sandbox','allow-scripts allow-same-origin');
    const limit=10000,stamp=day.split('-').reverse().join('.');
    let idleSince=Date.now();
    // The virtual cursor includes skipped rows. The displayed total counts only accepted types.
    let nextRow=0,complete=0,grouped=false,missing=0;
    function read(doc){
      if(q(doc,'.auth__stub'))return finish('Нет доступа к истории.');
      const table=q(doc,'.task-history-table');
      if(!table)return;
      if(q(table,'[role="alert"]'))return finish('Кабинет не смог загрузить историю.');
      if(q(table,'[aria-busy="true"],.spin_progress'))return;
      const rows=qa(table,'.bb-ui-data-table__tbody-tr');
      if(!rows.length){
        if(/^Планировочные решения не найдены|^В Истории пока нет спланированных маршрутов/i.test(text(q(table,'.task-history-no-data-by-filter__title,.task-history-no-data__title')))){
          if(!nextRow&&++complete>=2)return finish();
        }else complete=0;
        return;
      }
      const headings=qa(table,'.bb-ui-data-table__th').map(text);
      const date=headings.indexOf('Дата планирования'),type=headings.indexOf('Тип');
      const first=rows[0],list=first.parentElement;
      const pixels=s=>/^\d+px$/.test(s)?parseInt(s,10):NaN;
      const step=pixels(first.style.height),size=pixels(list.style.height)/step;
      const virtual=Number.isInteger(size)&&size>0&&first.style.position==='absolute';
      let waiting=false;
      for(const [i,row] of rows.entries()){
        const index=virtual?pixels(row.style.top)/step:i;
        if(index<nextRow)continue;
        if(q(row,'.react-loading-skeleton')||row.className.includes('_isLoading')){waiting=true;break}
        if(nextRow>=limit)return finish('Достигнут лимит в '+limit+' строк.');
        if(index!==nextRow||row.parentElement!==list)return finish('Не удалось проверить порядок строк.');
        const cells=qa(row,'.bb-ui-data-table__td');
        const when=text(q(row,'.columnName_created_at')||cells[date]);
        const kind=text(q(row,'.columnName_first_tags')||cells[type]);
        if(!when||!kind){
          if(++missing>=3)return finish('В истории нужны столбцы «Дата планирования» и «Тип».');
          return;
        }
        missing=0;
        if(!when.startsWith(stamp+' ')||!/^\d\d:\d\d$/.test(when.slice(11)))return finish('Дата в истории отличается от выбранной.');
        if(!addKind(request,kind))return finish('В истории есть неизвестный тип решения.');
        if(q(row,'.task-history-hierarchy-cell__button,.columnName_hierarchy button'))grouped=true;
        nextRow++;
        if(nextRow>=limit&&size!==nextRow)return finish('Достигнут лимит в '+limit+' строк.');
      }
      if(!virtual){
        if(!waiting)return finish('Полнота выборки не подтверждена.');
        return;
      }
      if(!waiting&&size===nextRow){
        if(++complete>=2)return finish(grouped?'Вложенные решения не учтены.':'');
      }else{
        complete=0;
        // Bring a placeholder from the overscan area into view to trigger lazy loading.
        if(nextRow<size)list.parentElement.scrollTop=Math.max(0,nextRow-1)*step;
      }
    }
    function inspect(){
      if(daily!==request||!request.loading)return;
      if(!current()||reportDay()!==day){closeDay();drawDay();return}
      const before=nextRow;
      try{
        const doc=frame.contentDocument;
        if(!doc)return finish('История недоступна.');
        if(doc.URL!=='about:blank'){
          const u=new URL(doc.URL);
          if(u.origin!==target.origin||u.pathname!==target.pathname)return finish('История недоступна.');
          const params=u.searchParams;
          const changed=[...target.searchParams].some(([k,v])=>params.getAll(k).length!==1||params.get(k)!==v);
          const filtered=[...params.keys()].some(k=>k.startsWith('task')&&!target.searchParams.has(k));
          if(changed||filtered)return finish('Кабинет изменил фильтры истории.');
          read(doc);
        }
      }catch{return finish('Не удалось прочитать историю.')}
      if(!request.loading)return;
      if(nextRow>before){idleSince=Date.now();progress(nextRow)}
      if(Date.now()-idleSince>=30000)return finish('Таблица не обновлялась 30 секунд. Повторите запрос.');
      request.timer=setTimeout(inspect,nextRow>before?80:250);
    }
    frame.onerror=()=>finish('История недоступна.');
    frame.src=target.href;document.body.append(frame);request.timer=setTimeout(inspect,250);
  }
}
const space=()=>config.spaces[config.active];
const safeDate=()=>{
  const v=mock?'2026-12-23':new URL(location.href).searchParams.get('date');
  if(!/^\d{4}-\d\d-\d\d$/.test(v||''))return '';
  const d=new Date(v+'T00:00:00Z');
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v?v:'';
};
const currentDay=()=>safeDate()?safeDate().split('-').reverse().join('.'):'Дата кабинета';
const number=n=>{const v=text(n).replace(/\s/g,'');return /^\d+$/.test(v)?Number(v):null};
let noteTimer;
function notice(message){
  let toast=document.getElementById('rqwd-note');
  if(!toast){toast=div('rq-ui');toast.id='rqwd-note';toast.setAttribute('role','status');document.body.append(toast)}
  toast.textContent=message;clearTimeout(noteTimer);noteTimer=setTimeout(()=>toast.remove(),3800);
}
async function persist(action,block,details){
  if(!onDash())return;
  const stamp=++revision,owner=company,initial=optIn;
  const snapshot=action&&initial?JSON.stringify(analytics.layout(space())):'';
  try{
    if(mock)localStorage.setItem(key,JSON.stringify(config));
    else await chrome.storage.local.set({[key]:checked(config)});
    if(stamp===revision)saveError=false;
    // storage.onChanged may run before the promise resolves and increment revision.
    if(action&&initial&&initial===optIn&&owner===company&&snapshot===JSON.stringify(analytics.layout(space())))
      hit(action,block,details);
  }catch{if(stamp!==revision)return;saveError=true;notice('Браузер не сохранил настройки. Экспортируйте раскладку в JSON.')}
}
function sectionURL(k){
  if(k==='trips')return 'trips/'+company+base+reportDay();
  const u=new URL('https://yandex.ru'+base+actions[k][1]);
  if(['map','orders','couriers'].includes(k)&&safeDate())u.searchParams.set('date',safeDate());
  return u.href;
}
function shortcut(k,anchor='fast'){
  const id=sectionId(k),active=space().visible.includes(id);
  const control=button(actions[k][0],()=>{
    if(!onDash()||!control.isConnected)return;
    hit('shortcut_'+k,anchor);
    if(!space().visible.includes(id)){
      const s=space();
      s.order.splice(s.order.indexOf(id),1);
      s.order.splice(s.order.indexOf(anchor)+1,0,id);
      s.visible.push(id);commit('shortcut_add',id);
    }
    const card=nodes.get(id);
    sections.get(k)?.start?.();
    card.scrollIntoView?.({block:'start',inline:'nearest'});
    card.querySelector('.rq-section-title')?.focus({preventScroll:true});
  },'rq-short');
  control.title=(active?'Перейти к блоку «':'Добавить на экран «')+actions[k][0]+'»';
  control.setAttribute('aria-label',actions[k][0]);
  control.setAttribute('aria-controls','rqwd-'+id);
  control.setAttribute('aria-pressed',String(active));
  return control;
}
const sections=new Map();
// Keep the iframe connected while its card is in the top layer. Moving it resets the form.
function expandControl(card,item,id){
  if(typeof card.showPopover!=='function')return;
  const control=button('Развернуть',()=>{
    if(item.expanded)return item.collapse();
    card.setAttribute('popover','manual');
    try{card.showPopover()}catch{
      card.removeAttribute('popover');return notice('Разворот блока недоступен в этом браузере.');
    }
    hit('expand',id);
    item.expanded=true;
    control.textContent='Свернуть';
    control.setAttribute('aria-expanded','true');
    control.focus({preventScroll:true});
  },'rq-blue');
  control.setAttribute('aria-expanded','false');
  item.collapse=(restore=true)=>{
    if(!item.expanded)return;
    item.expanded=false;
    if(card.matches(':popover-open'))card.hidePopover();
    card.removeAttribute('popover');
    control.textContent='Развернуть';
    control.setAttribute('aria-expanded','false');
    if(restore&&card.isConnected){
      card.scrollIntoView?.({block:'nearest',inline:'nearest'});
      control.focus({preventScroll:true});
    }
  };
  item.onEscape=e=>{
    if(item.expanded&&e.key==='Escape'&&!e.defaultPrevented){
      e.preventDefault();item.collapse();
    }
  };
  document.addEventListener('keydown',item.onEscape);
  return control;
}
function disposeSection(k){
  const item=sections.get(k);
  if(!item)return;
  item.dispose?.();
  item.collapse?.(false);
  if(item.onEscape)document.removeEventListener('keydown',item.onEscape);
  clearTimeout(item.timer);item.observer?.disconnect();
  item.frame?.remove();
  item.inner.replaceChildren();
  sections.delete(k);
}
const demoHistory=['Исходный','Корректировка','Экспорт в Мониторинг','Исходный','Экспорт в систему (JSON)',
  'Экспорт во внутренние системы','Частичный экспорт, Экспорт в Мониторинг','API'];
function showMockSection(k,host){
  const examples={
    orders:['Заказы смены','247 заказов','Доставлены вовремя · 208','Нет прогноза · 30','Отказы · 3'],
    map:['Маршруты на карте','20 маршрутов · 247 точек','Интерактивная карта доступна в кабинете.'],
    history:['Дата планирования · Тип',...demoHistory.map((type,i)=>'23.12.2026 10:0'+i+' · '+type).reverse()],
    couriers:['Курьеры','20 из 20 вышли на маршрут','Курьер 1 · Рейс 01','Курьер 2 · Рейс 02'],
    create:['Импорт данных','В кабинете здесь появится штатная форма планирования. В демо загрузка отключена.'],
    plan:['План / Факт','Запланировано · 247 заказов','Доставлено вовремя · 208 заказов'],
    quality:['Качество работы курьера','Пример · 208 доставок вовремя из 247 заказов'],
    charts:['Графики','В кабинете здесь отображается штатный отчёт с выбором периода.'],
    analytics:['Аналитика','20 маршрутов','247 заказов']
  };
  host.append(div('rq-caption','ДЕМО · пример блока'));
  for(const [i,t] of examples[k].entries())host.append(div(i?'rq-sample-line':'rq-heading',t));
}
// Mount the existing page in its own document to preserve React, forms and map handlers.
// Only the fixed routes above are accepted. Never copy page contents into storage.
function embedSection(k,item){
  const finishSection=timed('section_loaded',sectionId(k));
  const {host,url}=item;
  const frame=el('iframe','rq-section-frame');
  item.frame=frame;
  frame.title=actions[k][0]+' · Мой рабочий день';
  frame.referrerPolicy='no-referrer';
  frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-forms allow-downloads allow-modals');
  const message=div('rq-section-message','Загружаю раздел…');
  message.setAttribute('role','status');
  const current=()=>sections.get(k)===item&&container?.isConnected&&onDash()&&space().visible.includes(sectionId(k));
  function retry(){
    if(!current())return;
    disposeSection(k);renderSections();sections.get(k)?.start?.();
  }
  function failed(reason){
    clearTimeout(item.timer);
    if(!current())return;
    finishSection(reason.includes('20 секунд')?'timeout':'unavailable');
    frame.remove();item.frame=null;
    const external=el('a','rq-link','Открыть отдельно ↗');
    external.href=url;external.target='_blank';external.rel='noopener noreferrer';
    const row=div('rq-row');
    row.append(button('Повторить',retry,'rq-blue'),external);
    host.replaceChildren(div('rq-caption',reason),row);
  }
  function inspect(){
    clearTimeout(item.timer);
    if(!current())return;
    try{
      const doc=frame.contentDocument;
      if(!doc)return failed('Встроенный просмотр недоступен. Проверьте доступ к разделу.');
      if(doc.URL!=='about:blank'){
        const loaded=new URL(doc.URL);
        if(loaded.origin!==location.origin||!loaded.pathname.startsWith(base)||loaded.pathname===base+'dashboard'){
          return failed('Раздел вышел за пределы текущей компании или склада.');
        }
        globalThis.RQTheme?.applyFrame(doc);
        const wrapper=q(doc,'.app__wrapper');
        // History is a direct sibling of the sidebar, without the regular .content wrapper.
        const page=q(wrapper,':scope > .content,:scope > .import-file-card,:scope > .task-history');
        if(page){
          const side=q(wrapper,':scope > .sidebar');
          if(side)side.style.setProperty('display','none','important');
          page.style.setProperty('margin-left','0','important');
          page.style.setProperty('width','100%','important');
          page.style.setProperty('max-width','100%','important');
          const ready=page.classList.contains('task-history')
            ? q(page,'.task-history-table')
            : page.classList.contains('import-file-card')||q(page,':scope > :not(.stub):not(.paranja)');
          if(ready){
            if(item.onEscape)doc.addEventListener('keydown',item.onEscape);
            finishSection();message.remove();frame.classList.add('rq-loaded');return;
          }
        }
      }
    }catch{return failed('Не удалось показать раздел в этом браузере.')}
    if(Date.now()>item.until)return failed('Раздел не загрузился за 20 секунд.');
    item.timer=setTimeout(inspect,300);
  }
  frame.onload=()=>{if(current()&&item.frame===frame){item.until=Date.now()+20000;inspect()}};
  frame.onerror=()=>{if(item.frame===frame)failed('Браузер не смог открыть раздел в блоке.')};
  frame.src=url;
  host.append(message,frame);
  item.until=Date.now()+20000;
  item.timer=setTimeout(inspect,350);
}
function scheduleSection(k,item){
  if(k==='trips'){
    const day=reportDay();
    item.dispose=globalThis.RQWorkday.trips({
      host:item.host,company,base,day,mock,el,div,button,choose,onEscape:item.onEscape,
      track:action=>hit(action,'section-trips'),timed:action=>timed(action,'section-trips'),
      current:()=>sections.get(k)===item&&onDash()&&item.host.isConnected&&reportDay()===day,
      table:()=>q(container,':scope > .dashboard__dashboard-couriers')
    });
    return;
  }
  if(mock)return showMockSection(k,item.host);
  item.start=()=>{
    if(sections.get(k)!==item||!onDash()||!item.host.isConnected||!item.start)return;
    item.start=null;
    item.observer?.disconnect();
    item.host.replaceChildren();
    item.host.classList.remove('rq-pending');
    embedSection(k,item);
  };
  if(!window.IntersectionObserver)return item.start();
  item.host.classList.add('rq-pending');
  item.host.append(button('Загрузить блок',()=>item.start?.(),'rq-blue'));
  item.observer=new IntersectionObserver(entries=>{
    if(entries.some(entry=>entry.isIntersecting))item.start?.();
  },{root:container,rootMargin:'160px 0px'});
  item.observer.observe(item.host);
}
function renderSections(){
  for(const k of actionIds){
    const id=sectionId(k),card=nodes.get(id);
    card.id='rqwd-'+id;
    const inner=q(card,'.rq-inner'),label=q(card,'.rq-heading');
    label.tabIndex=-1;label.classList.add('rq-section-title');
    if(!space().visible.includes(id)){disposeSection(k);continue}
    const url=sectionURL(k),tall=space().tall.includes(k);
    let item=sections.get(k);
    if(!item||item.url!==url||item.inner!==inner||!item.host.isConnected||item.layout!==config.active){
      disposeSection(k);
      const host=div('rq-section-body'),controls=div('rq-row rq-section-controls');
      const size=button('',()=>{
        const s=space();
        s.tall=s.tall.includes(k)?s.tall.filter(x=>x!==k):[...s.tall,k];
        renderSections();persist('resize',id);
      },'rq-quiet');
      item={host,inner,url,size,layout:config.active};sections.set(k,item);
      controls.append(size);
      const expand=expandControl(card,item,id);
      if(expand)controls.append(expand);
      controls.append(button('Убрать',()=>toggle(id),'rq-quiet','Убрать блок «'+actions[k][0]+'»'));
      inner.replaceChildren(controls,host);
      if(k==='create')inner.append(div('rq-caption','Форма кабинета. Перед сменой вида завершите ввод, чтобы не потерять черновик.'));
      scheduleSection(k,item);
    }
    item.size.textContent=tall?'Уменьшить':'Увеличить';
    item.host.classList.toggle('rq-tall',tall);
  }
}
function arm(node,id){
  node.draggable=true;
  node.ondragstart=e=>{drag=id;e.dataTransfer.setData('text/plain',id);e.dataTransfer.effectAllowed='move';};
  node.ondragend=()=>{drag='';clearTarget()};
}
function clearTarget(){qa(document,'.rq-drop-workday').forEach(t=>t.classList.remove('rq-drop-workday'))}
function move(id,other,method='drag'){
  const from=position(id);
  const list=space().order;
  if(!list.includes(id)||!list.includes(other)||id===other)return;
  const to=list.indexOf(other);
  list.splice(list.indexOf(id),1);list.splice(to,0,id);
  commit(from&&from!==position(id)?method:null,id,{from});
}
function dropInto(node,id){
  node.addEventListener('dragover',e=>{if(!drag||drag===id)return;e.preventDefault();if(!node.classList.contains('rq-drop-workday')){clearTarget();node.classList.add('rq-drop-workday')}});
  node.addEventListener('drop',e=>{if(!drag)return;e.preventDefault();e.stopPropagation();clearTarget();const from=drag;drag='';move(from,id)});
}
function toggle(id){
  const s=space(),from=position(id);
  if(s.visible.includes(id)){
    if(s.visible.length===1){editor();return notice('Оставьте хотя бы один блок')}
    s.visible=s.visible.filter(k=>k!==id);
  }else s.visible.push(id);
  commit(from?'hide':'add',id,from?{from}:{});
}
function width(id){return space().widths[id]||12}
function changeWidth(id){const sizes=[4,6,8,12];space().widths[id]=sizes[(sizes.indexOf(width(id))+1)%4];commit('resize',id)}
const navSelector=':scope > .dashboard__dashboard-couriers-navigation';
let routeNav=null;
function flags(node,id,nav=false){
  if(nav)node.setAttribute('data-rq-nav','');
  else node.setAttribute('data-rqw',id);
  node.setAttribute('data-rq-span',width(id));
  node.style.setProperty('--rq-index',String(space().order.indexOf(id)+1));
  node.toggleAttribute('data-rq-off',!space().visible.includes(id));
  if(id==='routes')node.style.setProperty('--rq-table',space().height+'px');
}
function clearFlags(node){
  for(const name of ['data-rqw','data-rq-nav','data-rq-paired','data-rq-off','data-rq-span'])node.removeAttribute(name);
  for(const name of ['--rq-index','--rq-table','--rq-slot','--rq-wide'])node.style.removeProperty(name);
  q(node,':scope > .rq-grip')?.remove();
}
// Native React siblings must keep their parents. Give the navigation and
// table one grid cell. Reserve the table height below the navigation.
function placeCards(){
  let row=2,column=1,narrow=2;
  for(const id of space().order){
    if(!space().visible.includes(id))continue;
    const parts=(id==='routes'?[routeNav,nodes.get(id)]:[nodes.get(id)]).filter(Boolean);
    if(!parts.length)continue;
    const span=width(id);
    if(column+span>13){row++;column=1}
    for(const node of parts){
      node.style.setProperty('--rq-slot',narrow+' / 1 / auto / -1');
      node.style.setProperty('--rq-wide',row+' / '+column+' / auto / span '+span);
    }
    narrow++;column+=span;
  }
}
const wired=new WeakSet();
function layout(){
  if(!container)return;
  container.classList.toggle('rq-edit-workday',editing);
  container.classList.toggle('rq-small-workday',space().compact);
  const nav=q(container,navSelector);
  if(routeNav&&nav!==routeNav)clearFlags(routeNav);
  routeNav=nav;
  for(const id of all){
    let n=nodes.get(id);
    if(native[id]){
      n=q(container,':scope > .dashboard__dashboard-'+native[id][1]);
      if(nodes.get(id)&&nodes.get(id)!==n)clearFlags(nodes.get(id));
      if(n)nodes.set(id,n);else nodes.delete(id);
    }
    const header=id==='routes'&&routeNav;
    if(!n&&!header)continue;
    for(const part of [n,header].filter(Boolean)){
      if(!wired.has(part)){wired.add(part);dropInto(part,id)}
      flags(part,id,part===header);
      part.toggleAttribute('data-rq-paired',!!(header&&n));
      q(part,':scope > .rq-grip')?.remove();
    }
    if(editing&&space().visible.includes(id)){
      const handle=div('rq-ui rq-grip');
      const d=div('rq-move','⠿  '+title(id));arm(d,id);
      const size=button(({4:'⅓',6:'½',8:'⅔',12:'1'})[width(id)],()=>changeWidth(id),'rq-icon','Ширина · '+title(id));
      handle.append(d,size,button('×',()=>toggle(id),'rq-icon','Скрыть · '+title(id)));
      (header||n).append(handle);
    }
  }
  placeCards();
}
function refreshBar(){
  bar.replaceChildren();
  const name=div('rq-brand');
  const copy=div('rq-brandcopy');
  const label=div('rq-brandtext','Мой рабочий день');
  label.setAttribute('role','heading');label.setAttribute('aria-level','1');
  const day=safeDate();
  const caption=day?new Date(day+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'}):currentDay();
  copy.append(label,div('rq-sub',(mock?'Демо · ':'')+caption));
  name.append(copy);
  const setup=div('rq-row');
  setup.append(choose(config.spaces.map((s,i)=>[i,s.name]),config.active,v=>{
    config.active=Number(v);commit('switch');container.scrollTop=0;
  },'Рабочее пространство'));
  if(globalThis.RQTheme)setup.append(RQTheme.picker());
  setup.append(button(editing?'Готово':'Настроить',()=>{editing=!editing;if(editing)hit('edit');paint()},'rq-primary'),
    button('Штатный вид',()=>disable(),'rq-quiet'));
  bar.append(name,setup);
}
function getMetrics(){
  const raw=qa(container,'.dashboard__dashboard-orders .bb-ui-orders-status-chart__label').map(a=>{
    const count=number(q(a,'.bb-ui-orders-status-chart__label-count'));
    const name=text(q(a,'.bb-ui-orders-status-chart__label-subTitle'))||text(a).replace(/^[\d\s]+/,'');
    let href='';try{const u=new URL(a.getAttribute('href')||'',location.href);if(u.origin==='https://yandex.ru'&&!u.username&&!u.password&&u.pathname===base+'orders')href=u.href}catch{}
    return {count,name,href};
  });
  const num=text(q(container,'.dashboard-title__title-orders')).match(/\d[\d\s]*/);
  const total=num&&num[0].trim()?Number(num[0].replace(/\s+/g,'')):null;
  const count=q(container,':scope > .dashboard__dashboard-count .dashboard-count');
  const startNode=q(count,'.dashboard-count__started');
  const started=number(startNode),routes=number(q(count,'.dashboard-count__total'));
  // Past and future use the cabinet's own inflected phrase. Include it in
  // the change key even when two dates have the same number of routes.
  const routeCaption=!startNode&&routes!==null?text(count):'';
  return {raw,total,started,routes,routeCaption,date:currentDay()};
}
function drawLive(force=false){
  if(!container)return;
  const metrics=getMetrics(),hash=JSON.stringify(metrics);
  if(!force&&hash===lastData)return;
  lastData=hash;
  const {raw,total,started,routes,routeCaption}=metrics;
  const pulse=q(nodes.get('pulse'),'.rq-inner'),risks=q(nodes.get('risks'),'.rq-inner');
  pulse.replaceChildren();risks.replaceChildren();
  const hero=div('rq-line'),ring=div('rq-ring'),stats=div('rq-stats');
  const actual=raw.find(x=>/доставлены вовремя/i.test(x.name))?.count;
  const pct=total>0&&actual!=null&&actual<=total?Math.round(actual/total*1000)/10:null;
  ring.style.setProperty('--fraction',(pct||0)+'%');
  ring.append(div('rq-value',pct==null?'—':pct.toLocaleString('ru')+'%'));
  stats.append(div('rq-big',(actual??'—')+' из '+(total??'—')),div('rq-caption','доставлены вовремя'));
  hero.append(ring,stats);
  pulse.append(hero);
  if(routeCaption) pulse.append(div('rq-foot',routeCaption));
  else if(routes!==null||started!==null){
    // The total follows table filters, while the started count can span
    // all routes. Do not divide one by the other or infer a missing zero.
    const foot=div('rq-foot');
    for(const [label,value] of [['Маршрутов в списке',routes],['Стартовали всего',started]]){
      if(value===null)continue;
      const metric=el('span','',label);
      metric.append(el('strong','',value.toLocaleString('ru-RU')));
      foot.append(metric);
    }
    pulse.append(foot);
  }
  const trouble=raw.filter(t=>/нет прогноза|отказ|опоздани|позже|частично/i.test(t.name)&&t.count!==null).sort((a,b)=>b.count-a.count);
  for(const t of trouble.filter((x,i)=>i<3||x.count>0)){
    const row=t.href?el('a','rq-risk'):div('rq-risk');
    if(t.href){row.onclick=()=>hit('risk_open','risks');row.href=t.href;row.rel='noopener noreferrer';row.target='_blank'}
    if(mock&&t.count&&/нет прогноза|отказ/i.test(t.name)){
      row.setAttribute('role','button');row.tabIndex=0;row.style.cursor='pointer';
      row.onclick=()=>{
        if(!space().visible.includes('routes'))space().visible.push('routes');
        const sel=document.getElementById('status');sel.selectedIndex=/отказ/i.test(t.name)?2:1;
        sel.dispatchEvent(new Event('change'));commit();(routeNav||nodes.get('routes'))?.scrollIntoView({block:'start'});
      };
      row.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();row.click()}};
    }
    row.append(div('',t.name),div(t.count?'rq-orange':'rq-caption',String(t.count)+(t.href?' ↗':'')));
    risks.append(row);
  }
  if(!trouble.length)risks.append(div('rq-caption','Нет доступных показателей за выбранный день'));
}
// Keep a single disclosure beside History, even when both entry points exist.
function drawDay(){
  if(!container)return;
  const fast=space().visible.includes('fast')&&space().actions.includes('history');
  const owner=fast?nodes.get('fast'):space().visible.includes('section-history')?nodes.get('section-history'):null;
  const inner=q(owner,'.rq-inner');
  const anchor=fast?q(inner,'[aria-controls="rqwd-section-history"]'):q(inner,'.rq-section-controls');
  const previous=q(container,'.rq-day-toggle'),focused=previous===document.activeElement||q(container,'.rq-day')?.contains(document.activeElement);
  previous?.remove();q(container,'.rq-day')?.remove();
  if(!anchor||daily&&(daily.layout!==config.active||daily.day!==reportDay()))closeDay();
  if(!anchor)return;
  const toggle=button('За день',()=>{
    if(!onDash()||!toggle.isConnected)return;
    if(daily){closeDay();drawDay()}else loadDay();
  },'rq-day-toggle','Сводка планирования за день');
  toggle.setAttribute('aria-expanded',String(!!daily));
  if(fast)anchor.after(toggle);else anchor.prepend(toggle);
  if(focused)toggle.focus({preventScroll:true});
  if(!daily)return;
  const strip=div('rq-day');strip.id='rqwd-day';strip.setAttribute('role','status');
  toggle.setAttribute('aria-controls',strip.id);
  if(fast)inner.append(strip);else anchor.after(strip);
  const {day,issue,counts,loading,total}=daily;
  const label=day.split('-').reverse().join('.');
  strip.append(el('strong','rq-day-date',(mock?'Демо · ':'')+label));
  const controls=div('rq-day-controls');
  if(loading)strip.append(el('span','rq-day-progress','Считаю по истории…'+(daily.scanned?' Проверено строк · '+daily.scanned:'')));
  else{
    if(issue)strip.append(el('span','rq-day-warning',(total?'По части строк ('+total+'). ':'')+issue));
    if(!total&&!issue)strip.append(el('span','','За этот день нет решений выбранных типов.'));
    if(total){
      for(const [name,caption] of kinds){
        if(!counts[name]&&issue)continue;
        const metric=el('span','rq-day-metric',caption);
        metric.append(el('b','',String(counts[name]||0)));
        metric.title=name;
        if(name==='Частичный экспорт')metric.title+=' · учтён отдельно от направления экспорта';
        if(name==='API')metric.title+=' · тип решения в истории';
        strip.append(metric);
      }
    }
    controls.append(button('↻',()=>{if(onDash()&&strip.isConnected)loadDay()},'rq-icon rq-day-refresh','Обновить сводку за день'));
  }
  controls.append(button('×',()=>{closeDay();drawDay();q(container,'.rq-day-toggle')?.focus({preventScroll:true})},'rq-icon','Скрыть сводку за день'));
  strip.append(controls);
}
function drawExtra(){
  const fast=q(nodes.get('fast'),'.rq-inner');
  fast.replaceChildren(...space().actions.map(k=>{
    if(k!=='history')return shortcut(k);
    const group=div('rq-history-actions');group.append(shortcut(k));return group;
  }));
  const reports=q(nodes.get('reports'),'.rq-inner');
  reports.replaceChildren(...['plan','quality','charts','analytics'].map(k=>shortcut(k,'reports')));
  drawLive(true);renderSections();drawDay();
}
function exportLayout(){
  const blob=new Blob([JSON.stringify({version:config.version,active:0,enabled:true,spaces:[space()]},null,2)],{type:'application/json'});
  const a=el('a');a.href=URL.createObjectURL(blob);a.download='routeq-workday-layout.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
function addSpace(data,action='copy'){
  if(config.spaces.length>=12)return notice('Уже есть 12 пространств');
  config.active=config.spaces.push(data)-1;commit(action);panel.scrollTop=0;
}
async function importLayout(file){
  if(!file)return;
  const current=context();
  try{
    if(file.size>48000)throw Error();
    const c=checked(JSON.parse(await file.text()));if(current()&&editing)addSpace(c.spaces[c.active],'import');
  }catch{if(current()&&editing)notice('Не удалось прочитать файл раскладки версии 1–6')}
}
function checkbox(label,checked,fn){
  const l=el('label','rq-check'),box=el('input');box.type='checkbox';box.checked=checked;
  box.onchange=()=>fn(box.checked);l.append(box,div('',label));return l;
}
function editor(){
  panel.hidden=!editing;
  if(!editing){panel.replaceChildren();return}
  const prev=panel.scrollTop,s=space();
  const head=div('rq-row rq-spread');head.append(div('rq-heading','Настройка · '+VERSION),button('Готово',()=>{editing=false;paint()},'rq-primary'));
  const name=el('input','rq-field');name.maxLength=42;name.value=s.name;name.setAttribute('aria-label','Название пространства');
  name.oninput=()=>{if(name.value.trim()){s.name=name.value.trim();refreshBar();persist()}};
  name.onblur=()=>name.value=s.name;
  panel.replaceChildren(head,name);
  const management=div('rq-row');
  management.append(button('Дублировать',()=>addSpace({...JSON.parse(JSON.stringify(s)),name:s.name.slice(0,32)+' · копия'})),
    button('Экспорт',exportLayout),button('Импорт',()=>file.click()));
  const file=el('input');file.type='file';file.accept='.json';file.hidden=true;file.onchange=()=>importLayout(file.files[0]);
  panel.append(management,file,div('rq-label','Блоки · '+s.visible.length+' из '+all.length),div('rq-caption','Меняйте порядок за ⠿ или стрелками. Дробь задаёт ширину. Блоки разделов загружают кабинет при включении.'));
  for(const id of s.order){
    const row=div('rq-option'),on=s.visible.includes(id);
    const grip=div('rq-dots','⠿');arm(grip,id);dropInto(row,id);
    const idx=s.order.indexOf(id);
    const up=button('↑',()=>move(id,s.order[idx-1],'up'),'rq-icon','Выше · '+title(id));
    const down=button('↓',()=>move(id,s.order[idx+1],'down'),'rq-icon','Ниже · '+title(id));
    up.disabled=idx===0;down.disabled=idx===s.order.length-1;
    const pick=checkbox(title(id),on,()=>toggle(id));
    if(id.startsWith('section-'))pick.querySelector('input').setAttribute('aria-label','Блок · '+title(id));
    row.append(grip,pick,choose([[4,'⅓'],[6,'½'],[8,'⅔'],[12,'1']],width(id),v=>{s.widths[id]=+v;commit('resize',id)},'Ширина · '+title(id)),up,down);
    panel.append(row);
  }
  const opts=div('rq-row rq-spread');
  opts.append(div('rq-caption','Высота таблицы'),choose([340,460,640,840].map(n=>[n,n+' px']),s.height,n=>{s.height=+n;commit('resize','routes')},'Высота таблицы'));
  panel.append(opts,checkbox('Компактные отступы',s.compact,v=>{s.compact=v;commit()}));
  panel.append(div('rq-label','Кнопки быстрых действий'));
  panel.append(div('rq-caption','Кнопка добавляет раздел в раскладку или прокручивает к нему экран.'));
  const list=div('rq-options');
  for(const k of actionIds)list.append(checkbox(actions[k][0],s.actions.includes(k),on=>{
    const selected=on?[...s.actions,k]:s.actions.filter(id=>id!==k);
    if(selected.length)s.actions=selected;else notice('Оставьте хотя бы одно действие');
    if(on&&!s.visible.includes('fast'))s.visible.push('fast');
    commit();
  }));
  panel.append(list,div('rq-caption',saveError?'Ошибка сохранения. Сделайте экспорт.':'Изменения сохраняются в этом браузере. В JSON только раскладка и название.'));
  const bottom=div('rq-row');
  if(config.active<4)bottom.append(button('Сбросить шаблон',()=>{
    if(confirm('Вернуть исходные настройки этого шаблона?')){config.spaces[config.active]=preset(config.active);commit('reset')}
  }));
  else bottom.append(button('Удалить копию',()=>{
    if(confirm('Удалить это пространство из браузера?')){config.spaces.splice(config.active,1);config.active=0;commit('remove')}
  }));
  panel.append(bottom);panel.scrollTop=prev;
}
function paint(){refreshBar();layout();drawExtra();editor()}
function commit(action,block,details){if(!onDash()){sync();return}paint();persist(action,block,details)}
function unmount(){
  exposure.clear();
  if(!container)return;
  for(const k of actionIds)disposeSection(k);
  clearContext();container.scrollTop=0;container.style.removeProperty('--rq-cover');
  container.classList.remove('rq-on-workday','rq-edit-workday','rq-small-workday');
  for(const [id,n] of nodes){
    if(!native[id]){n.remove();continue}
    clearFlags(n);
  }
  if(routeNav)clearFlags(routeNav);
  routeNav=null;
  bar?.remove();panel?.remove();nodes.clear();container=null;editing=false;drag='';clearTarget();
}
function disable(){
  config.enabled=false;unmount();persist('native');sync()
}
// The native sidebar overlays the page at some narrow widths. Leave it usable.
function fitSidebar(){
  if(!container)return;
  const sidebar=q(document,'.app__wrapper > .sidebar_is-open');
  const overlap=sidebar?Math.max(0,Math.ceil(sidebar.getBoundingClientRect().right-container.getBoundingClientRect().left)):0;
  if(container.style.getPropertyValue('--rq-cover')!==overlap+'px')container.style.setProperty('--rq-cover',overlap+'px');
}
function mount(root){
  container=root;root.classList.add('rq-on-workday');fitSidebar();
  bar=div('rq-ui rq-bar');bar.dataset.rqVersion=VERSION;root.append(bar);
  panel=div('rq-ui');panel.id='rqwd-panel';panel.setAttribute('aria-label','Настройки рабочего дня');panel.setAttribute('role','region');document.body.append(panel);
  for(const [id,label] of Object.entries(extra)){
    const n=div('rq-ui rq-tile rq-'+id);n.append(div('rq-heading',label),div('rq-inner'));
    nodes.set(id,n);root.append(n);
  }
  paint();hit('open');
}
// The short company URL may open the import form. Keep it intact and offer
// an explicit way to the same company's dashboard when the native menu has one.
function entry(r,root){
  let target='';
  if(!mock&&!root&&r.entry&&config.enabled){
    const link=qa(document,'.app__wrapper a[href]').find(a=>a.origin===location.origin&&!a.username&&!a.password&&a.pathname===base+'dashboard');
    if(link)target=new URL(base+'dashboard',location.origin).href;
  }
  if(!target){entryLink?.remove();entryLink=null;return}
  if(!entryLink?.isConnected){
    entryLink=el('a','rq-ui','Мой рабочий день ↗');
    entryLink.id='rqwd-entry';entryLink.rel='noopener noreferrer';entryLink.target='_blank';
    entryLink.title='Открыть дашборд этой компании в новой вкладке';
    document.body.append(entryLink);
  }
  if(entryLink.href!==target)entryLink.href=target;
}
function changeCompany(r){
  revision++;ready=false;confirmedLayout=null;
  if(!r)globalThis.RQTheme?.setActive(false);
  unmount();launcher?.remove();entryLink?.remove();entryLink=null;
  document.getElementById('rqwd-note')?.remove();
  company=r?.company||'';base=r?.base||'';config=init();saveError=false;
  key=mock?'rq.workday.demo.v1':company?keyFor(company):'';
  readConsent();
  if(key)loadStored();
}
function sync(){
  const r=route();
  if(!inScope(r)){
    if(r||company)changeCompany(r);
    return;
  }
  if(!ready)return;
  globalThis.RQTheme?.setActive(config.enabled);
  const root=onDash()?q(document,'.dashboard__container'):null;
  if(!root||root!==container||!config.enabled)unmount();
  entry(r,root);
  if(!root){launcher?.remove();document.getElementById('rqwd-note')?.remove();return}
  if(!config.enabled){
    if(!launcher?.isConnected){
      launcher=button('Мой рабочий день',()=>{if(!onDash())return;config.enabled=true;persist();sync()},'rq-ui rq-primary');
      launcher.id='rqwd-launch';document.body.append(launcher)
    }
    return;
  }
  launcher?.remove();
  if(!container){root.scrollTop=0;mount(root);lastHref=location.href;return}
  // A SPA render may drop only part of the injected UI. Reattach our own nodes, never clone React nodes.
  fitSidebar();
  let repair=!root.classList.contains('rq-on-workday');
  if(repair)root.classList.add('rq-on-workday');
  if(bar.parentElement!==root){root.append(bar);repair=true}
  if(!q(bar,'select'))repair=true;
  if(panel.parentElement!==document.body){document.body.append(panel);repair=true}
  if(editing&&!q(panel,'.rq-field'))repair=true;
  for(const [id,label] of Object.entries(extra)){
    const card=nodes.get(id);
    if(card.parentElement!==root){root.append(card);repair=true}
    if(!q(card,':scope > .rq-inner')||!q(card,':scope > .rq-heading')){
      card.replaceChildren(div('rq-heading',label),div('rq-inner'));repair=true;
    }
  }
  if(lastHref!==location.href){lastHref=location.href;clearContext();repair=true}
  if(repair){paint();return}
  if(daily&&daily.day!==reportDay())drawDay();
  if(sections.has('trips')&&sections.get('trips').url!==sectionURL('trips'))renderSections();
  for(const item of sections.values()){
    if(!item.host.isConnected||item.frame&&!item.frame.isConnected){
      if(item.frame&&!item.frame.isConnected)item.host.remove();
      renderSections();drawDay();break
    }
  }
  if(q(container,navSelector)!==routeNav||
     Object.keys(native).some(k=>(q(container,':scope > .dashboard__dashboard-'+native[k][1])||undefined)!==nodes.get(k)))layout();
  drawLive()
}
function applyStored(value){
  const next=value?checked(value):init();
  if(JSON.stringify(next)===JSON.stringify(checked(config)))return;
  const changed=next.active!==config.active;
  config=next;
  if(changed)editing=false;
  const old=container;
  sync();
  if(container&&container===old)paint();
  if(container&&changed)container.scrollTop=0;
}
function acceptStored(raw){
  confirmedLayout=null;
  if(raw&&analytics){
    const stored=checked(raw);
    if(stored.enabled)confirmedLayout=JSON.stringify(analytics.layout(stored.spaces[stored.active]));
  }
  if(!ready){
    config=raw?checked(raw):init();ready=true;sync();
  }else applyStored(raw);
}
async function loadStored(){
  if(!key||!inScope())return;
  const stamp=++revision,readKey=key;
  try{
    const raw=mock?JSON.parse(localStorage.getItem(readKey)):(await chrome.storage.local.get(readKey))[readKey];
    if(globalThis.document&&stamp===revision&&inScope())acceptStored(raw);
  }catch{
    if(!globalThis.document||stamp!==revision||!inScope())return;
    if(!ready){config=init();ready=true;sync()}
    if(!mock)notice('Не удалось прочитать раскладки. Проверьте локальные настройки.');
  }
}
if(!mock){
  const changes=globalThis.chrome?.storage?.onChanged;
  changes?.addListener((delta,area)=>{
    if(area!=='local'||!key||!inScope())return;
    if(Object.hasOwn(delta,'rq.metrics.'+company)){
      consentEpoch++;consent(delta['rq.metrics.'+company].newValue);
    }
    if(!Object.hasOwn(delta,key))return;
    revision++;
    try{acceptStored(delta[key].newValue)}catch{notice('Не удалось применить сохранённую раскладку')}
  });
  // Only return a numeric company ID to our own popup, never the URL or page content.
  globalThis.chrome?.runtime?.onMessage?.addListener((msg,sender,reply)=>{
    if(msg?.type!=='rq-workday-scope'||sender.id!==chrome.runtime.id)return;
    reply({company:companyAt(location.pathname)});
  });
  window.addEventListener('focus',()=>{sync();if(ready)loadStored()});
  if(!changes?.addListener)setInterval(()=>{if(!document.hidden&&onDash())loadStored()},2000);
}
// Only actual interactions with known native controls. Never read field values or iframe content.
document.addEventListener('click',e=>{
  if(!optIn||!e.isTrusted||editing||!container||!config.enabled)return;
  const node=e.target.closest?.('[data-rqw],[data-rq-nav]');
  if(!node||!e.target.closest('button,a,input,select,[role=button],[role=combobox],tr,[role=row]'))return;
  if(node===routeNav){
    if(space().visible.includes('routes'))hit('route_filter','routes');
    return;
  }
  const id=node.dataset.rqw;
  if(Object.hasOwn(native,id)&&nodes.get(id)===node&&space().visible.includes(id))hit(id==='routes'?'route_table':'interact',id);
},true);
window.addEventListener('resize',fitSidebar);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&editing){editing=false;paint()}});
window.addEventListener('popstate',sync);
window.navigation?.addEventListener('currententrychange',sync);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync();checkExposure()});
setInterval(()=>{if(!document.hidden||!inScope())sync();if(optIn)checkExposure()},1000);
sync();
})();
