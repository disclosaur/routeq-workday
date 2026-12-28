'use strict';
// Run through check-cabinet.cjs. Synthetic DOM only, with both planning table layouts.
const assert=require('node:assert/strict');
const path=require('node:path');

const panels=[
  ['routes','Маршруты','ID сотрудника','Сотрудник 01','Сотрудник 02'],
  ['active-route','Посещения','ID локации','Точка 01','Точка 02'],
  ['orders','Нераспределённые посещения','ID локации','Точка 03','Точка 04']
];
function panel([type,title,column,first,second]){
  const block='solver-'+type,row=block+(type==='routes'?'__route':'__order');
  const line=(name,selected)=>`<div class="${row} ${selected?row+(type==='routes'?'_active':'_selected'):''}">
    <div class="react-grid-Row"><div class="react-grid-Cell"><div class="react-grid-Cell__value">
      <i class="solver-routes__vehicle-color"></i>${name}</div></div></div></div>`;
  return `<div class="react-grid-item"><section class="${block}">
    <header class="${block}__header"><h3 class="${block}__title panel-drag-handle">${title}</h3>
      <span class="bb-ui-counter bb-ui-counter_theme_light ${block}__counter">2</span>
      ${type==='routes'?'<span class="solver-routes__change-vehicle solver-routes__change-vehicle_disabled">Заменить сотрудника</span>':''}
      <span class="column-settings__gear"><button class="bb-ui-gear-button">⚙</button></span></header>
    <div class="solver-data-grid"><div class="react-grid-HeaderCell">${column}</div>
      ${line(first,false)}${line(second,true)}
      <div class="solver-data-grid__footer"><div class="solver-data-grid__footer-cell">Итого · 2</div></div>
    </div></section></div>`;
}
const fixture=`<!doctype html><html lang="ru"><style>
  body{margin:0;font:14px Arial;color:#262c33}
  .solver,.solver-v2{background:white;padding:16px}
  .solver-header__date{margin:0 0 16px}
  .layout{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}
  .layout .react-grid-item{background:white;border:2px solid #e4e6ea;border-radius:4px;overflow:hidden}
  .layout .react-grid-item:first-child{grid-column:span 2}
  header{display:flex;align-items:center;height:36px;gap:8px;padding:0 12px}
  h3{margin:0;font-size:13px}
  .bb-ui-counter_theme_light{background:#e2eeff;color:#262c33;border-radius:10px;padding:0 6px}
  .column-settings__gear{margin-left:auto}
  .solver-routes__change-vehicle{margin-left:auto;color:#93a1b3}
  .bb-ui-gear-button{color:#c1cbd2;background:transparent;border:0}
  .react-grid-HeaderCell,.react-grid-Cell__value,.solver-data-grid__footer-cell,th,td{padding:9px 12px}
  .react-grid-HeaderCell{background:#f9f9f9;color:#7d8a99;font-weight:bold}
  .solver-data-grid__footer{position:sticky;bottom:0;background:#f5f6f7;color:#7d8a99}
  .solver-active-route_isRowsSelected .solver-data-grid__footer-cell{background:#e2eeff}
  .solver-routes__vehicle-color{display:inline-block;background:rgb(51,195,176);width:10px;height:10px;border-radius:50%;margin-right:8px}
  .solver-v2-panel{display:flex;background:white;border-right:1px solid #ddd}
  .solver-v2-panel__sidebar{padding:12px;border-right:1px solid #ddd;color:#707070}
  table{width:100%;border-spacing:0;text-align:left}
  .bb-ui-data-table-2__tbody,.bb-ui-data-table-2__tfoot,.bb-ui-data-table-2__td_footer{background:white;color:#7d8a99}
  .solver-v2-header-layout{background:white;padding:12px 0}
  .solver-v2-grid__grid-container{outline:1px solid #ddd}
  .solver-v2-map{background:#294f64}
</style><body>
<div class="solver"><div class="solver__header"><h1 class="solver-header__date">Планирование</h1></div>
<div class="layout">${panels.map(panel).join('')}</div></div>
<div class="solver-v2"><div class="solver-v2-header-layout"><b class="solver-v2-header-layout__title">Планирование</b></div>
<div class="solver-v2-grid__grid-container"><div class="solver-v2-panel">
  <div class="solver-v2-panel__sidebar"><span class="solver-v2-panel__sidebar-counter">2</span></div>
  <table class="bb-ui-data-table-2__table"><thead class="bb-ui-data-table-2__thead">
    <tr><th class="bb-ui-data-table-2__th">ID сотрудника</th></tr></thead>
  <tbody class="bb-ui-data-table-2__tbody">
    <tr class="bb-ui-data-table-2__tr solver-v2-routes__route solver-v2-routes__route_active"><td class="bb-ui-data-table-2__td">Сотрудник 01</td></tr>
    <tr class="bb-ui-data-table-2__tr solver-v2-routes__route solver-v2-routes__route_changed"><td class="bb-ui-data-table-2__td">Сотрудник 02</td></tr>
  </tbody><tfoot class="bb-ui-data-table-2__tfoot"><tr>
    <td class="bb-ui-data-table-2__td bb-ui-data-table-2__td_footer">Итого · 2</td></tr></tfoot></table>
</div></div><div class="solver-v2-map"></div></div></body></html>`;

async function checkPlanning(browser,dir,contrast,reference){
  const page=await browser.newPage({viewport:{width:1080,height:800},serviceWorkers:'block'});
  try{
    await page.route('**/*',r=>r.abort());
    await page.setContent(fixture);
    for(const file of ['theme.css','cabinet.css'])await page.addStyleTag({path:path.join(dir,file)});
    const theme=(value,on=true)=>page.evaluate(([v,on])=>{
      document.documentElement.dataset.rqTheme=v;
      document.documentElement.toggleAttribute('data-rq-cabinet',on);
    },[value,on]);
    const read=()=>page.evaluate(()=>{
      const sample=e=>{
        const css=getComputedStyle(e);
        let parent=e;
        while(parent&&getComputedStyle(parent).backgroundColor==='rgba(0, 0, 0, 0)')parent=parent.parentElement;
        return {name:e.className,fg:css.color,bg:getComputedStyle(parent).backgroundColor,height:e.offsetHeight};
      };
      const list=s=>Array.from(document.querySelectorAll(s),sample);
      return {labels:list('.solver-header__date,h3,.bb-ui-counter,.solver-data-grid__footer-cell,.bb-ui-gear-button,'+
        '.solver-routes__change-vehicle,.react-grid-HeaderCell,.react-grid-Cell__value,.solver-v2-header-layout__title,'+
        '.solver-v2-panel__sidebar-counter,th,td'),frames:list('.solver,.solver-v2,.react-grid-item,.solver-v2-panel'),
        markers:list('.solver-routes__vehicle-color,.solver-v2-map').map(e=>e.bg),
        border:getComputedStyle(document.querySelector('.react-grid-item')).borderTopColor,
        outline:getComputedStyle(document.querySelector('.solver-v2-grid__grid-container')).outlineColor};
    });
    await theme('light');const light=await read();
    await theme('dark',false);assert.deepEqual(await read(),light);
    await theme('dark');const dark=await read();
    const ratios=dark.labels.map(e=>contrast(e.fg,e.bg));
    assert.equal(dark.labels.filter(e=>e.name.includes('panel-drag-handle')).length,3);
    if(!reference){
      for(const [i,e] of dark.labels.entries())assert(ratios[i]>=4.5,JSON.stringify(e));
      for(const e of [...dark.labels,...dark.frames])assert(+e.bg.match(/\d+/)[0]<100,JSON.stringify(e));
      assert.notEqual(dark.border,light.border);assert.notEqual(dark.outline,light.outline);
      assert.deepEqual(dark.markers,light.markers);
      assert.deepEqual(dark.labels.map(e=>e.height),light.labels.map(e=>e.height));
      for(const [type] of panels){
        const cells=page.locator('.solver-'+type+' .react-grid-Cell__value');
        const colors=()=>cells.evaluateAll(es=>es.map(e=>getComputedStyle(e).backgroundColor));
        const [normal,selected]=await colors();assert.notEqual(normal,selected);
        await cells.first().hover();const [hover]=await colors();
        assert.notEqual(hover,normal);assert.notEqual(hover,selected);
        await cells.last().hover();assert.deepEqual(await colors(),[normal,selected]);
      }
      const v2=page.locator('.solver-v2-panel tbody td');
      const v2Colors=()=>v2.evaluateAll(es=>es.map(e=>getComputedStyle(e).backgroundColor));
      const [active,changed]=await v2Colors();
      assert.notEqual(active,changed);
      await v2.first().hover();assert.deepEqual(await v2Colors(),[active,changed]);
      await v2.last().hover();const [,hover]=await v2Colors();
      assert.notEqual(hover,changed);assert.notEqual(hover,active);
      await page.mouse.move(0,0);
      await page.locator('.solver-active-route').evaluate(e=>e.classList.add('solver-active-route_isRowsSelected'));
      const totals=(await read()).labels.filter(e=>e.name==='solver-data-grid__footer-cell');
      assert.notEqual(totals[0].bg,totals[1].bg);assert(contrast(totals[1].fg,totals[1].bg)>=4.5);
      await page.locator('.solver-active-route').evaluate(e=>e.classList.remove('solver-active-route_isRowsSelected'));
      await theme('light');assert.deepEqual(await read(),light);
      await theme('dark');assert.deepEqual(await read(),dark);
    }
    return {light,min:Math.min(...ratios),title:ratios[0],count:ratios.length};
  }finally{await page.close()}
}
module.exports={checkPlanning};
