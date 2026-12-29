'use strict';
// Local planner portals. Only the public UI structure is modelled. No export API or real data.
const assert=require('node:assert/strict');
const path=require('node:path');
const cal='calendar-solution-viewer-v2',sol='solver-v2';
const panels={};
const title=text=>`<h3>${text}</h3>`;
const reset='<button class="bb-ui-button bb-ui-button_priority_secondary">Сбросить</button>';
function popup(name,html){
  panels[name]=`<div class="bb-ui-tooltip" role="tooltip"><div class="bb-ui-tooltip-arrow">
    <i class="bb-ui-tooltip__icon"><svg width="22" height="10"><path fill="currentColor" d="M0 10L11 0L22 10Z"/></svg></i>
    </div><div class="bb-ui-tooltip-content"><div class="bb-ui-tooltip-inner">${html}</div></div></div>`;
}
const chip='<button class="bb-ui-chips-picker">Зона А</button><button class="bb-ui-chips-picker bb-ui-chips-picker_picked">Зона Б</button>';
for(const root of ['column-settings-overlay',sol+'-columns-settings-overlay','calendar-column-settings-overlay','calendar-columns-settings']){
  popup(root,`<div class="${root}${root==='calendar-columns-settings'?'__overlay':''}">
    <div class="${root}__${root.startsWith(sol)?'additional-settings':'filter'}">Группировать заказы</div>
    <div class="bb-ui-columns-settings-row">Адрес клиента <span class="bb-ui-toggle-switch__switch"></span></div>
    <div class="${root}__footer"><button class="button-v2 button-v2_shape_edge button-v2_priority_secondary">Сбросить</button></div></div>`);
}
for(const type of ['zones','search','filter','view']){
  for(const plan of (type==='filter'||type==='view')?[sol]:[sol,cal]){
    const block=plan+'-'+type;
    const prefix=plan===sol?'solver-v2-overlay':block;
    const body={
      zones:`<div class="${block}__item"><span class="${block}__item-content"><i class="${block}__color-icon" style="color:#37b86e">●</i> Центр</span></div>`,
      search:`<div class="bb-ui-search-input__control"><input placeholder="Поиск"></div>
        <div class="bb-ui-search-input__menu"><div class="bb-ui-search-input__option">Маршрут <span class="${block}__option-meta">А</span></div></div>`,
      filter:chip,view:`<button class="solver-v2-grid-preset-button solver-v2-grid-preset-button_selected">▥</button>
        <button class="solver-v2-grid-preset-button">▤</button>`
    }[type];
    const label={zones:'Геозоны',search:'Поиск',filter:'Фильтр по тегу',view:'Вид интерфейса'}[type];
    popup(block,`<div class="${plan===sol?prefix:block+'__overlay'}"><div class="${prefix}__content">
      <div class="${prefix}__section"><span class="${prefix}__section-title">${label}</span>${body}</div></div>
      ${type==='view'||type==='filter'?'':reset}</div>`);
  }
}
popup('calendar-filters',`<div class="${cal}-additional-filters__body"><div class="bb-ui-cell bb-ui-cell_priority_primary">
  <div class="bb-ui-cell__cell-title">Вид карты</div><div class="${cal}-additional-filters__description">Показать линии маршрута</div>
  <span class="bb-ui-shortcut__container"><span class="bb-ui-shortcut__shortcut">Opt + L</span></span></div></div>${reset}`);
popup('calendar-dates',`<div class="${cal}-date-range-filter__overlay">
  <div class="${cal}-date-range-filter__title">Фильтр по датам</div>
  <button class="${cal}-weeks-selector__trigger">Все недели</button></div>`);
popup('employees',`<div class="${cal}-employees-filter__overlay-content"><div class="${cal}-employees-filter__list">
  <div style="background:white"><div class="${cal}-employees-filter__list-item">Сотрудник А</div></div></div></div>`);
popup('legacy-filter','<div class="tags-filter__container"><div class="tags-filter__overlay_title">Фильтр по тегу</div>'+chip+
  '<span class="bb-ui-shortcut__container"><span class="bb-ui-shortcut__shortcut">Alt + C</span></span></div>');
const card=(label,caption,disabled='')=>`<button class="bb-ui-export-big-button" ${disabled}>
  <span class="bb-ui-export-big-button__container"><span class="bb-ui-export-big-button__icon">↗</span>
  <span class="bb-ui-export-big-button__text-title">${label}</span><span></span>
  <span class="bb-ui-export-big-button__text-subTitle">${caption}</span></span></button>`;
const choices=`<span class="bb-ui-counter bb-ui-counter_theme_light">1 / 1</span>
  <div class="choices">${card('Мониторинг','Маршруты и заказы')}${card('JSON','Файл с решением')}
  ${card('Внутренние системы','Для интеграции')}${card('Решение в Excel','Таблица маршрутов','disabled')}</div>`;
const dropdown=`<div class="bb-ui-drop-down"><div class="bb-ui-drop-down__control">
  <div class="bb-ui-drop-down__single-value">Согласован</div></div><div class="bb-ui-drop-down__menu">
  <div class="bb-ui-drop-down__option bb-ui-drop-down__option--is-focused">Не согласован</div></div></div>`;
function dialog(name,root,heading,body){
  const content=`<div class="${root}">${title(heading)}${body}</div>`;
  const modal=root==='export-modal__content'?`<div class="export-modal">${content}</div>`:content;
  panels[name]=`<div role="dialog" tabindex="-1">${modal}</div>`;
}
const standard=sol+'-export-modal',calendar=cal+'-export-modal';
dialog('export',standard,'Экспортировать',choices+'<div class="solver-v2-duplicate-header-switcher">Данные маршрута на каждой странице</div>');
dialog('calendar-export',calendar,'Экспортировать',choices+
  '<a class="styled-link calendar-solution-viewer-v2-export-dashboard__task-download-link" href="#test">Скачать задачу</a>'+
  '<div class="calendar-solution-viewer-v2-export-dashboard__options"><div role="alert">Ошибка выгрузки</div></div>');
dialog('monitoring',standard,'Экспорт в Мониторинг',`
  <div class="solver-v2-export-monitoring__summary"><span class="solver-v2-export-monitoring__summary-title">Заказы</span>
    <strong class="solver-v2-export-monitoring__summary-value">15</strong><i class="success">✓</i></div>
  <div class="solver-v2-export-monitoring__summary-fieldset-label">Статус заказов</div>${dropdown}
  <div class="solver-v2-export-monitoring__summary-status-message solver-v2-export-monitoring__summary-status-message_error">Ошибка проверки</div>
  <div class="solver-v2-export-warning">Проверьте <a href="#depot">склад</a></div>`);
dialog('calendar-monitoring',calendar,'Экспорт в Мониторинг',`<dl class="${cal}-export-to-monitoring__row"><dt>Дата</dt>
  <dd class="${cal}-export-to-monitoring__value">Понедельник</dd></dl><span class="${cal}-export-to-monitoring-footer__error">Ошибка проверки</span>`);
dialog('json',standard,'Экспортировать в JSON',`<div class="solver-v2-export-json__caption">Ссылка на решение</div>
  <div class="solver-v2-export-json__url-container">example.invalid/solution</div>
  <button class="bb-ui-button bb-ui-button_priority_primary">Скачать JSON</button>`);
for(const error of [true,false]){
  dialog(error?'failed':'internal',standard,'Экспорт во внутренние системы',`<div class="solver-v2-export-internal${error?' solver-v2-export-internal_error':''}">
    <span class="solver-v2-export-internal__text">${error?'Не удалось получить решение':'Решение сохранено'}</span></div>`);
}
dialog('old-export','export-modal__content','Экспортировать',choices+'<span class="internal-export__status-text">Решение сохранено</span>');
dialog('old-calendar','export-dashboard','Экспортировать',choices);
dialog('old-monitoring','export-to-monitoring','Экспорт в Мониторинг','<div class="export-to-monitoring__row">Заказы</div>');
const fixture=`<!DOCTYPE html><html lang="ru"><meta charset="utf-8"><style>
  body{margin:0;font:14px/1.5 Arial;background:#fafafa}
  nav{padding:10px}button{font:inherit;border:0;border-radius:8px;cursor:pointer;padding:7px 12px}
  nav button{margin:2px;font-size:12px}
  .bb-ui-tooltip,[role=dialog]{width:350px;margin:12px auto}
  [role=dialog]{width:540px}
  .bb-ui-tooltip__icon{display:flex;color:white;justify-content:center}
  .bb-ui-tooltip-content,[role=dialog]>div:not(.export-modal),.export-modal__content{background:white;border-radius:16px;overflow:clip}
  [role=dialog]>div:not(.export-modal),.export-modal__content{padding:24px}
  h3{margin:0 0 16px;font-size:20px}
  .solver-v2-overlay,.${cal}-zones__overlay,.${cal}-search__overlay{background:#eee}
  .solver-v2-overlay__section,.${cal}-zones__section,.${cal}-search__section,.${cal}-additional-filters__body,
    .tags-filter__overlay_title{background:white;padding:16px}
  [class$="__section-title"]{display:block;font-weight:600;margin-bottom:10px}
  [class$="__filter"],[class$="__additional-settings"],.bb-ui-columns-settings-row{border-bottom:1px solid #eee;padding:12px 16px}
  .bb-ui-toggle-switch__switch{float:right;background:white;border-radius:50%;width:14px;height:14px}
  .bb-ui-cell_priority_primary,.bb-ui-cell__cell-title,.${cal}-additional-filters__description{color:#262c33}
  .styled-link{color:#07f}
  .button-v2_shape_edge:disabled{border-top:1px solid #f5f6f7}
  .button-v2_priority_secondary,.button-v2_priority_secondary:disabled,.bb-ui-button_priority_secondary{
    background:white;color:#07f;border-radius:0;width:100%;padding:12px}
  .solver-v2-grid-preset-button{background:transparent;color:#07f;font-size:20px;margin-right:8px}
  .solver-v2-grid-preset-button_selected,.solver-v2-grid-preset-button:hover,.bb-ui-counter_theme_light{background:#e2efff;color:#1260ac}
  .bb-ui-counter{padding:2px 6px;border-radius:12px}
  .bb-ui-chips-picker{border:1px solid silver;margin-right:6px}
  .bb-ui-shortcut__container,.bb-ui-shortcut__shortcut,.solver-v2-export-json__url-container{background:#eee;color:#262c33}
  .solver-v2-search__option-meta,.solver-v2-export-json__caption,.bb-ui-export-big-button__text-subTitle{color:#7d8b9b}
  .solver-v2-export-json__url-container{border:1px solid #eee;border-radius:8px;padding:10px;margin:6px 0 16px}
  .choices{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:16px 0}
  .bb-ui-export-big-button{background:white;border:1px solid #e2efff;padding:14px;text-align:left}
  .bb-ui-export-big-button__container{display:grid;grid-template-columns:18px auto;gap:6px}
  .bb-ui-export-big-button__icon{color:#07f}
  .bb-ui-export-big-button__text-title,.solver-v2-duplicate-header-switcher,.internal-export__status-text{color:#262c33}
  .bb-ui-export-big-button:hover .bb-ui-export-big-button__text-title{color:#3291ff}
  .bb-ui-export-big-button:disabled{background:#eee}
  .solver-v2-export-warning{background:#fdeeee}
  .solver-v2-export-monitoring__summary,.${cal}-export-to-monitoring__row,.export-to-monitoring__row{
    display:flex;justify-content:space-between;border-bottom:1px solid #eee;padding:10px 0}
  .success{color:#37ba7e}
  .ymaps3x0-react--control-button,.bb-ui-drop-down,.bb-ui-drop-down__control,.bb-ui-drop-down__option{background:white;color:#262c33}
</style><body>
<div class="app"><div class="solver-v2-map"><button class="ymaps3x0-react--control-button ymaps3x0-react--zoom-control-in">+</button></div>
<div class="calendar-solution-viewer-v2-map"><button class="ymaps3x0-react--control-button ymaps3x0-react--zoom-control-out">−</button></div></div>
<nav>${Object.keys(panels).map(k=>`<button data-open="${k}">${k}</button>`).join('')}</nav>
<div class="other"><i class="bb-ui-tooltip__icon"></i><button class="button-v2_priority_secondary">Другой раздел</button></div>
<main></main>
${Object.entries(panels).map(([k,html])=>`<template id="${k}">${html}</template>`).join('')}
<script>
  const portal=document.querySelector('main');
  document.querySelector('nav').onclick=e=>{
    if(e.target.dataset.open)portal.replaceChildren(document.getElementById(e.target.dataset.open).content.cloneNode(true));
  };
  document.onkeydown=e=>{if(e.key==='Escape')portal.replaceChildren()};
</script></body></html>`;

async function checkMenus(browser,dir,contrast,reference=false){
  const page=await browser.newPage({viewport:{width:960,height:850},serviceWorkers:'block',offline:true});
  try{
    await page.route('**/*',r=>r.abort());
    await page.setContent(fixture);
    const set=(theme,active=true)=>page.evaluate(([v,on])=>{
      document.documentElement.dataset.rqTheme=v;
      document.documentElement.toggleAttribute('data-rq-cabinet',on);
    },[theme,active]);
    const read=()=>page.evaluate(()=>{
      const sample=e=>{
        let parent=e;
        while(parent.parentElement&&getComputedStyle(parent).backgroundColor==='rgba(0, 0, 0, 0)')parent=parent.parentElement;
        return [e.className||e.tagName,getComputedStyle(e).color,getComputedStyle(parent).backgroundColor];
      };
      return [...document.querySelectorAll('main *')].filter(e=>
        [...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())).map(sample);
    });
    const css=(selector,prop='backgroundColor')=>page.locator(selector).evaluate((e,k)=>getComputedStyle(e)[k],prop);
    const open=async key=>{
      await page.locator('[data-open="'+key+'"]').click();
      await page.locator('main > div').waitFor({state:'visible'});
    };
    const close=async()=>{
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('main > div').count(),0);
    };
    const other=()=>css('.other button');
    const pristine=await other();
    const light={},failures=[];
    let min=Infinity,bright=0,count=0;
    for(const file of ['theme.css','cabinet.css'])await page.addStyleTag({path:path.join(dir,file)});
    await set('dark');
    inspect('zoom',await page.locator('.app button').evaluateAll(nodes=>nodes.map(e=>
      [e.className,getComputedStyle(e).color,getComputedStyle(e).backgroundColor])));
    function inspect(key,pairs){
      for(const [name,fg,bg] of pairs){
        if(name==='success'||name.endsWith('__color-icon'))continue;
        count++;
        const ratio=contrast(fg,bg);
        min=Math.min(min,ratio);
        if(contrast('rgb(0, 0, 0)',bg)>5&&name!=='bb-ui-button bb-ui-button_priority_primary')bright++;
        if(ratio<4.5)failures.push({key,name,fg,bg,ratio});
      }
    }
    for(const key of Object.keys(panels)){
      await open(key);
      await set('dark',false);const native=await read();
      await set('light');light[key]=await read();assert.deepEqual(light[key],native,key+' light');
      await set('dark');const dark=await read();inspect(key,dark);
      assert.equal(await other(),pristine);
      if(!reference){
        const body=page.locator('main .bb-ui-tooltip-content');
        if(await body.count()){
          assert.equal(await css('main .bb-ui-tooltip'),'rgba(0, 0, 0, 0)',key+' corners');
          assert.equal(await css('main .bb-ui-tooltip__icon','color'),await css('main .bb-ui-tooltip-content'),key+' arrow');
          assert.equal(await css('main .bb-ui-tooltip__icon path','fill'),await css('main .bb-ui-tooltip-content'),key+' SVG');
        }else assert.equal(await css('main [role=dialog]'),'rgba(0, 0, 0, 0)',key+' modal');
      }
      if(key.includes('columns-settings')||key.includes('column-settings')){
        const button=page.locator('main button');
        const initial=await css('main button');
        await button.hover();inspect(key+' hover',await read());
        if(!reference)assert.notEqual(await css('main button'),initial);
        await button.evaluate(e=>e.disabled=true);inspect(key+' disabled',await read());
        if(!reference){
          assert.notEqual(await css('main button'),initial);
          assert.equal(await css('main button','borderTopColor'),'rgb(55, 70, 90)');
        }
        assert.equal(await css('main .bb-ui-toggle-switch__switch'),'rgb(255, 255, 255)');
      }
      if(key==='export'||key==='calendar-export'){
        const card=page.locator('main .bb-ui-export-big-button').first();
        const idle=await card.evaluate(e=>getComputedStyle(e).backgroundColor);
        await card.hover();inspect(key+' hover',await read());
        if(!reference)assert.notEqual(await card.evaluate(e=>getComputedStyle(e).backgroundColor),idle);
        await page.keyboard.press('Tab');await card.focus();
        if(!reference)assert.equal(await card.evaluate(e=>getComputedStyle(e).outlineStyle),'solid');
      }
      if(!reference){
        if(key.endsWith('-zones'))assert.equal(await css('main [class$="__color-icon"]','color'),'rgb(55, 184, 110)');
        if(key.endsWith('-view')){
          const buttons=page.locator('main button');
          await buttons.last().hover();
          assert.notEqual(await css('main button:first-of-type'),await css('main button:last-of-type'));
        }
        if(key==='monitoring')assert.equal(await css('.success','color'),'rgb(55, 186, 126)');
        if(key==='calendar-export')assert.equal(await css('main [role=alert]','color'),'rgb(255, 165, 154)');
        if(key==='failed'||key==='internal')assert.equal(await css('.solver-v2-export-internal__text','color'),
          key==='failed'?'rgb(255, 165, 154)':'rgb(125, 234, 202)');
        await close();await open(key);assert.deepEqual(await read(),dark,key+' reopened');
        await set('light');assert.deepEqual(await read(),native,key+' reset');
      }
      await close();
    }
    if(!reference){
      assert.deepEqual(failures,[]);
      assert.equal(bright,0);
    }
    return {light,stats:{panels:Object.keys(panels).length,samples:count,min,bright,lowContrast:failures.length}};
  }finally{await page.close()}
}
module.exports={checkMenus,fixture,panels};
