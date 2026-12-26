'use strict';
// Chromium permits a single offscreen document. Give the tag one company
// for its entire lifetime, including initialization and the service echo.
let opening,closing,owner;
let tail=Promise.resolve();
async function stopTag(company){
  if(!chrome.offscreen||owner&&company!==owner)return;
  if(closing)return closing;
  closing=(async()=>{
    if(opening)await opening.catch(()=>{});
    if(await chrome.offscreen.hasDocument())await chrome.offscreen.closeDocument();
  })().catch(()=>{}).finally(()=>{owner=null;closing=null});
  return closing;
}
function sendTag(event,company,epoch){
  if(!chrome.offscreen||event.pilot!=='C'+company||!RQAnalytics.valid(event))return Promise.resolve(false);
  const task=tail.then(()=>deliver(event,company,epoch));
  tail=task.catch(()=>false);
  return task;
}
async function deliver(event,company,epoch){
  if(closing)await closing;
  if(epoch!==generation.get(company))return false;
  // A restarted service worker cannot assume ownership of an existing document.
  if(owner!==company)await stopTag(owner);
  if(epoch!==generation.get(company))return false;
  if(!await chrome.offscreen.hasDocument()){
    if(epoch!==generation.get(company))return false;
    owner=company;
    opening=chrome.offscreen.createDocument({url:'offscreen.html?company='+company,reasons:['IFRAME_SCRIPTING'],
      justification:'Изолировать счётчик пилота от адреса, cookies и содержимого кабинета.'});
    try{await opening}finally{opening=null}
  }
  if(owner!==company||epoch!==generation.get(company))return false;
  try{
    const ok=await chrome.runtime.sendMessage({type:'rq-send-validated',event});
    if(!ok)await stopTag(company);
    return !!ok;
  }catch{await stopTag(company);return false}
}
