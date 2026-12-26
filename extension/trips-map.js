// Page-world adapter. No extension APIs, requests, navigation, storage or access to app internals.
// Active only inside our own same-origin card. Use the public Maps API already loaded by the card.
(()=>{
'use strict';
const frame=window.frameElement;
if(!frame?.matches('#rqwd-section-trips .rq-trip-frame')||window.top!==window.parent)return;
const palette=['#1663d6','#b54078','#008372','#ac5710','#7043c2','#00768a','#af3831','#485876'];
const darkPalette=['#74b4ff','#ff90bf','#50dcc0','#ffc46f','#bf9dff','#68e2ff','#ff9385','#c1cfe4'];
let target,map,revision=0,stamp,observer,pending=null,group,drawn=[],watchView=null;
let drawnPalette;
function release(){
  revision++;
  observer?.disconnect();observer=null;
  try{map?.destroy()}catch{}
  map=null;target=null;stamp=null;pending=null;group=null;drawn=[];watchView=null;
}
function safe(rows){
  let count=0,gpsCount=0,segments=0;
  const validPoint=p=>Array.isArray(p)&&Number.isFinite(p[0])&&Math.abs(p[0])<=85.05112878&&
    Number.isFinite(p[1])&&Math.abs(p[1])<=180;
  return Array.isArray(rows)&&rows.length<=3000&&rows.every(row=>{
    if(!Array.isArray(row)||row.length!==4)return false;
    const [i,active,points,paths]=row;
    return Number.isInteger(i)&&i>=0&&i<palette.length&&typeof active==='boolean'&&
      Array.isArray(paths)&&(segments+=paths.length)<=3000&&paths.every(s=>Array.isArray(s)&&s.length&&
        (gpsCount+=s.length)<=120000&&s.every(p=>validPoint(p)&&p.length===2))&&
      Array.isArray(points)&&(count+=points.length)<=2000&&points.every(p=>validPoint(p)&&p.length===5&&
        Number.isInteger(p[2])&&p[2]>=0&&p[2]<=120000&&
        typeof p[3]==='string'&&p[3].length<=14&&/^[0-9+,–СГ]+$/.test(p[3])&&
        typeof p[4]==='string'&&/^[0-9,–СГ]+$/.test(p[4]));
  })&&(count+gpsCount)>0;
}
function render(api,node,serial,fit,rows,complete){
  if(serial!==revision||!node.isConnected)return;
  try{
    if(!map){
      const row=rows.find(r=>r[2].length||r[3].length),first=row[2][0]||row[3][0][0];
      map=new api.Map(node,{center:first.slice(0,2),zoom:13,controls:['zoomControl']});
      observer=new ResizeObserver(()=>map?.container.fitToViewport());
      observer.observe(node);
    }
    // The selection stamp changes on a new set or refresh. GPS batches only add completed tracks.
    // Theme changes replace overlays only. Never refit or recreate the map for a repaint.
    const dark=node.dataset.rqTheme==='dark',colors=dark?darkPalette:palette,ink=dark?'#0c192b':'white';
    const reuse=group&&colors===drawnPalette&&stamp===fit&&rows.length===drawn.length&&rows.every(([index,active,points,paths],i)=>{
      const old=drawn[i];
      return old.index===index&&old.active===active&&old.count===points.length&&(!old.paths||old.paths===paths.length);
    });
    if(!reuse){
      drawnPalette=colors;
      group=new api.GeoObjectCollection();
      drawn=rows.map(([index,active,points])=>({index,active,count:points.length,paths:0}));
    }
    const owner=group;
    const add=(geo,i,n)=>{
      geo.events.add('click',()=>{
        if(owner===group&&node===target)node.dispatchEvent(new CustomEvent('rq-trips-pick',{detail:i+':'+n}));
      });
      owner.add(geo);
    };
    const small=rows.reduce((sum,row)=>sum+row[2].length,0)>160;
    const size=small?18:24,top=-size/2;
    rows.forEach(([index,active,points,paths],i)=>{
      const color=colors[index];
      if(!drawn[i].paths)for(const path of paths){
        if(path.length>1)add(new api.Polyline(path,{},{
          strokeColor:color,strokeWidth:active?6:4,strokeOpacity:active?1:.85,zIndex:active?150:120
        }),i,0);
        else add(new api.Placemark(path[0],{},{
          preset:'islands#circleDotIcon',iconColor:color,zIndex:active?190:160
        }),i,0);
      }
      drawn[i].paths=paths.length;
      if(reuse)return;
      for(const [lat,lon,n,label,full] of points){
        const width=Math.max(size,small?label.length*6+5:label.length*7+10),left=-width/2;
        const text=n?'№ '+full:full==='С'?'Склад':'Гараж';
        // All text is restricted by safe(). Use a badge that fits multi-digit indices and groups.
        const markup='<div class="rq-trip-badge" style="position:absolute;box-sizing:border-box;left:'+left+'px;top:'+top+'px;width:'+width+
          'px;height:'+size+'px;border:'+(small?1:2)+'px solid '+ink+';border-radius:'+(n?12:5)+'px;background:'+color+
          ';color:'+ink+';font:bold '+(small?'10px/16px':'12px/20px')+' Arial,sans-serif;text-align:center;white-space:nowrap;box-shadow:0 1px 3px #142b4940">'+label+'</div>';
        const iconLayout=api.templateLayoutFactory.createClass(markup);
        add(new api.Placemark([lat,lon],{iconContent:label,hintContent:text},{
          iconLayout,iconShape:{type:'Rectangle',coordinates:[[left,top],[-left,-top]]},
          iconColor:color,zIndex:active?500:300,zIndexHover:600,hideIconOnBalloonOpen:false
        }),i,n);
      }
    });
    if(!reuse){map.geoObjects.removeAll();map.geoObjects.add(group)}
    // Fit the completed tracks once only if the user has left the initial viewport untouched.
    const view=()=>map.getZoom&&map.getCenter?JSON.stringify([map.getZoom(),map.getCenter()]):null;
    const initial=stamp!==fit;
    const finish=complete&&watchView!==null&&watchView===view();
    if(complete)watchView=null;
    if(initial||finish){
      stamp=fit;
      const bounds=group.getBounds();
      if(bounds&&bounds[0][0]===bounds[1][0]&&bounds[0][1]===bounds[1][1])map.setCenter(bounds[0],14);
      else if(bounds)map.setBounds(bounds,{zoomMargin:36,checkZoomRange:true,duration:0});
      if(initial&&!complete)watchView=view();
    }
    node.dispatchEvent(new Event('rq-trips-painted'));
  }catch{release()}
}
document.addEventListener('rq-trips-release',e=>{if(e.target===target)release()});
document.addEventListener('rq-trips-draw',e=>{
  const node=e.target,api=window.ymaps;
  if(!node.matches?.('body > .rq-workday-atlas')||typeof e.detail!=='string'||e.detail.length>15000000||
    !api?.ready)return;
  try{
    const [fit,rows,complete]=JSON.parse(e.detail);
    if(!Number.isSafeInteger(fit)||typeof complete!=='boolean'||!safe(rows))return;
    if(target!==node){release();target=node}
    if(map)return render(api,node,++revision,fit,rows,complete);
    // Keep only the newest selection while the public SDK is starting.
    const queued=pending!==null;
    pending={fit,rows,complete};
    if(queued)return;
    const serial=++revision;
    api.ready(()=>{
      if(serial!==revision||node!==target||!pending)return;
      const latest=pending;pending=null;
      render(api,node,serial,latest.fit,latest.rows,latest.complete);
    });
  }catch{release()}
});
window.addEventListener('pagehide',release);
})();
