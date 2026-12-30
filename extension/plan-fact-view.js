(()=>{
'use strict';
const app=globalThis.RQWorkday;
const {total,overlap,at}=app.planCore;
const style=`
:host{all:initial;display:block;min-width:0;flex:0 0 auto;container-type:inline-size}
*{box-sizing:border-box}
section{font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Arial,sans-serif;color:var(--rq-ink);background:var(--rq-card);border:1px solid var(--rq-line);border-radius:16px;padding:18px 22px;display:grid;gap:14px;font-variant-numeric:tabular-nums;max-height:min(65vh,600px);overflow:auto;overscroll-behavior:contain}
header,.row,.controls,.legend,.line,.reading,.listhead{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
header,.listhead{justify-content:space-between}
strong{font-size:19px;letter-spacing:-.4px}
small,.muted{font-size:13px;color:var(--rq-sub)}
input,button,select{font:inherit;font-size:13px;border:1px solid var(--rq-line);color:var(--rq-copy);background:var(--rq-card);padding:8px 12px;border-radius:9px;min-height:34px;max-width:100%}
button,select{cursor:pointer;font-weight:550}
button:hover,select:hover{background:var(--rq-hover)}
button.main{background:var(--rq-blue);color:var(--rq-on-blue);border-color:transparent}
button.main:hover{filter:brightness(.92)}
:is(button,select,input,[role=slider]):focus-visible{outline:2px solid var(--rq-focus);outline-offset:3px}
input[type=url]{flex:1 1 270px;min-width:0}
input::placeholder{color:var(--rq-sub);opacity:1}
button:disabled{opacity:.55;cursor:default}
[hidden],.msg:empty,.editor:empty,.body:empty,.notes:empty{display:none!important}
.msg,.editor:not(:empty),.hint{color:var(--rq-copy);background:var(--rq-inset);border-radius:10px;padding:11px 14px;font-size:13px}
.msg.error{color:var(--rq-error);background:var(--rq-error-bg)}
.editor{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.body{display:grid;gap:16px;min-width:0}
.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border-radius:12px;background:var(--rq-inset);padding:14px 0;row-gap:14px}
.stat{display:grid;gap:4px;padding:0 18px;border-left:1px solid var(--rq-rule)}
.stat:first-child{border:0}
.stat b{font-size:22px;letter-spacing:-.6px;line-height:1.2;font-weight:620}
.stat small{display:flex;align-items:center;gap:6px}
.dot{display:inline-block;width:10px;height:10px;border-radius:3px;flex-shrink:0}
.chart{margin:0 18px 0 0;display:grid;grid-template-columns:66px minmax(0,1fr);align-items:start;padding-top:8px}
.labels{display:grid;gap:10px;font-weight:600;line-height:28px}
.track{position:relative;margin-top:0;cursor:crosshair;touch-action:pan-y;user-select:none;outline-offset:5px;border-radius:6px}
.band{height:28px;display:block;width:100%;border-radius:7px;background:var(--rq-button)}
.band+.band{margin-top:10px}
.axis{margin-top:6px;display:flex;justify-content:space-between;color:var(--rq-sub);font-size:12px;height:17px}
.axis span{width:0;display:flex;justify-content:center;white-space:nowrap}
.cursor{position:absolute;top:-5px;height:76px;width:2px;background:var(--rq-ink);box-shadow:0 0 0 1px var(--rq-card);pointer-events:none}
.cursor:before{content:"";position:absolute;left:-3px;top:-2px;border-radius:4px;width:8px;height:8px;background:var(--rq-ink)}
.legend{margin-top:-2px;gap:8px 16px}
.legend span,.cell{display:flex;align-items:center;gap:6px;color:var(--rq-copy);font-size:13px}
.reading{gap:12px;background:var(--rq-inset);border-radius:10px;padding:12px 14px;min-height:52px}
.reading b{font-size:17px}
.reading span{font-size:13px;flex:1 1 230px}
details{border-top:1px solid var(--rq-rule);padding-top:12px}
summary{font-weight:600;cursor:pointer}
.listhead{margin:12px 0}
.list{display:grid;gap:3px;max-height:215px;overflow:auto}
.line{display:grid;grid-template-columns:124px minmax(80px,1fr) 100px;text-align:left;border:0;border-radius:6px;min-height:36px;font-weight:400}
.line:nth-child(odd){background:var(--rq-inset)}
.line:hover{background:var(--rq-hover)}
.line span:last-child{text-align:right}

@container(max-width:720px){
 section{padding:14px;gap:12px}.stats{grid-template-columns:repeat(2,minmax(0,1fr))}.stat:nth-child(odd){border:0}.stat{padding:0 12px}.stat b{font-size:19px}.chart{grid-template-columns:52px minmax(0,1fr)}.reading{gap:6px}.reading b,.reading span{flex-basis:100%}.line{grid-template-columns:1fr 1fr}.line span:last-child{text-align:left}.controls{gap:5px}.legend{gap:6px 12px}
}
@container(max-width:430px){.line{display:flex;flex-direction:column;align-items:start}.stat small{font-size:12px}.stat b{font-size:17px}.labels{font-size:12px}button,select{font-size:12px;padding:7px 9px}}
@media(forced-colors:active){.band,.dot{forced-color-adjust:none}.cursor,.cursor:before{background:CanvasText}}

.panel{padding:16px 20px 10px;gap:12px;grid-template-columns:minmax(0,1fr)}
.panel strong{font-size:18px}
.panel .link{border-color:transparent;color:var(--rq-link);background:var(--rq-link-bg);padding:6px 12px}
.panel .link:hover{background:var(--rq-hover)}
.panel header .controls:not(:has(button:not([hidden]))){display:none}
.panel .body{gap:12px}
.panel .chart{padding-top:5px}
.panel .track:focus-visible{outline:none}
.panel .track:focus-visible:after{content:'';position:absolute;inset:-4px -4px 19px;outline:2px solid var(--rq-focus);border-radius:9px;pointer-events:none}
.panel .reading{gap:10px 24px;padding:8px 14px;min-height:42px}
.panel .reading span{display:flex;align-items:center;gap:6px;flex:0 1 auto}
.panel .reading .dot{border-radius:100%}
.panel .more{padding:0}
.panel .more>summary{display:flex;justify-content:space-between;align-items:center;gap:4px 12px;flex-wrap:wrap;padding:9px 0 2px}
.panel .more>summary::-webkit-details-marker{display:none}
.panel .more>summary span{display:inline-flex;align-items:center;gap:9px;color:var(--rq-link);font-size:13px}
.panel .more>summary span:after{content:'';width:6px;height:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:translateY(-2px) rotate(45deg)}
.panel .more[open]>summary span:after{transform:translateY(2px) rotate(225deg)}
.panel .more>summary small{font-weight:400}
.panel .more>.controls,.panel .more>.row,.extra:not(:empty),.panel .more>.msg{margin-top:12px}
.panel .extra{display:grid;min-width:0;gap:16px}
.panel .stats{grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr))}
.picker:empty,.hintText:empty{display:none}
.hintText{flex:1 1 270px;line-height:1.4}
.warning{color:var(--rq-warning)}
.panel .editor{gap:8px;padding:10px}
.panel .editor input{flex:1 1 250px}
.panel .editor input:focus{border-color:var(--rq-focus)}
@container(max-width:620px){
 .panel{padding:12px 12px 9px;gap:10px}
 .panel strong{font-size:16px}
 .panel .reading{display:grid;grid-template-columns:auto minmax(0,1fr);gap:3px 14px}
 .panel .reading b{grid-row:span 2}
 .panel .more>summary small{flex-basis:100%;font-size:12px}
 .panel .stats{grid-template-columns:repeat(2,minmax(0,1fr))}
 .panel .editor input{flex-basis:100%}
 .panel .editor .hintText{flex-basis:100%}
}

`;
const names={travel:'В пути',visit:'На точке',wait:'Ожидание',service:'Обслуживание',move:'Движение',stop:'Стоянка',gap:'Разрыв GPS',uncertain:'Не определено'};
const src={mobile_app:'Приложение',gps_tracker:'GPS-трекер',unknown:'Источник неизвестен'};
const colors={travel:'#4387ea',visit:'#8e75d4',wait:'#efb645',service:'#8e75d4',move:'#119f88',stop:'#eb8550',gap:'#8493a7',uncertain:'#9aaacc'};
const errorMessages={
  empty_route:'В маршруте нет интервалов',point_time:'Неполное или неверное время точки',
  plan_overlap:'Интервалы точек пересекаются',duration:'Время точек расходится с итогами маршрута',
  scope:'Маршрут или склад не совпадает',no_details:'Нет интервалов в отчёте',
  stale:'Данные отчёта расходятся с планом',detail_size:'Слишком много точек в отчёте',
  format:'Неверный формат данных',size:'Слишком много данных',
  date:'Даты не совпадают',window:'Поддерживаются одни сутки по МСК',
  match:'Файл другого маршрута или дня',company:'Решение не найдено в компании',
  route:'Рейс не найден',file:'Нужен файл route-plan-fact.html или ZIP с ним',
  zip:'В архиве нет route-plan-fact.html',url:'Проверьте ссылку на рейс',
  report_access:'Нет доступа к отчёту по точкам',
  access:'Нет доступа',missing:'План недоступен',rate:'Превышен лимит запросов',
  future:'Нет данных за эту дату',timeout:'Время ожидания истекло',network:'Ошибка загрузки'
};
function el(tag,cls='',text){
  const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;
}
const div=(cls,text)=>el('div',cls,text);
function button(label,fn,cls=''){
  const n=el('button',cls,label);n.type='button';n.onclick=fn;return n;
}
function select(label,opts,fn){
  const n=el('select');n.setAttribute('aria-label',label);
  for(const [v,t] of opts){const o=el('option','',t);o.value=v;n.append(o)}
  n.onchange=()=>fn(n.value);return n;
}
const pad=v=>String(v).padStart(2,'0');
function time(t){
  const day=(Math.floor(t)+10800)%86400;
  return pad(Math.floor(day/3600))+':'+pad(Math.floor(day/60)%60);
}
function dur(s){
  if(!s)return '0 мин';
  if(s<60)return '< 1 мин';
  const m=Math.round(s/60);
  return m>=60?Math.floor(m/60)+' ч'+(m%60?' '+m%60+' мин':''):m+' мин';
}
const range=s=>time(s.start)+'–'+time(s.end);
function kind(s){
  if(s.lastIndex)return (s.kind==='visit'?'Точки ':names[s.kind]+' · точки ')+s.index+'–'+s.lastIndex;
  if(s.kind==='visit')return s.node==='depot'?'На складе':s.node==='garage'?'В гараже':'Точка '+s.index;
  if(s.kind==='service'&&s.node==='break')return 'Перерыв';
  return names[s.kind]+(s.node==='depot'?' на складе':s.index?' · точка '+s.index:'');
}
function dot(k){const n=el('i','dot');n.style.background=colors[k];return n}
function legend(keys){
  const n=div('legend');
  for(const k of keys){const a=el('span');a.append(dot(k),names[k]);n.append(a)}
  return n;
}
function stat(label,value,color){
  const n=div('stat'),l=el('small');
  if(color==='stop')n.title='От 3 минут в радиусе 50 м';
  if(color==='gap')n.title='Перерыв более 5 минут или неточные координаты';
  if(color)l.append(dot(color));l.append(label);
  n.append(l,el('b','',value));return n;
}
function listFor(plan,fact,hits,seek){
  const options=[];
  if(hits.length)options.push(['hits','Стоянки в пути',hits]);
  for(const k of ['stop','gap','move','uncertain']){
    const items=fact.filter(s=>s.kind===k);
    if(items.length)options.push([k,names[k],items]);
  }
  if(plan.length)options.push(['plan','План',plan]);
  const details=el('details'),bar=div('listhead'),list=div('list'),counter=el('small');
  let i=0,rows=[];
  function more(){
    const end=Math.min(rows.length,i+40);
    for(;i<end;i++){
      const s=rows[i],item=button('',()=>seek((s.start+s.end)/2),'line');
      const name=el('span','cell');name.append(dot(s.kind||'stop'),s.kind?kind(s):'Стоянка');
      item.append(el('span','',range(s)),name,el('span','',dur(s.end-s.start)));
      list.append(item);
    }
    if(i<rows.length){const next=button('Показать ещё',()=>{next.remove();more()});list.append(next)}
  }
  function show(key){
    rows=options.find(([k])=>k===key)[2];counter.textContent='Интервалов · '+rows.length;
    i=0;list.replaceChildren();more();list.scrollTop=0;
  }
  const pick=select('Тип интервала',options.map(([k,t])=>[k,t]),show);
  bar.append(pick,counter);
  details.append(el('summary','','Интервалы'),bar,list);
  details.ontoggle=()=>{if(details.open&&!rows.length)show(pick.value)};
  return details;
}
function draw(body,plan,actual,{extra,highlight,back}){
  const fact=actual?.spans||[],hits=overlap(plan,fact),hasPlan=!!plan.length,hasFact=!!fact.length;
  if(!hasPlan&&!hasFact)return ()=>{};
  const start=Math.min(plan[0]?.start??Infinity,fact[0]?.start??Infinity);
  const end=Math.max(plan.at(-1)?.end??0,fact.at(-1)?.end??0),span=end-start;
  const stats=div('stats');
  if(hasPlan)stats.append(stat('В пути по плану',dur(total(plan,'travel')),'travel'));
  if(hasFact)stats.append(stat('Движение по GPS',dur(total(fact,'move')),'move'),
    stat('Стоянки',dur(total(fact,'stop')),'stop'),
    stat('Разрывы GPS',dur(total(fact,'gap')),'gap'));
  const chart=div('chart'),labels=div('labels'),track=div('track'),axis=div('axis'),cursor=div('cursor');
  const rows=[['План',plan],['GPS',fact]].filter(([,items])=>items.length);
  const bands=rows.map(()=>el('canvas','band'));
  for(const [name] of rows)labels.append(div('',name));
  if(rows.length===1)cursor.style.height='38px';
  track.append(...bands,axis,cursor);
  chart.append(labels,track);
  track.tabIndex=0;
  track.setAttribute('role','slider');track.setAttribute('aria-label','Время на маршруте');
  track.setAttribute('aria-valuemin','0');track.setAttribute('aria-valuemax',String(Math.ceil(span)));
  const reading=div('reading'),clock=el('b'),p=el('span'),a=el('span');
  reading.append(clock);if(hasPlan)reading.append(p);if(hasFact)reading.append(a);
  let fixed=hits.length?(hits[0].start+hits[0].end)/2:start+span*.45;
  const focusTime=fixed;
  highlight(hits[0],()=>seek(focusTime));
  if(!hits.length&&hasPlan&&hasFact){
    const lo=Math.max(plan[0].start,fact[0].start),hi=Math.min(plan.at(-1).end,fact.at(-1).end);
    if(hi>lo)fixed=(lo+hi)/2;
  }
  function describe(node,label,item,empty){
    const text=item?kind(item):empty;
    node.textContent=label+' · '+text[0].toLowerCase()+text.slice(1);
    if(item)node.prepend(dot(item.kind));
  }
  function show(t){
    t=Math.min(end-.001,Math.max(start,t));
    const ps=at(plan,t),as=at(fact,t);
    cursor.style.left=(t-start)/span*100+'%';clock.textContent=time(t);
    if(hasPlan)describe(p,'План',ps,'вне плана');
    if(hasFact)describe(a,'GPS',as,'нет данных');
    track.setAttribute('aria-valuenow',String(Math.round(t-start)));
    track.setAttribute('aria-valuetext',[...reading.children].map(n=>n.textContent).join('. '));
  }
  function seek(t){
    fixed=Math.max(start,Math.min(end-.001,t));show(fixed);
    if(hits.length)back.hidden=fixed>=hits[0].start&&fixed<hits[0].end;
  }
  const pos=e=>{const box=track.getBoundingClientRect();return start+span*(e.clientX-box.left)/box.width};
  track.onpointermove=e=>{if(e.pointerType==='mouse')show(pos(e))};
  track.onpointerleave=()=>show(fixed);
  track.onclick=e=>seek(pos(e));
  track.onkeydown=e=>{
    const jump=e.shiftKey?600:60;
    const t={ArrowLeft:fixed-jump,ArrowRight:fixed+jump,Home:start,End:end}[e.key];
    if(Number.isFinite(t)){e.preventDefault();e.stopPropagation();seek(t)}
  };
  function paint(){
    const w=track.clientWidth;if(!w)return;
    const count=Math.max(2,Math.min(8,Math.floor(w/95),Math.floor(span/60)));
    axis.replaceChildren();
    for(let i=0;i<=count;i++)axis.append(el('span','',time(start+span*i/count)));
    rows.forEach(([,list],i)=>{
      const c=bands[i],dpr=Math.min(devicePixelRatio||1,2);
      c.width=Math.floor(w*dpr);c.height=28*dpr;
      const ctx=c.getContext('2d');ctx.scale(dpr,dpr);
      for(const s of list){
        const x=(s.start-start)/span*w,r=(s.end-start)/span*w;
        ctx.fillStyle=colors[s.kind];ctx.fillRect(x,0,Math.max(.5,r-x),28);
        if(s.kind==='gap'||s.kind==='uncertain'){
          ctx.save();ctx.beginPath();ctx.rect(x,0,r-x,28);ctx.clip();
          ctx.strokeStyle='rgba(255,255,255,.62)';ctx.lineWidth=2;ctx.beginPath();
          for(let a=x-28;a<r;a+=s.kind==='gap'?7:14){ctx.moveTo(a,28);ctx.lineTo(a+28,0)}
          ctx.stroke();ctx.restore();
        }
      }
    });
  }
  const key=legend(Object.keys(names).filter(k=>plan.some(s=>s.kind===k)||fact.some(s=>s.kind===k)));
  body.append(chart,reading);
  extra.append(stats,key,listFor(plan,fact,hits,seek));
  const observer=new ResizeObserver(paint);observer.observe(track);paint();seek(fixed);
  return ()=>observer.disconnect();
}
function mount(host,ctx,cache){
  const shadow=host.attachShadow({mode:'closed'}),sheet=new CSSStyleSheet();
  sheet.replaceSync(style);shadow.adoptedStyleSheets=[sheet];
  const shell=el('section','panel');
  shadow.append(shell);
  const input=el('input');input.type='file';input.accept='.html,.zip';input.hidden=true;
  const body=div('body');
  const head=el('header'),info=div(''),title=el('strong'),sub=div('muted'),actions=div('controls');
  info.setAttribute('role','status');info.append(title,sub);head.append(info,actions);
  const editor=div('editor'),details=el('details','more'),label=el('summary'),origin=el('small');
  label.append(el('span','','Подробности'),origin);
  const tools=div('controls'),meta=div('row muted'),extra=div('extra'),fileStatus=div('msg');
  fileStatus.setAttribute('role','status');
  details.append(label,tools,fileStatus,meta,extra);
  shell.append(head,editor,body,details);
  const api=app.planApi,requests=new Map();
  let closed=false,killChart=()=>{},lastPlan,lastGPS,active=0;
  let automatic=cache.get('plan'),gps=cache.get('gps'),brief=automatic?.brief;
  let planError='',gpsError='',progress='',file=null,manual=null,candidate=null,delay;
  const valid=()=>!closed&&host.isConnected&&app.planCore.card(location.href)?.key===ctx.key;
  const trusted=fn=>e=>{if(e.isTrusted&&valid())fn(e)};
  const action=(text,handler,cls='')=>button(text,trusted(handler),cls);
  const message=(code,fallback)=>Object.hasOwn(errorMessages,code)?errorMessages[code]:fallback;
  function cancel(key){
    const request=requests.get(key);
    if(request){requests.delete(key);clearTimeout(request.timer);request.controller.abort()}
  }
  // Each source owns its timer. Neither late data nor a cancelled read may repaint the next card.
  async function load(key,work,done,fail){
    cancel(key);
    const controller=new AbortController(),signal=controller.signal;
    const job={controller,timer:setTimeout(()=>controller.abort(),45000)};
    requests.set(key,job);
    const current=()=>requests.get(key)===job&&valid();
    try{
      const data=await work(signal,()=>current()&&!signal.aborted);
      if(!current())return;
      signal.throwIfAborted();requests.delete(key);done(data);
    }catch(error){
      if(!current())return;
      requests.delete(key);fail(signal.aborted?'timeout':error.message);
    }finally{clearTimeout(job.timer)}
  }
  function loadGPS(){
    gps=null;gpsError='';progress='Загрузка GPS…';cache.drop('gps');
    load('gps',(signal,live)=>api.gps(ctx,signal,(i,n)=>{
      if(!live()||file)return;
      progress='Загрузка GPS · '+i+' из '+n;
      updateHead();
    }),data=>{
      gps=data;progress='';
      if(data.reports.length)cache.save('gps',data);
      else gpsError='Недостаточно точек GPS';
      render();
    },code=>{
      progress='';gpsError=code==='access'?'Нет доступа к GPS':
        ['network','missing'].includes(code)?'GPS не загрузился':message(code,'GPS не загрузился');
      render();
    });
    render();
  }
  function loadPlan(auto=true){
    automatic=null;brief=null;planError='';cache.drop('plan');
    load('plan',async(signal,live)=>{
      const summary=await api.stored(ctx,signal,{auto});
      if(!live())return;
      brief=summary;
      if(summary.status==='absent')throw Error('absent');
      if(summary.status!=='present')throw Error('unknown');
      if(summary.amount==null||summary.meters==null||!(summary.seconds>0))throw Error('summary');
      render();
      const result=await api.storedTimeline(ctx,summary,signal,{auto});
      return {...result,brief:summary};
    },data=>{automatic=data;cache.save('plan',data);render()},
    code=>{planError=code;render()});
    render();
  }
  const orderLabel=n=>{
    const v=n%100,k=v%10;
    return n+' '+(v>=11&&v<=14?'заказов':k===1?'заказ':k>=2&&k<=4?'заказа':'заказов');
  };
  function metrics(){
    if(brief?.status!=='present')return '';
    const {amount,meters,seconds}=brief,parts=[];
    if(amount!=null)parts.push(orderLabel(amount));
    if(meters!=null)parts.push(meters>0&&meters<1000?Math.round(meters)+' м':
      (meters/1000).toLocaleString('ru-RU',{maximumFractionDigits:1})+' км');
    if(seconds>0||seconds===0&&amount===0)parts.push(dur(seconds));
    return parts.join(' · ');
  }
  function planStatus(){
    switch(planError){
      case 'absent':return 'В Мониторинге нет плана';
      case 'unknown':return 'План не найден в списке маршрутов';
      case 'access':return brief?'Нет доступа к данным склада':'Нет доступа к плану';
      case 'budget':return 'Большой отчёт за день';
      case 'summary':case 'no_details':return 'Есть только сводка плана';
      case 'network':case 'missing':return 'План не загрузился';
      case '':return 'Загрузка плана…';
      default:return message(planError,'План не загрузился');
    }
  }
  const chosen=()=>manual||file||automatic;
  const report=()=>(file||gps)?.reports[active];
  const back=action('К стоянке',()=>seekHit(),'link');
  const retryGPS=action('Повторить GPS',loadGPS,'link');
  const retryPlan=action('Повторить план',()=>loadPlan(planError!=='budget'),'link');
  const change=action('План по ссылке',edit,'link');
  const other=action('Другой план',edit);
  const restore=action('Вернуть исходный план',()=>{
    resetEditor();manual=null;render();
  });
  const restoreLive=action('Вернуться к данным маршрута',()=>{
    resetEditor();file=null;manual=null;active=0;fileStatus.textContent='';render();
  });
  const refresh=action('Обновить',()=>{
    details.open=false;active=0;loadPlan();loadGPS();
  });
  const pickFile=action('Открыть файл',()=>input.click());
  pickFile.title='ZIP или HTML';
  const picker=el('span','picker');
  actions.append(back,retryGPS,retryPlan,change);
  tools.append(picker,other,restore,restoreLive,pickFile,input,refresh);
  let hit,seekHit,overview='';
  function updateHead(){
    const plan=chosen(),actual=report(),noPlan=!plan&&!!planError;
    const problem=file&&!actual?'Недостаточно точек GPS в файле':gpsError;
    const primary=!actual&&problem?problem:noPlan?planStatus():'';
    let heading=primary||(!plan?'Загрузка плана…':!actual?progress:overview);
    let note='';
    if(!plan&&!actual){
      if(problem)note=planStatus();
      else if(noPlan)note=progress;
      else heading='Загрузка плана и GPS…';
    }else if(!plan)note=metrics();
    else if(!actual)note=manual||file?plan.planLabel:metrics();
    else if(hit)note=range(hit)+' · по плану в пути';
    else note=time(actual.spans[0].start)+'–'+time(actual.spans.at(-1).end)+' · GPS';
    if(title.textContent!==heading)title.textContent=heading;
    if(sub.textContent!==note)sub.textContent=note;
    sub.hidden=!note;
    retryGPS.hidden=!!file||!gpsError;
    retryPlan.hidden=!noPlan||['absent','summary','access','report_access','no_details','window','scope','detail_size'].includes(planError);
    if(!retryPlan.hidden)retryPlan.textContent=planError==='budget'?'Загрузить план':'Повторить план';
    change.hidden=!noPlan||!!editor.childElementCount;
    other.hidden=noPlan||!!editor.childElementCount||requests.has('file');
    restore.hidden=!manual;restoreLive.hidden=!file;
    if(manual)restore.textContent=file||automatic?'Вернуть исходный план':'Убрать план по ссылке';
    refresh.hidden=!!file||!!manual||!!requests.get('gps')||!!requests.get('plan')||!!requests.get('file');
  }
  function highlight(found,jump){
    hit=found;seekHit=jump;
    const fact=report()?.spans,plan=chosen()?.plan;
    if(!fact||!plan)return;
    const gap=total(fact,'gap'),moving=total(fact,'move'),stop=total(fact,'stop');
    if(found)overview='Стоянка по GPS · '+dur(found.end-found.start);
    else if(plan[0].start>=fact.at(-1).end||fact[0].start>=plan.at(-1).end)overview='Время плана и GPS не пересекается';
    else if(gap)overview='Разрывы GPS · '+dur(gap);
    else if(moving)overview='В движении по GPS · '+dur(moving);
    else if(stop)overview='Стоянки по GPS · '+dur(stop);
    else overview='Недостаточно данных о движении';
  }
  function render(){
    const plan=chosen(),actual=report(),data=file||gps;
    if(plan!==lastPlan||actual!==lastGPS){
      killChart();body.replaceChildren();extra.replaceChildren();
      lastPlan=plan;lastGPS=actual;hit=null;back.hidden=true;
      killChart=draw(body,plan?.plan||[],actual,{extra,highlight,back});
      picker.replaceChildren();
      if(data?.reports.length>1){
        const control=select('Источник GPS',data.reports.map((r,i)=>[i,src[r.name]]),
          v=>{active=Number(v);render()});
        control.value=String(active);picker.append(control);
      }
    }
    const source=actual&&({mobile_app:'GPS из приложения',gps_tracker:'GPS-трекер',unknown:'GPS'})[actual.name];
    const planName=manual?'План по ссылке':file?'План из файла':automatic?'План из Мониторинга':'';
    origin.textContent=[planName,actual&&(file?'GPS из файла':source)].filter(Boolean).join(' · ');
    const metaParts=[ctx.day.split('-').reverse().join('.')+' · МСК'];
    if(manual||file)metaParts.push(plan.planLabel);
    if(!file&&metrics())metaParts.push('Мониторинг · '+metrics());
    if(data?.rejected)metaParts.push('Пропущено точек GPS · '+data.rejected);
    meta.textContent=metaParts.join(' · ');
    if(candidate)describeCandidate();
    updateHead();
  }
  // A solution index identifies a vehicle inside that solution, not a Monitoring route.
  const field=el('input');field.type='url';field.autocomplete='off';field.spellcheck=false;field.maxLength=2048;
  field.placeholder='Ссылка на рейс из решения';field.setAttribute('aria-label',field.placeholder);
  const hint=el('span','hintText');hint.setAttribute('role','status');
  const compare=action('Сравнить',()=>{
    if(!candidate)return;
    manual=candidate;resetEditor();render();details.open=false;
  },'main');
  const cancelEdit=action('Отмена',()=>{resetEditor();updateHead()});
  const tryLink=action('Повторить',verify);
  function resetEditor(){
    clearTimeout(delay);cancel('link');candidate=null;field.value='';
    hint.textContent='';hint.className='hintText';editor.replaceChildren();
  }
  function edit(){
    resetEditor();compare.hidden=tryLink.hidden=true;
    editor.append(field,hint,compare,tryLink,cancelEdit);
    details.open=false;updateHead();field.focus();
  }
  function describeCandidate(){
    const {plan,orderCount,count,planLabel}=candidate;
    const size=orderCount==null?'Точек · '+count:orderLabel(orderCount);
    const diff=brief?.amount!=null&&orderCount!=null&&brief.amount!==orderCount;
    hint.className='hintText'+(diff?' warning':'');
    hint.textContent=planLabel.split(' · ')[0]+' · '+time(plan[0].start)+'–'+time(plan.at(-1).end)+' · '+
      (diff?'В Мониторинге '+orderLabel(brief.amount)+', по ссылке '+size+'. Сравнить с другим планом?':size+'. Сравнить с этим планом?');
  }
  function verify(){
    clearTimeout(delay);
    if(!valid()||!editor.contains(field)||requests.has('link')||candidate||!field.value.trim())return;
    try{api.parseLink(field.value)}catch{
      hint.textContent=errorMessages.url;hint.className='hintText warning';return;
    }
    hint.textContent='Проверка рейса…';hint.className='hintText';tryLink.hidden=true;
    load('link',signal=>api.plan(ctx,field.value,signal),data=>{
      candidate=data;describeCandidate();compare.hidden=false;
    },code=>{
      hint.textContent=message(code,errorMessages.network);hint.className='hintText warning';
      tryLink.hidden=!['network','timeout','rate'].includes(code);
    });
  }
  field.oninput=trusted(e=>{
    clearTimeout(delay);cancel('link');candidate=null;hint.textContent='';
    compare.hidden=tryLink.hidden=true;
    if(field.value.trim()&&!e.isComposing)delay=setTimeout(verify,350);
  });
  field.onkeydown=trusted(e=>{
    if(e.key==='Escape'){e.preventDefault();resetEditor();updateHead()}
    if(e.key==='Enter'&&!e.isComposing){e.preventDefault();verify()}
  });
  input.onchange=trusted(()=>{
    const selected=input.files[0];input.value='';if(!selected)return;
    resetEditor();fileStatus.className='msg';fileStatus.textContent='Загрузка файла…';
    pickFile.disabled=true;
    load('file',()=>app.planFile(selected,ctx),data=>{
      file=data;manual=null;active=0;resetEditor();pickFile.disabled=false;fileStatus.textContent='';
      render();details.open=false;
    },code=>{
      pickFile.disabled=false;fileStatus.className='msg error';
      fileStatus.textContent=message(code,errorMessages.file);updateHead();
    });
    updateHead();
  });
  back.hidden=true;
  if(!automatic)loadPlan();
  if(!gps)loadGPS();
  render();
  return ()=>{
    closed=true;resetEditor();
    for(const key of requests.keys())cancel(key);
    killChart();shadow.replaceChildren();
  };
}

// A cache belongs to one mounted toolbar. Only validated automatic results, without GPS points.
function cardCache(){
  const entries=new Map();
  function drop(key){clearTimeout(entries.get(key)?.timer);entries.delete(key)}
  return {
    get(key){
      const entry=entries.get(key);
      if(entry&&entry.until>Date.now())return entry.value;
      drop(key);
    },
    save(key,value){
      drop(key);
      entries.set(key,{value,until:Date.now()+60000,timer:setTimeout(()=>drop(key),60000)});
    },
    drop,clear(){for(const key of entries.keys())drop(key)}
  };
}
let instance;
function dispose(){
  if(!instance)return;
  instance.destroy();instance=null;
}
function sync(enabled){
  const ctx=enabled&&app.planCore.card(location.href);
  const toolbar=ctx&&document.querySelector('.courier-route .courier-route__route-settings');
  const left=toolbar?.querySelector?.('.courier-route__left-section');
  if(instance&&(instance.key!==ctx?.key||instance.left!==left||!instance.ok()))dispose();
  if(instance||!left)return;
  const cache=cardCache();
  let host;
  let cleanup;
  const close=()=>{cleanup?.();cleanup=null;host?.remove();host=null;toggle.setAttribute('aria-expanded','false')};
  function show(){
    host=el('div');host.dataset.rqPlanPanel='';host.style.cssText='display:block;flex:0 0 auto;min-width:0;margin:6px 12px';
    toolbar.after(host);
    cleanup=mount(host,ctx,cache);toggle.setAttribute('aria-expanded','true');
  }
  const toggle=button('План / факт',e=>{
    if(!e.isTrusted||app.planCore.card(location.href)?.key!==ctx.key)return;
    if(cleanup)close();else show();
  });
  toggle.dataset.rqPlanToggle='';toggle.setAttribute('aria-expanded','false');
  toggle.style.cssText='flex:none;padding:7px 12px;margin:0 4px;cursor:pointer;background:var(--rq-link-bg,#eaf3ff);color:var(--rq-link,#1158bf);border:1px solid var(--rq-line,#d8e1eb);border-radius:8px;font:600 13px/18px Arial,sans-serif';
  left.append(toggle);
  instance={key:ctx.key,left,ok:()=>toggle.isConnected&&(!cleanup||host.isConnected),destroy:()=>{close();cache.clear();toggle.remove()}};
}
window.addEventListener('pagehide',dispose);
app.planFact={sync,dispose};
})();
