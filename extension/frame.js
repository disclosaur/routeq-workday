'use strict';
// This page runs in an opaque sandbox. No Chrome APIs, storage or page bridge.
(()=>{
  if(window.parent===window||globalThis.chrome?.runtime?.id||!window.credentialless)return;
  const id=0;
  if(!id)return;
  const code=location.hash.slice(1);
  if(!/^C[1-9][0-9]{0,19}$/.test(code))return;
  const company=code.slice(1);
  const base='https://yandex.ru/courier/companies/'+company;
  // In this sandbox only, prevent ambient credentials on every supported
  // transport. CSP denies image fallbacks and all other destination paths.
  const allowed='https://mc.yandex.ru/watch/'+id;
  let expected='',expectedParams=null,acceptResult;
  // tag.js echoes settings.hittoken from this counter's initial response.
  // Never read this value from the cabinet, persist it, or copy it to events.
  const keys=new Set(['hittoken','wmode','page-url','page-ref','charset','site-info','uah','browser-info','t','nohit']);
  let initialized=false;
  function target(raw){
    const u=new URL(raw);
    if(u.origin+u.pathname!==allowed||u.username||u.password||u.hash)return false;
    const dest=u.searchParams.get('page-url'),ref=u.searchParams.get('page-ref');
    if(ref&&ref!==base)return false;
    if([...u.searchParams.keys()].some(k=>!keys.has(k)||u.searchParams.getAll(k).length!==1))return false;
    if(dest===base){
      if(initialized||u.searchParams.has('hittoken')||!u.searchParams.has('nohit')||u.searchParams.has('site-info'))return false;
      initialized=true;
    }else{
      if(!expected||dest!==expected||u.searchParams.has('nohit')||!expectedParams)return false;
      let sent;
      try{sent=JSON.parse(u.searchParams.get('site-info'))}catch{return false}
      if(!sent||Object.keys(sent).length!==Object.keys(expectedParams).length||
         !Object.entries(expectedParams).every(([key,value])=>sent[key]===value))return false;
      expectedParams=null;
    }
    return !/chrome-extension:|localhost|127\.0\.0\.1|\/depots\/|\/routes\//i.test([...u.searchParams.values()].join(' '));
  }
  function finish(raw,status){
    if(acceptResult&&expected&&new URL(raw).searchParams.get('page-url')===expected){
      const respond=acceptResult;
      acceptResult=null;expected='';
      respond(status>=200&&status<300?'http-ok':'http-error');
    }
  }
  // The endpoint may redirect from /watch/<id> to /watch/<id>/1.
  // CSP limits connections to mc.yandex.ru. Never attach credentials.
  function finalStatus(url,status){
    if(!url)return 0;
    const u=new URL(url);
    return [allowed,allowed+'/1'].includes(u.origin+u.pathname)?status:0;
  }
  const network=window.fetch.bind(window);
  window.fetch=(input,init)=> {
    const raw=input instanceof Request?input.url:input;
    const method=init?.method||(input instanceof Request?input.method:'GET');
    if(method!=='GET'||init?.body||!target(raw))return Promise.reject(new TypeError());
    return network(raw,{method:'GET',cache:'no-store',credentials:'omit',redirect:'follow',referrerPolicy:'no-referrer'})
      .then(reply=>{finish(raw,finalStatus(reply.url,reply.status));return reply},error=>{finish(raw,0);throw error});
  };
  // Only the pinned tag's fetch transport is allowed. No duplicate retries
  // through credentialed XHR, images or sendBeacon when delivery fails.
  XMLHttpRequest.prototype.open=()=>{throw new TypeError()};
  Object.defineProperty(navigator,'sendBeacon',{value:()=>false});
  // Only the channel created by this document receives events. A page
  // loaded later in the same frame cannot inherit the message port.
  const channel=new MessageChannel();
  channel.port1.onmessage=({data,ports})=>{
    if(data?.event?.pilot!==code||ports.length!==1)return;
    const port=ports[0], e=data.event;
    const url=new URL('/workday/'+e.pilot+'/'+e.action+'/'+(e.block||'_'),'https://yandex.ru');
    url.searchParams.set('installation',e.installation);
    const params={...e,company_id:company};
    if(e.layout){
      url.searchParams.set('layout',e.layout.map(([id])=>id).join('.'));
      url.searchParams.set('sizes',e.layout.map(([,w,h])=>w+'_'+h).join('.'));
      params.layout=e.layout.map(row=>row.join('_')).join('.');
    }
    if(acceptResult)return port.postMessage('busy');
    expected=url.href;expectedParams={...params};acceptResult=status=>port.postMessage(status);
    ym(id,'hit',expected,{referer:base,params});
  };
  const script=document.createElement('script');
  // The builder pins a byte-for-byte copy of the audited public script.
  script.src='tag.js';
  script.onerror=()=>parent.postMessage('tag-error','*');
  script.onload=()=>{
    ym(id,'init',{url:base,referrer:base,referer:base,defer:true,webvisor:false,
      clickmap:false,trackLinks:false,accurateTrackBounce:false,trackHash:false,
      sendTitle:false,ecommerce:false,disableYtm:true});
    parent.postMessage('tag-ready','*',[channel.port2]);
  };
  window.ym=function(){(ym.a=ym.a||[]).push(arguments)};
  ym.l=Date.now();
  document.head.append(script);
})();
