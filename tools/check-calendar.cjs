'use strict';
// A separate page from the single-day solver, even when both use react-data-grid.
const assert=require('node:assert/strict');
const path=require('node:path');
const v2='calendar-solution-viewer-v2';
const panels=[
  ['calendar-routes','Маршруты','Сотрудник','route','active'],
  ['calendar-active-route','Посещения','Локация','order','selected'],
  ['calendar-dropped-locations','Нераспределённые посещения','Локация','location','selected'],
  ['metrics','Результаты планирования','Длительность']
];
function panel([block,title,column,kind,selected],modern){
  const prefix=modern?v2+'-'+block.replace(/^calendar-/,''):block;
  const row=kind?prefix+'__'+(modern&&kind!=='route'?'row':kind):'';
  const marker=kind==='route'?'<i class="'+prefix+'__employee-color"></i>':'';
  const line=(name,state='')=>{
    const classes=state?row+' '+row+'_'+state:row;
    const content=`<div class="react-grid-Cell"><div class="react-grid-Cell__value">${marker}${name}</div></div>`;
    return modern?`<div class="react-grid-Row ${classes}">${content}</div>`:
      `<div class="${classes}"><div class="react-grid-Row">${content}</div></div>`;
  };
  const data=kind?line(column+' 01')+line(column+' 02',selected)+
    (modern?line(column+' 03','draft-affected'):''):line('2 ч 15 мин');
  const footer=kind?`<div class="solution-viewer-data-grid__footer"><div class="solution-viewer-data-grid__footer-cell">
    <span class="calendar-footer-cell">Итого · ${modern?3:2}</span></div></div>`:'';
  const grid=`<div class="solution-viewer-data-grid"><div class="react-grid-HeaderCell">${column}</div>
    ${data}${footer}</div>`;
  const count=kind?`<span class="bb-ui-counter bb-ui-counter_theme_light ${prefix}__counter">${modern?3:2}</span>`:'';
  if(modern)return `<div class="react-grid-item ${v2}-grid__item"><div class="${v2}-panel ${prefix}">
    <div class="${v2}-panel__sidebar"><span class="${v2}-panel__sidebar-counter">${count}</span></div>
    <div class="${v2}-panel__content">${grid}</div></div></div>`;
  return `<div class="react-grid-item"><section class="${block}">
    <header class="${block}__header"><h3 class="${block}__title calendar-panel-drag-handle">${title}</h3>${count}
    <span class="calendar-column-settings__gear"><button class="bb-ui-gear-button">⚙</button></span></header>
    ${grid}</section></div>`;
}
const fixture=`<!doctype html><html lang="ru"><style>
  body{margin:0;color:#262c33;font:14px Arial}
  .solution-viewer,.${v2}{background:white;padding:16px;min-height:290px}
  .calendar-grid-layout,.${v2}-grid__layout{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}
  .react-grid-item{background:white;border:2px solid #e4e6ea;min-height:205px;border-radius:4px}
  .${v2}-grid__item{outline:1px solid #e4e6ea;border:none}
  .${v2}-panel{display:flex;background:white}
  .${v2}-panel__sidebar{padding:10px;color:#7d8a99;border-right:1px solid #ddd}
  .${v2}-panel__content{flex:1}
  .${v2}-header-layout{background:white;border-bottom:1px solid #ddd}
  h1{font-size:21px;color:#262c33;margin:0 0 14px}
  header{display:flex;align-items:center;gap:8px;padding:0 12px;height:40px}
  h3{margin:0;color:#262c33;font-size:14px}
  .bb-ui-counter_theme_light{border-radius:12px;background:#e2eeff;color:#262c33;padding:2px 6px}
  .calendar-column-settings__gear{margin-left:auto}
  .bb-ui-gear-button{color:#c1cbd2;background:transparent;border:0}
  .react-grid-HeaderCell,.react-grid-Cell__value,.calendar-footer-cell{padding:8px 12px}
  .react-grid-HeaderCell{color:#7d8a99;background:#fafafa}
  .solution-viewer-data-grid__footer{position:sticky;bottom:0;background:#f5f6f7;color:#7d8a99;font-weight:bold}
  .${v2} .solution-viewer-data-grid__footer{background:white;border-top:1px solid #ddd}
  .calendar-active-route_isRowsSelected .solution-viewer-data-grid__footer-cell,
  .${v2}-dropped-locations_multiselect .solution-viewer-data-grid__footer-cell{background:#e2eeff}
  i{display:inline-block;width:10px;height:10px;background:#23af92;border-radius:50%;margin-right:8px}
  .${v2}-date-range-filter__overlay,.${v2}-weeks-selector__trigger,.${v2}-weekday-selector__day,
  .filters-overlay__body,.employees-picker__list>div{background:white;color:#262c33}
  .${v2}-metric-delta_improved{color:green}.${v2}-metric-delta_worsened{color:red}
</style><body>
<div class="solution-viewer"><div class="solution-viewer__container" data-test-anchor="calendar-task-page-view">
  <div class="solution-viewer-header"><h1 class="solution-viewer-header__title">Планирование</h1></div>
  <div class="calendar-grid-layout">${panels.map(p=>panel(p,false)).join('')}</div></div></div>
<div class="${v2}"><div class="${v2}-header-layout"><h1 class="${v2}-header-layout__title">Планирование</h1></div>
  <div class="${v2}-grid__layout">${panels.map(p=>panel(p,true)).join('')}</div>
  <span class="${v2}-metric-delta ${v2}-metric-delta_improved">+1</span>
  <span class="${v2}-metric-delta ${v2}-metric-delta_worsened">−1</span></div>
<div class="filters-overlay__overlay-content"><div class="filters-overlay__body">Фильтры</div></div>
<div class="employees-picker__list"><div>Сотрудник 01</div></div>
<div class="${v2}-date-range-filter__overlay"><button class="${v2}-weeks-selector__trigger">Неделя</button>
  <button class="${v2}-weekday-selector__day">Пн</button>
  <button class="${v2}-weekday-selector__day ${v2}-weekday-selector__day_selected">Вт</button></div>
<div class="metrics__title" id="unrelated" style="color:#334455">Другой экран</div></body></html>`;

async function checkCalendar(browser,dir,contrast,reference){
  const page=await browser.newPage({viewport:{width:1080,height:1100},serviceWorkers:'block'});
  try{
    await page.route('**/*',r=>r.abort());
    await page.setContent(fixture);
    for(const file of ['theme.css','cabinet.css'])await page.addStyleTag({path:path.join(dir,file)});
    const read=(mode,active=true)=>page.evaluate(([mode,active])=>{
      document.documentElement.dataset.rqTheme=mode;
      document.documentElement.toggleAttribute('data-rq-cabinet',active);
      const sample=e=>{
        let base=e;
        while(base.parentElement&&getComputedStyle(base).backgroundColor==='rgba(0, 0, 0, 0)')base=base.parentElement;
        const css=getComputedStyle(e);
        return {name:e.className,bg:getComputedStyle(base).backgroundColor,fg:css.color,height:e.offsetHeight};
      };
      const list=s=>Array.from(document.querySelectorAll(s),sample);
      return {
        frames:list('.solution-viewer,.solution-viewer-header,.react-grid-item,.solution-viewer-data-grid,'+
          '.calendar-solution-viewer-v2,.calendar-solution-viewer-v2-panel,.calendar-solution-viewer-v2-panel__sidebar,'+
          '.calendar-solution-viewer-v2-header-layout,.calendar-solution-viewer-v2-date-range-filter__overlay'),
        labels:list('h1,h3,.bb-ui-counter,.bb-ui-gear-button,.react-grid-HeaderCell,.react-grid-Cell__value,'+
          '.calendar-footer-cell,.calendar-solution-viewer-v2-metric-delta,.filters-overlay__body,.employees-picker__list>div,'+
          '.calendar-solution-viewer-v2-weeks-selector__trigger'),
        weekdays:list('.calendar-solution-viewer-v2-weekday-selector__day'),
        edges:[getComputedStyle(document.querySelector('.calendar-grid-layout .react-grid-item')).borderTopColor,
          getComputedStyle(document.querySelector('.calendar-solution-viewer-v2-grid__item')).outlineColor],
        markers:list('i').map(e=>e.bg),unrelated:getComputedStyle(document.querySelector('#unrelated')).color
      };
    },[mode,active]);
    const light=await read('light');
    assert.deepEqual(await read('dark',false),light);
    const dark=await read('dark');
    const samples=[...dark.frames,...dark.labels];
    const bright=samples.filter(e=>+e.bg.match(/\d+/)[0]>=100);
    const ratios=dark.labels.map(e=>contrast(e.fg,e.bg));
    assert.equal(dark.labels.filter(e=>e.name.includes('calendar-panel-drag-handle')).length,4);
    assert.equal(dark.frames.filter(e=>e.name.includes('react-grid-item')).length,8);
    if(!reference){
      assert.deepEqual(bright,[]);
      assert.notEqual(dark.weekdays[0].bg,dark.weekdays[1].bg);
      for(const day of dark.weekdays)assert(contrast(day.fg,day.bg)>=4.5);
      for(const [i,e] of dark.labels.entries())assert(ratios[i]>=4.5,JSON.stringify(e));
      for(const [i,edge] of dark.edges.entries())assert.notEqual(edge,light.edges[i]);
      assert.deepEqual(dark.markers,light.markers);assert.equal(dark.unrelated,light.unrelated);
      assert.deepEqual(dark.frames.map(e=>e.height),light.frames.map(e=>e.height));
      const deltas=dark.labels.filter(e=>e.name.includes('metric-delta'));
      assert.notEqual(deltas[0].fg,deltas[1].fg);
      for(const [block] of panels.slice(0,3)){
        for(const name of [block,block.replace('calendar-',v2+'-')]){
          const cells=page.locator('.'+name+' .react-grid-Cell__value');
          const colors=()=>cells.evaluateAll(es=>es.map(e=>getComputedStyle(e).backgroundColor));
          const initial=await colors();
          assert.equal(initial.length,name===block?2:3);
          assert.equal(new Set(initial).size,initial.length,name);
          await cells.nth(1).hover();assert.deepEqual(await colors(),initial);
          await cells.first().hover();assert(!initial.includes((await colors())[0]),name);
        }
      }
      await page.mouse.move(0,0);
      for(const [name,state] of [['calendar-active-route','isRowsSelected'],[v2+'-dropped-locations','multiselect']]){
        const container=page.locator('.'+name);
        const total=container.locator('.solution-viewer-data-grid__footer-cell');
        const bg=()=>total.evaluate(e=>getComputedStyle(e).backgroundColor);
        const normal=await bg();
        await container.evaluate((e,c)=>e.classList.add(c),name+'_'+state);
        assert.notEqual(await bg(),normal);
        assert(contrast(await total.evaluate(e=>getComputedStyle(e).color),await bg())>=4.5);
        await container.evaluate((e,c)=>e.classList.remove(c),name+'_'+state);
      }
      assert.deepEqual(await read('light'),light);
      assert.deepEqual(await read('dark'),dark);
      await page.locator('.solution-viewer').evaluate(e=>e.remove());
      const popovers=page.locator('.filters-overlay__body,.employees-picker__list>div');
      assert.deepEqual(await popovers.evaluateAll(es=>es.map(e=>getComputedStyle(e).backgroundColor)),
        ['rgb(255, 255, 255)','rgb(255, 255, 255)']);
    }
    return {light,bright:bright.length,min:Math.min(...ratios),count:ratios.length};
  }finally{await page.close()}
}
module.exports={checkCalendar,fixture};
