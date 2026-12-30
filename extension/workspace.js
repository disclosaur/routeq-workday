(()=>{
'use strict';
const VERSION='0.10.15';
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
function localToday(){
  const d=new Date(),pad=n=>String(n).padStart(2,'0');
  return [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
}
const reportDay=()=>safeDate()||localToday();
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
function validDay(v){
  if(!/^\d{4}-\d\d-\d\d$/.test(v||'')||v.startsWith('0000'))return '';
  const d=new Date(v+'T00:00:00Z');
  return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v?v:'';
}
const safeDate=()=>mock?'2026-12-23':validDay(new URL(location.href).searchParams.get('date'));
const currentDay=()=>safeDate()?safeDate().split('-').reverse().join('.'):'Дата кабинета';
const number=n=>{const v=text(n).replace(/\s/g,'');return /^\d+$/.test(v)?Number(v):null};
let noteTimer;
function notice(message){
  let toast=document.getElementById('rqwd-note');
  if(!toast){toast=div('rq-ui');toast.id='rqwd-note';toast.setAttribute('role','status');document.body.append(toast)}
  toast.textContent=message;clearTimeout(noteTimer);noteTimer=setTimeout(()=>toast.remove(),3800);
}
const pendingSaves=new Set();
// A storage notification invalidates old reads, not the result of our last write.
let writeRevision=0;
async function persist(action,block,details){
  if(!onDash())return;
  revision++;
  const stamp=++writeRevision,owner=company,initial=optIn;
  const snapshot=action&&initial?JSON.stringify(analytics.layout(space())):'';
  try{
    if(mock)localStorage.setItem(key,JSON.stringify(config));
    else{
      const saving=chrome.storage.local.set({[key]:checked(config)});
      pendingSaves.add(saving);
      try{await saving}finally{pendingSaves.delete(saving)}
    }
    if(stamp===writeRevision)saveError=false;
    if(action&&initial&&initial===optIn&&owner===company&&snapshot===JSON.stringify(analytics.layout(space())))
      hit(action,block,details);
  }catch{if(stamp!==writeRevision)return;saveError=true;notice('Браузер не сохранил настройки. Экспортируйте раскладку в JSON.')}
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
    item.expanded=true;item.start?.();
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
  item.unwatchMap?.();item.dispose?.();
  item.collapse?.(false);
  if(item.onEscape)document.removeEventListener('keydown',item.onEscape);
  clearTimeout(item.timer);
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
// The cabinet owns filters, viewport and drafts in its standalone map. Reclaim
// only an untouched map at the original URL, never a form or an opened card.
function watchIdleMap(item,doc,current){
  if(item.mapUsed||item.unwatchMap||doc.URL!==item.url)return;
  const {frame,host}=item;
  const events=['pointerdown','wheel','keydown','input','change','click','focusin'];
  const pin=()=>{item.mapUsed=true;item.unwatchMap?.()};
  const lifetime=globalThis.RQWorkday.mapLifetime(host,current,()=>{
    if(item.frame!==frame||!frame.isConnected||item.expanded||document.activeElement===frame||
       frame.contentDocument!==doc||doc.URL!==item.url||doc.querySelector('[role="dialog"],dialog[open],.ui-modal'))return pin();
    item.unwatchMap();
    clearTimeout(item.timer);
    frame.onload=frame.onerror=null;
    item.frame=null;frame.remove();
    // Require a visible block or explicit click before resuming. Otherwise a
    // parked frame just outside the viewport would reload on every timeout.
    sectionLoads.add('map',item,true);
  },()=>{});
  item.unwatchMap=()=>{
    lifetime.stop();
    document.removeEventListener('visibilitychange',lifetime.visibility);
    for(const event of events)doc.removeEventListener(event,pin,true);
    item.unwatchMap=null;
  };
  for(const event of events)doc.addEventListener(event,pin,{capture:true,passive:true});
  document.addEventListener('visibilitychange',lifetime.visibility);
  lifetime.setActive(true);
}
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
    if(item.frame!==frame)return;
    clearTimeout(item.timer);item.unwatchMap?.();item.release();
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
    if(item.frame!==frame)return;
    clearTimeout(item.timer);
    if(!current())return item.release();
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
            item.release();finishSection();message.remove();frame.classList.add('rq-loaded');
            if(k==='map')watchIdleMap(item,doc,current);
            return;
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
// Limit starts, never evict a running form. One slot stays free for visible work
// when only off-screen preloads are waiting. Observers belong to this dashboard.
function sectionQueue(root){
  const pending=new Map(),loading=new Set();
  let tick,restore,pressure,slow=false,sequence=0;
  function refresh(){
    if(!tick&&pending.size&&!document.hidden)tick=setTimeout(drain,0);
  }
  function observe(field,options){
    if(!window.IntersectionObserver)return;
    return new IntersectionObserver(entries=>{
      for(const entry of entries){
        const item=pending.get(entry.target);
        if(item)item[field]=entry.isIntersecting;
      }
      refresh();
    },options);
  }
  const visible=observe('visible',{root});
  const nearby=observe('near',{root,rootMargin:'160px 0px'});
  if(window.PerformanceObserver?.supportedEntryTypes?.includes('longtask')){
    pressure=new PerformanceObserver(list=>{
      if(!pending.size||!list.getEntries().some(entry=>entry.duration>=120))return;
      slow=true;
      clearTimeout(restore);
      restore=setTimeout(()=>{slow=false;refresh()},3000);
    });
    pressure.observe({type:'longtask'});
  }
  function remove(item){
    pending.delete(item.host);
    visible?.unobserve(item.host);nearby?.unobserve(item.host);
    item.start=null;
  }
  function drain(){
    clearTimeout(tick);tick=null;
    if(document.hidden||root!==container||!root.isConnected||!onDash())return;
    const ranked=[...pending.values()].filter(i=>i.requested||i.visible||i.near)
      .sort((a,b)=>b.requested-a.requested||Number(b.visible)-Number(a.visible));
    for(const item of ranked){
      if(loading.size>=(slow&&!item.requested?1:2))break;
      if(!item.requested&&!item.visible&&(slow||loading.size))break;
      const k=item.section;
      if(!item.host.isConnected||sections.get(k)!==item||!space().visible.includes(sectionId(k))||
         item.layout!==config.active||item.url!==sectionURL(k))continue;
      remove(item);
      loading.add(item);
      item.host.replaceChildren();
      item.host.classList.remove('rq-pending');
      embedSection(k,item);
    }
  }
  function add(k,item,resuming=false){
    item.section=k;item.requested=0;item.visible=!visible;item.near=false;
    pending.set(item.host,item);
    const load=button(resuming?'Вернуть карту':'Загрузить блок',()=>item.start?.(),'rq-blue');
    item.start=()=>{
      if(!pending.has(item.host))return;
      item.requested=++sequence;
      drain();
      if(item.start)load.textContent='В очереди на загрузку…';
    };
    item.release=()=>{if(loading.delete(item))refresh()};
    item.dispose=()=>{remove(item);item.release()};
    item.host.classList.add('rq-pending');
    item.host.append(load);
    if(!visible)return drain();
    visible.observe(item.host);
    if(!resuming)nearby.observe(item.host);
  }
  function close(){
    clearTimeout(tick);clearTimeout(restore);
    visible?.disconnect();nearby?.disconnect();pressure?.disconnect();
    pending.clear();loading.clear();
  }
  return {add,refresh,close};
}
let sectionLoads;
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
  sectionLoads??=sectionQueue(container);
  sectionLoads.add(k,item);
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
    const caption=tall?'Уменьшить':'Увеличить';
    if(item.size.textContent!==caption)item.size.textContent=caption;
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
  if(nav)node.toggleAttribute('data-rq-nav',true);
  else if(node.dataset.rqw!==id)node.dataset.rqw=id;
  if(node.dataset.rqSpan!==String(width(id)))node.dataset.rqSpan=String(width(id));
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
const fractions={4:'⅓',6:'½',8:'⅔',12:'1'};
const grips=new Map();
function updateGrip(part,id,show){
  let handle=grips.get(id);
  const existing=q(part,':scope > .rq-grip');
  // A cloned native wrapper may contain a copy without any handlers.
  if(existing&&(!show||existing!==handle))existing.remove();
  if(!show)return;
  if(!handle){
    handle=div('rq-ui rq-grip');
    const d=div('rq-move','⠿  '+title(id));arm(d,id);
    handle.append(d,button('',()=>changeWidth(id),'rq-icon','Ширина · '+title(id)),
      button('×',()=>toggle(id),'rq-icon','Скрыть · '+title(id)));
    grips.set(id,handle);
  }
  const size=handle.children[1],label=fractions[width(id)];
  if(size.textContent!==label)size.textContent=label;
  if(handle.parentElement!==part)part.append(handle);
}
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
      updateGrip(part,id,editing&&space().visible.includes(id)&&part===(header||n));
    }
  }
  placeCards();
}
let toolbar;
// The native date block can be hidden in any layout. Keep the URL as the
// source of truth and let the host load all dashboard data for the new day.
function dateControls(group){
  group.setAttribute('role','group');group.setAttribute('aria-label','День мониторинга');
  const field=el('input','rq-monitor-date');
  field.type='date';field.required=true;field.max='9999-12-31';
  field.setAttribute('aria-label','Дата мониторинга');
  field.title='Выберите дату в календаре или введите её и нажмите Enter';
  let switching=false,typing=false,tabbing=false;
  async function go(day){
    if(!onDash()||!config.enabled||!field.isConnected||toolbar?.field!==field)return;
    const current=context();
    field.value=reportDay();
    if(switching||!validDay(day)||day===field.value)return;
    switching=true;
    try{
      while(pendingSaves.size&&current())await Promise.allSettled([...pendingSaves]);
      if(!current()||toolbar?.field!==field||!field.isConnected)return;
      const warnings=[];
      if(saveError)warnings.push('Раскладка не сохранилась.');
      if(sections.get('create')?.frame?.isConnected)warnings.push('Открыто новое планирование. Несохранённые данные формы могут потеряться.');
      if(warnings.length&&!confirm(warnings.join(' ')+' Сменить день?'))return;
      const target=new URL(location.href);
      target.searchParams.set('date',day);
      location.assign(target.href);
    }finally{switching=false}
  }
  function step(delta){
    const day=new Date(reportDay()+'T00:00:00Z');
    day.setUTCDate(day.getUTCDate()+delta);
    go(day.toISOString().split('T')[0]);
  }
  // Chromium fires change for each digit in a populated date. Wait for a
  // keyboard commit, but apply selections from the calendar immediately.
  field.onkeydown=e=>{
    // Tab can switch between date segments without leaving the field.
    tabbing=e.key==='Tab';
    if(e.key==='Escape'){
      typing=false;field.value=reportDay();
    }else if(e.key==='Enter'){
      e.preventDefault();typing=false;go(field.value);
    }else if((e.altKey&&e.key==='ArrowDown')||e.key===' '||e.key==='F4'){
      typing=false;
    }else if(/^([0-9]|ArrowUp|ArrowDown|Backspace|Delete)$/.test(e.key))typing=true;
  };
  field.onkeyup=()=>{tabbing=false};
  field.onpointerdown=()=>{typing=false};
  field.onchange=()=>{if(!typing)go(field.value)};
  field.onblur=e=>{
    if(!typing)return;
    typing=false;
    if(!tabbing&&group.contains(e.relatedTarget))field.value=reportDay();
    else go(field.value);
  };
  group.append(button('‹',()=>step(-1),'rq-step','Предыдущий день'),field,
    button('›',()=>step(1),'rq-step','Следующий день'),
    button('Сегодня',()=>go(localToday()),'rq-today','Перейти на сегодня'));
  return field;
}
function refreshBar(){
  if(!toolbar||!bar.contains(toolbar.select)||!bar.contains(toolbar.edit)||!bar.contains(toolbar.sub)||!mock&&!bar.contains(toolbar.field)){
    const name=div('rq-brand'),copy=div('rq-brandcopy'),sub=div('rq-sub');
    const label=div('rq-brandtext','Мой рабочий день');
    label.setAttribute('role','heading');label.setAttribute('aria-level','1');
    copy.append(label,sub);name.append(copy);
    const setup=div('rq-row');
    const select=choose([],config.active,v=>{
      if(!onDash()||!select.isConnected)return sync();
      config.active=Number(v);commit('switch');container.scrollTop=0;
    },'Рабочее пространство');
    setup.append(select);
    if(globalThis.RQTheme)setup.append(RQTheme.picker());
    const edit=button('',()=>{editing=!editing;if(editing)hit('edit');paint()},'rq-primary');
    setup.append(edit,button('Штатный вид',disable,'rq-quiet'));
    bar.replaceChildren(name,setup);
    toolbar={select,edit,sub,field:mock?null:dateControls(sub)};
  }
  const {select,edit,sub,field}=toolbar;
  const day=reportDay();
  if(toolbar.day!==day){
    toolbar.day=day;
    if(field)field.value=day;
    else sub.textContent='Демо · '+new Date(day+'T12:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'});
  }
  const label=editing?'Готово':'Настроить';
  if(edit.textContent!==label)edit.textContent=label;
  if(select.length!==config.spaces.length)select.length=config.spaces.length;
  config.spaces.forEach((s,i)=>{
    const option=select.options[i];
    if(option.value!==String(i))option.value=String(i);
    if(option.textContent!==s.name)option.textContent=s.name;
  });
  if(select.selectedIndex!==config.active)select.selectedIndex=config.active;
}
// Listen only to the dashboard's direct children and the three native data
// sources. Never observe the route table, our result cards or embedded pages.
const liveSource='.dashboard__dashboard-title,.dashboard__dashboard-orders,.dashboard__dashboard-count';
let liveObserver,liveFrame=0,liveDirty=true,liveRebind=true,liveReadAt=0;
function markLive(records){
  for(const record of records){
    if(record.target===container){
      if(![...record.addedNodes,...record.removedNodes].some(n=>n.matches?.(liveSource)))continue;
      liveRebind=true;
    }else{
      const target=record.target.nodeType===1?record.target:record.target.parentElement;
      if(target?.closest('.rq-grip'))continue;
      if(record.type==='childList'&&[...record.addedNodes,...record.removedNodes].every(n=>n.matches?.('.rq-grip')))continue;
    }
    liveDirty=true;
  }
}
function stopLive(){
  liveObserver?.disconnect();liveObserver=null;
  if(liveFrame)cancelAnimationFrame(liveFrame);
  liveFrame=0;liveRebind=liveDirty=true;
}
function bindLive(){
  liveObserver?.disconnect();
  liveObserver=new MutationObserver(records=>{
    markLive(records);
    if(!liveDirty||liveFrame||document.hidden)return;
    liveFrame=requestAnimationFrame(()=>{
      liveFrame=0;
      if(container?.isConnected&&onDash()&&config.enabled)refreshLive();
    });
  });
  liveObserver.observe(container,{childList:true});
  for(const source of container.children){
    if(source.matches(liveSource))liveObserver.observe(source,{
      childList:true,subtree:true,characterData:true,attributeFilter:['class','href']
    });
  }
  liveRebind=false;
}
function refreshLive(){
  if(!container)return;
  if(liveObserver)markLive(liveObserver.takeRecords());
  if(document.hidden||!space().visible.some(id=>id==='pulse'||id==='risks')){
    if(liveObserver)stopLive();
    return;
  }
  const now=Date.now(),fallback=now-liveReadAt>=30000;
  if(liveRebind||fallback)bindLive();
  const pulse=q(nodes.get('pulse'),'.rq-inner'),risks=q(nodes.get('risks'),'.rq-inner');
  if(!pulse||!risks)return; // A partial SPA remount will be repaired by sync().
  const force=!pulse.firstElementChild||!risks.firstElementChild;
  if(!liveDirty&&!fallback&&!force&&lastData)return;
  liveReadAt=now;liveDirty=false;
  drawLive(force);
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
function drawDay(keep=false){
  if(!container)return;
  const fast=space().visible.includes('fast')&&space().actions.includes('history');
  const owner=fast?nodes.get('fast'):space().visible.includes('section-history')?nodes.get('section-history'):null;
  const inner=q(owner,'.rq-inner');
  const anchor=fast?q(inner,'[aria-controls="rqwd-section-history"]'):q(inner,'.rq-section-controls');
  const previous=q(container,'.rq-day-toggle'),focused=previous===document.activeElement||q(container,'.rq-day')?.contains(document.activeElement);
  if(keep&&anchor&&previous&&previous.parentElement===(fast?anchor.parentElement:anchor)&&
     (!daily||daily.layout===config.active&&daily.day===reportDay())&&
     previous.getAttribute('aria-expanded')===String(!!daily)&&!!daily===!!q(container,'.rq-day'))return;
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
// Keep unchanged buttons (including keyboard focus) and the open history summary.
function refreshShortcuts(owner,keys){
  const inner=q(nodes.get(owner),'.rq-inner');
  const current=new Map(qa(inner,'.rq-short').map(n=>[n.getAttribute('aria-controls'),n]));
  let cursor=inner.firstElementChild;
  for(const k of keys){
    const id=sectionId(k),key='rqwd-'+id;
    const control=current.get(key);
    let item=control;
    if(control){
      current.delete(key);
      const active=space().visible.includes(id);
      if(control.getAttribute('aria-pressed')!==String(active)){
        control.setAttribute('aria-pressed',String(active));
        control.title=(active?'Перейти к блоку «':'Добавить на экран «')+actions[k][0]+'»';
      }
      if(k==='history')item=control.parentElement;
    }else{
      item=shortcut(k,owner);
      if(k==='history'){
        const group=div('rq-history-actions');group.append(item);item=group;
      }
    }
    if(item!==cursor)inner.insertBefore(item,cursor);
    cursor=item.nextElementSibling;
  }
  for(const item of current.values())(item.closest('.rq-history-actions')||item).remove();
}
function drawExtra(){
  refreshShortcuts('fast',space().actions);
  refreshShortcuts('reports',['plan','quality','charts','analytics']);
  refreshLive();renderSections();drawDay(true);
}
function exportLayout(){
  const blob=new Blob([JSON.stringify({version:config.version,active:0,enabled:true,spaces:[space()]},null,2)],{type:'application/json'});
  const a=el('a');a.href=URL.createObjectURL(blob);a.download='routeq-workday-layout.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
}
function addSpace(data,action='copy'){
  if(!onDash()||!panel?.isConnected)return sync();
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
let editUI;
function buildEditor(){
  const head=div('rq-row rq-spread');head.append(div('rq-heading','Настройка · '+VERSION),button('Готово',()=>{editing=false;paint()},'rq-primary'));
  const name=el('input','rq-field');name.maxLength=42;name.setAttribute('aria-label','Название пространства');
  name.oninput=()=>{if(name.value.trim()){space().name=name.value.trim();refreshBar();persist()}};
  name.onblur=()=>name.value=space().name;
  panel.replaceChildren(head,name);
  const management=div('rq-row');
  management.append(button('Дублировать',()=>addSpace({...JSON.parse(JSON.stringify(space())),name:space().name.slice(0,32)+' · копия'})),
    button('Экспорт',exportLayout),button('Импорт',()=>file.click()));
  const file=el('input');file.type='file';file.accept='.json';file.hidden=true;
  file.onchange=()=>{importLayout(file.files[0]);file.value=''};
  const counter=div('rq-label');
  const help=div('rq-caption','Меняйте порядок за ⠿ или стрелками. Дробь задаёт ширину. Разделы загружаются при приближении к ним или по нажатию.');
  panel.append(management,file,counter,help);
  const rows=new Map();
  // Handlers must follow replacements from storage, resets and reordered rows.
  for(const id of space().order){
    const row=div('rq-option');
    const grip=div('rq-dots','⠿');arm(grip,id);dropInto(row,id);
    const step=delta=>{const list=space().order;move(id,list[list.indexOf(id)+delta],delta<0?'up':'down')};
    const up=button('↑',()=>step(-1),'rq-icon','Выше · '+title(id));
    const down=button('↓',()=>step(1),'rq-icon','Ниже · '+title(id));
    const pick=checkbox(title(id),false,()=>toggle(id)),box=q(pick,'input');
    if(id.startsWith('section-'))box.setAttribute('aria-label','Блок · '+title(id));
    const size=choose(Object.entries(fractions),width(id),v=>{space().widths[id]=+v;commit('resize',id)},'Ширина · '+title(id));
    row.append(grip,pick,size,up,down);
    panel.append(row);rows.set(id,{row,box,size,up,down});
  }
  const opts=div('rq-row rq-spread');
  const height=choose([340,460,640,840].map(n=>[n,n+' px']),space().height,n=>{space().height=+n;commit('resize','routes')},'Высота таблицы');
  opts.append(div('rq-caption','Высота таблицы'),height);
  const compact=checkbox('Компактные отступы',false,v=>{space().compact=v;commit()});
  panel.append(opts,compact,div('rq-label','Кнопки быстрых действий'));
  panel.append(div('rq-caption','Кнопка добавляет раздел в раскладку или прокручивает к нему экран.'));
  const list=div('rq-options'),checks=new Map();
  for(const k of actionIds){
    const pick=checkbox(actions[k][0],false,on=>{
      const s=space(),selected=on?[...s.actions,k]:s.actions.filter(id=>id!==k);
      if(selected.length)s.actions=selected;else notice('Оставьте хотя бы одно действие');
      if(on&&!s.visible.includes('fast'))s.visible.push('fast');
      commit();
    });
    list.append(pick);checks.set(k,q(pick,'input'));
  }
  const status=div('rq-caption'),bottom=div('rq-row');
  panel.append(list,status,bottom);
  const reset=button('Сбросить шаблон',()=>{
    if(confirm('Вернуть исходные настройки этого шаблона?')){config.spaces[config.active]=preset(config.active);commit('reset')}
  });
  const remove=button('Удалить копию',()=>{
    if(confirm('Удалить это пространство из браузера?')){config.spaces.splice(config.active,1);config.active=0;commit('remove')}
  });
  return {name,counter,help,rows,height,compact:q(compact,'input'),checks,status,bottom,reset,remove};
}
function editor(){
  panel.hidden=!editing;
  if(!editing){if(editUI){panel.replaceChildren();editUI=null}return}
  const prev=panel.scrollTop,s=space(),focus=document.activeElement;
  if(!editUI||!panel.contains(editUI.name))editUI=buildEditor();
  const ui=editUI;
  if(ui.active!==config.active||focus!==ui.name||ui.name.value.trim()!==s.name)ui.name.value=s.name;
  ui.active=config.active;
  const count='Блоки · '+s.visible.length+' из '+all.length;
  if(ui.counter.textContent!==count)ui.counter.textContent=count;
  let cursor=ui.help.nextElementSibling;
  s.order.forEach((id,idx)=>{
    const {row,box,size,up,down}=ui.rows.get(id);
    if(cursor!==row)panel.insertBefore(row,cursor);
    cursor=row.nextElementSibling;
    const visible=s.visible.includes(id);
    if(box.checked!==visible)box.checked=visible;
    if(size.value!==String(width(id)))size.value=String(width(id));
    if(up.disabled!==(idx===0))up.disabled=idx===0;
    if(down.disabled!==(idx===s.order.length-1))down.disabled=idx===s.order.length-1;
  });
  if(ui.height.value!==String(s.height))ui.height.value=String(s.height);
  ui.compact.checked=s.compact;
  for(const [k,box] of ui.checks)box.checked=s.actions.includes(k);
  const message=saveError?'Ошибка сохранения. Сделайте экспорт.':'Изменения сохраняются в этом браузере. В JSON только раскладка и название.';
  if(ui.status.textContent!==message)ui.status.textContent=message;
  const action=config.active<4?ui.reset:ui.remove;
  if(ui.bottom.firstElementChild!==action)ui.bottom.replaceChildren(action);
  if(panel.contains(focus)&&document.activeElement!==focus)focus.focus({preventScroll:true});
  if(panel.scrollTop!==prev)panel.scrollTop=prev;
}
function paint(){refreshBar();layout();drawExtra();editor()}
function commit(action,block,details){if(!onDash()){sync();return}paint();persist(action,block,details)}
function unmount(){
  exposure.clear();
  stopLive();
  if(!container)return;
  for(const k of actionIds)disposeSection(k);
  sectionLoads?.close();sectionLoads=null;
  clearContext();container.scrollTop=0;container.style.removeProperty('--rq-cover');
  container.classList.remove('rq-on-workday','rq-edit-workday','rq-small-workday');
  for(const [id,n] of nodes){
    if(!native[id]){n.remove();continue}
    clearFlags(n);
  }
  if(routeNav)clearFlags(routeNav);
  routeNav=null;grips.clear();toolbar=editUI=null;
  bar?.remove();panel?.remove();bar=panel=null;nodes.clear();container=null;editing=false;drag='';clearTarget();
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
  revision++;writeRevision++;pendingSaves.clear();ready=false;confirmedLayout=null;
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
  if(!mock)globalThis.RQWorkday.planFact?.sync(ready&&inScope(r)&&config.enabled);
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
  if(!q(bar,'select')||!mock&&!bar.contains(toolbar?.field))repair=true;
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
  refreshLive();
}
function applyStored(next){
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
  const stored=raw?checked(raw):init();
  if(raw&&analytics&&stored.enabled)confirmedLayout=JSON.stringify(analytics.layout(stored.spaces[stored.active]));
  if(!ready){
    config=stored;ready=true;sync();
  }else applyStored(stored);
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
document.addEventListener('visibilitychange',()=>{
  if(document.hidden)stopLive();
  else{sync();sectionLoads?.refresh()}
  checkExposure();
});
setInterval(()=>{if(!document.hidden||!inScope())sync();if(optIn)checkExposure()},1000);
sync();
})();
