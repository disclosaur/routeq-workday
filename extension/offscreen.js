'use strict';
(()=>{
  const code='C'+new URL(location.href).searchParams.get('company');
  if(!RQAnalytics.pilot(code))return;
  const frame=document.createElement('iframe');
  if(!('credentialless' in frame))return;
  frame.credentialless=true;
  frame.referrerPolicy='no-referrer';
  frame.sandbox='allow-scripts';
  frame.src='frame.html#'+code;
  const initialized=new Promise(resolve=>{
    const finish=port=>{
      clearTimeout(timer);
      window.removeEventListener('message',ready);
      resolve(port);
    };
    function ready({source,origin,data,ports}){
      if(source!==frame.contentWindow||origin!=='null')return;
      if(data==='tag-error')finish(null);
      if(data==='tag-ready'&&ports.length===1)finish(ports[0]);
    }
    const timer=setTimeout(()=>finish(null),5000);
    window.addEventListener('message',ready);
  });
  chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
    if(sender.id!==chrome.runtime.id||sender.tab||sender.url!==chrome.runtime.getURL('worker.js')||
        msg?.type!=='rq-send-validated'||!RQAnalytics.valid(msg.event)||msg.event.pilot!==code)return;
    initialized.then(channel=>{
      if(!channel)return reply(false);
      const {port1,port2}=new MessageChannel();
      const finish=ok=>{clearTimeout(timer);port1.close();reply(ok)};
      const timer=setTimeout(()=>finish(false),4000);
      port1.onmessage=e=>finish(e.data==='http-ok');
      channel.postMessage({event:msg.event},[port2]);
    });
    return true;
  });
  document.body.append(frame);
})();
