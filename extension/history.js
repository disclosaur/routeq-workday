(()=>{
'use strict';
// Flat list used by the cabinet for the period export. Keep the opaque continuation
// only in this read. No session material, task contents or identifiers in storage.
function category(tags){
  const has=t=>tags.includes(t);
  if(has('prepare-export-to-monitoring')||has('export-to-yandex-delivery'))return '';
  if(has('partial-export'))return 'Частичный экспорт';
  if(has('export-to-monitoring'))return 'Экспорт в Мониторинг';
  if(has('export-to-internal-system'))return 'Экспорт во внутренние системы';
  if(has('export-via-json'))return 'Экспорт в систему (JSON)';
  if(has('type-ui-original-adjusted'))return 'Корректировка';
  if(has('type-ui-original'))return 'Исходный';
  return 'API';
}
async function historyPages({company,from,to,signal,current,commit,finish,fallback}){
  if(!/^\d+$/.test(company)||signal.aborted||!current())return;
  const start=Date.parse(from),end=Date.parse(to)+1000;
  if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end)return finish('Не удалось проверить дату истории.');
  const seen=new Set(),cursors=new Set();
  const valid=()=>!signal.aborted&&current();
  let cursor='';
  for(let page=0;page<200&&valid();page++){
    const url=new URL('https://courier.yandex.ru/api/logistician-workplace/v1/task-history/companies/'+company+'/fetch-tasks');
    if(cursor)url.searchParams.set('page_token',cursor);
    else{
      url.searchParams.set('created_at_from',from);
      url.searchParams.set('created_at_to',to);
    }
    const controller=new AbortController(),cancel=()=>controller.abort();
    signal.addEventListener('abort',cancel,{once:true});
    const timer=setTimeout(cancel,30000);
    let response,data;
    try{
      response=await fetch(url.href,{method:'GET',mode:'cors',credentials:'include',redirect:'error',
        referrerPolicy:'no-referrer',cache:'no-store',signal:controller.signal});
      if(!valid())return;
      if(response.status===401||response.status===403)return finish('Нет доступа к истории.');
      if(response.status===429)return finish('Достигнут лимит запросов. Повторите позже.');
      if(!response.ok){
        if(!page&&[404,405].includes(response.status))return fallback();
        return finish('Не удалось загрузить страницу истории. Повторите запрос.');
      }
      data=await response.json();
    }catch{
      if(!valid())return;
      if(controller.signal.aborted)return finish('Нет ответа от истории 30 секунд. Повторите запрос.');
      if(!page)return fallback();
      return finish('Загрузка истории прервалась. Повторите запрос.');
    }finally{
      clearTimeout(timer);
      signal.removeEventListener('abort',cancel);
    }
    if(!valid())return;
    if(!Array.isArray(data?.results)||data.company_id!=null&&String(data.company_id)!==company)
      return finish('Не удалось проверить ответ истории.');
    // Commit pages atomically. An overlapping boundary must never count the same task twice.
    const kinds=[];
    for(const row of data.results){
      const key=row?.task_id;
      const at=typeof row?.created_at==='string'?Date.parse(row.created_at):NaN;
      const tags=row?.tags??[];
      if(!(typeof key==='string'&&key.trim()||Number.isSafeInteger(key)&&key>0)||
         !Array.isArray(tags)||tags.some(tag=>typeof tag!=='string')||
         row.company_id!=null&&String(row.company_id)!==company||row.has_children===true||
         !Number.isFinite(at)||at<start||at>=end)
        return finish('Не удалось проверить состав или дату истории.');
      if(seen.has(String(key)))continue;
      seen.add(String(key));
      const kind=category(tags);
      if(kind)kinds.push(kind);
    }
    commit(kinds,seen.size);
    cursor=data.next_page_token;
    if(cursor==null||cursor==='')return finish();
    if(typeof cursor!=='string'||!cursor.trim()||cursors.has(cursor))
      return finish('Не удалось подтвердить следующую страницу истории.');
    cursors.add(cursor);
  }
  if(valid())finish('История содержит больше 200 страниц. Показаны доступные данные.');
}
globalThis.RQWorkday.historyPages=historyPages;
})();
