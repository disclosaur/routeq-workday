'use strict';
// Synthetic route only. Keep the time control outside .courier-map like the host app.
const assert=require('node:assert/strict');
const path=require('node:path');
const section=(title,rows)=>`<section class="courier-route-details__section courier-route-details__section_isOpen">
  <div class="courier-route-details__header"><b class="courier-route-details__title">${title}</b>
  <span class="courier-route-details__chevron-hint">Свернуть</span></div>
  <div class="courier-route-details__content">${rows.map(([key,value])=>`<div class="courier-route-details__item">
    <span class="courier-route-details__label">${key}</span><span class="courier-route-details__value">${value}</span></div>`).join('')}</div>
</section>`;
const gridRow=(state,values)=>`<div class="react-grid-Row ${state}">${values.map((v,i)=>`<div class="react-grid-Cell ${i?'':'react-grid-Cell--frozen rdg-last--frozen'}">
  <span class="react-grid-Cell__value">${v||'<span class="empty-cell">—</span>'}</span></div>`).join('')}</div>`;
const fixture=`<!doctype html><html lang="ru"><meta charset="utf-8"><style>
body{margin:0;font:14px/1.45 Arial,sans-serif}
.courier{padding:0 20px 36px;background:white}
.courier-map{display:grid;grid-template-columns:320px 1fr}
.courier-route-details{background:#eee}
.courier-route-details__section,.time-control,.styled-data-table__footer{background:white}
.courier-route-details__header,.courier-route-details__item,.time-control{display:flex;align-items:center;justify-content:space-between;padding:11px 16px}
.courier-route-details__item{color:#27303b}
.courier-route-details__item:nth-child(odd){background:#f5f6f7}
.courier-route-details__label,.empty-cell,.styled-data-table__header-title{color:#92a1b4}
.courier-route-details__chevron-hint{color:#0078ff}
.bb-ui-toggle-switch__input_checked{display:block;width:31px;height:18px;border-radius:10px;background:#0078ff}
.bb-ui-toggle-switch__switch{display:block;width:14px;height:14px;background:white;border-radius:50%;transform:translate(15px,2px)}
.tracks-on-map__sample{display:inline-block;width:36px;border-radius:2px;height:4px;vertical-align:middle}
.courier-map__map{background:#10151d;position:relative;overflow:hidden}
.diagram{width:100%;height:100%;position:absolute}
.pin{background:white;color:#111;position:absolute;border:2px solid #0078ff;padding:3px 8px;border-radius:20px;font-weight:bold}
.controls{position:absolute;right:14px;top:14px;display:flex;gap:8px}
.stack{top:auto;bottom:14px;flex-direction:column;text-align:center;font-size:18px}
.control{background:#fff;color:#222;padding:6px 10px;border-radius:5px}
.ymaps-2-1-79-traffic__icon{display:inline-block;width:12px;height:12px;background:#56c88d;border-radius:50%}
.ymaps-2-1-79-listbox__button-text,.ymaps-2-1-79-float-button-text{color:#111!important}
.ymaps-2-1-79-zoom__icon{color:#444}
.time-control{gap:16px}
.time-control_disabled{opacity:.4;pointer-events:none;filter:grayscale(1)}
.time-control__slider{position:relative;flex:1;height:8px}
.time-control__slider-rail,.time-control__slider-track{background:#eef1f5;border-radius:10px;height:100%;position:absolute;width:100%}
.time-control__slider-track{width:65%;background:#c2dfff}
.time-control__slider-handle{position:absolute;left:65%;top:50%;transform:translate(-50%,-50%);width:18px;height:18px;background:#438afc;border:2px solid white;border-radius:50%;outline:none}
.time-control__prev-step,.time-control__next-step,.time-info_timezone_server{color:#c6d0dc}
.courier-route__route-settings,.styled-data-table__footer{padding:16px}
.react-grid-HeaderRow,.react-grid-Row{display:grid;grid-template-columns:60px 1fr 1fr 1fr 1fr}
.react-grid-Cell,.react-grid-HeaderCell{padding:10px 16px;border-bottom:1px solid #eee}
</style><body><main class="content"><div class="courier" data-test-anchor="single-courier-page-view"><div class="courier-route">
<div class="courier-route__map"><div class="courier-map"><div class="courier-route-details">
${section('Курьер',[
  ['Логин в приложении','demo'],['Телефон курьера','—'],['Время старта','08:00'],
  ['Отправка SMS','<span class="bb-ui-toggle-switch__input bb-ui-toggle-switch__input_checked"><i class="bb-ui-toggle-switch__switch"></i></span>'],
  ['Часовой пояс склада','UTC+3']])}
${section('Последняя координата',[['По часам курьера','11:30'],['Проезд по GPS','<i class="tracks-on-map__sample" style="background:#8542ff"></i>']])}
</div><div class="courier-map__map">
<svg class="diagram" viewBox="0 0 640 360" preserveAspectRatio="none" fill="none">
  <path stroke="#283441" stroke-width="4" d="M0 50L650 280M50 0L260 360M180 0L390 360M300 0L510 360M0 265L480 0M120 360L640 70M300 360L640 180"/>
  <path class="track" stroke="#8542ff" stroke-width="5" d="M144 78L199 173L291 121L331 189L372 165L430 266L494 231"/>
</svg><span class="pin" style="left:20%;top:14%">1</span><span class="pin" style="left:43%;top:26%">2</span><span class="pin" style="left:74%;top:57%">3–4</span>
<div class="controls"><div class="control ymaps-2-1-79-float-button"><i class="ymaps-2-1-79-traffic__icon"></i> <span class="ymaps-2-1-79-float-button-text">Пробки</span></div>
<div class="control ymaps-2-1-79-listbox__button"><span class="ymaps-2-1-79-listbox__button-text">Слои ⌄</span></div></div>
<div class="controls stack"><div class="control ymaps-2-1-79-zoom__plus"><b class="ymaps-2-1-79-zoom__icon">+</b></div>
<div class="control ymaps-2-1-79-zoom__minus"><b class="ymaps-2-1-79-zoom__icon">−</b></div>
<div class="ymaps-control-container"><div class="control ymaps-control courier-map__map-control"><span data-test-anchor="show-courier">⌖</span></div></div></div>
</div></div><div class="time-control__container"><div class="time-control">
<div class="time-control__slider time-control__time-slider"><div class="time-control__slider-rail"></div><div class="time-control__slider-track"></div>
<div class="time-control__slider-handle" role="slider" tabindex="0"></div></div>
<b class="time-control__prev-step">←</b><b class="time-control__next-step">→</b>
<div class="time-control__time-container"><div class="time-info">11:30:00</div><div class="time-info time-info_timezone_server">11:30:15</div></div>
</div></div></div>
<div class="courier-route__route-settings"><b>Демонстрационный маршрут</b></div>
<div class="courier-route-table-v2"><div class="react-grid-HeaderRow">
${['#','Заказ','Статус','Комментарий','Время'].map(h=>`<div class="react-grid-HeaderCell"><span class="styled-data-table__header-title">${h}</span></div>`).join('')}
</div>${gridRow('courier-route-row-render_isFinished',[1,'А','Доставлен','','09:00'])}
${gridRow('row-selected',[2,'Б','Доставлен','','10:10'])}
${gridRow('',[3,'В','В пути','',''])}
<div class="styled-data-table__footer">Добавить заказ</div></div>
</div></div></main><div hidden><img class="courier-route-details-photo-gallery__photo"><div class="time-control"></div>
<div class="courier-map"><div class="courier-map__map"><div class="ymaps-2-1-79-float-button" style="background:white">
<b class="ymaps-2-1-79-zoom__icon">+</b></div></div></div></div></body></html>`;

async function checkRoute(browser,dir,contrast,reference){
  const page=await browser.newPage({viewport:{width:1080,height:840},serviceWorkers:'block'});
  try{
    await page.route('**/*',r=>r.abort());
    await page.setContent(fixture);
    const theme=(value,on=true)=>page.evaluate(([v,enabled])=>{
      document.documentElement.dataset.rqTheme=v;
      document.documentElement.toggleAttribute('data-rq-cabinet',enabled);
    },[value,on]);
    const read=()=>page.evaluate(()=>{
      const all=s=>Array.from(document.querySelectorAll(s));
      const css=e=>getComputedStyle(e);
      const bg=e=>css(e).backgroundColor;
      const paper=e=>bg(e)==='rgba(0, 0, 0, 0)'&&e.parentElement?paper(e.parentElement):bg(e);
      const panels=all('.courier,.courier-route-details,.courier-route-details__section,.courier-route-details__header,'+
        '.courier-route-details__item,.time-control__container,.courier-route__map .time-control,.control,.ymaps-control-container,'+
        '.courier-route__route-settings,.styled-data-table__footer');
      const labels=all('.courier-route-details__title,.courier-route-details__chevron-hint,.courier-route-details__label,'+
        '.courier-route-details__value,.time-info,.time-control__prev-step,.time-control__next-step,.styled-data-table__header-title,'+
        '.empty-cell,.ymaps-2-1-79-float-button-text,.ymaps-2-1-79-listbox__button-text,[data-test-anchor="show-courier"],.styled-data-table__footer')
        .filter(e=>e.textContent.trim()).map(e=>[e.className||e.dataset.testAnchor,css(e).color,paper(e)]);
      const preserved=all('.pin,.track,.tracks-on-map__sample,.ymaps-2-1-79-traffic__icon,.bb-ui-toggle-switch__switch,'+
        '.bb-ui-toggle-switch__input,.courier-route-details-photo-gallery__photo,[hidden] .time-control,'+
        '[hidden] .ymaps-2-1-79-float-button,[hidden] .ymaps-2-1-79-zoom__icon').map(e=>{
          const filters=[];
          for(let node=e;node;node=node.parentElement)if(css(node).filter!=='none')filters.push(css(node).filter);
          return [e.textContent,bg(e),e.matches('.pin')?css(e).color:null,css(e).stroke,filters];
        });
      return {labels,preserved,panels:panels.map(paper),size:panels.map(e=>[e.offsetWidth,e.offsetHeight]),
        slider:all('.time-control__slider-rail,.time-control__slider-track,.time-control__slider-handle').map(bg),
        rows:all('.react-grid-Row').map(row=>[row,...row.querySelectorAll('.react-grid-Cell,.react-grid-Cell__value')].map(bg))};
    });
    const base=await read();
    for(const file of ['theme.css','cabinet.css'])await page.addStyleTag({path:path.join(dir,file)});
    await theme('light');const light=await read();
    await theme('dark',false);const native=await read();
    assert.deepEqual(light,base);assert.deepEqual(native,base);
    await theme('dark');const dark=await read();
    const bright=dark.panels.filter(color=>contrast(color,'rgb(0, 0, 0)')>5).length;
    const ratios=dark.labels.map(([label,fg,bg])=>{
      const ratio=contrast(fg,bg);
      if(!reference)assert(ratio>=4.5,`${label}: ${ratio} (${fg} on ${bg})`);
      return ratio;
    });
    if(!reference){
      assert.equal(bright,0);
      assert.deepEqual(dark.size,light.size);
      assert.deepEqual(dark.preserved,light.preserved);
      assert.equal(new Set(dark.slider).size,3);
      for(const color of dark.slider)assert(contrast(color,dark.panels[0])>=3,color);
      const traffic=page.locator('.courier-route__map .ymaps-2-1-79-float-button');
      const background=e=>getComputedStyle(e).backgroundColor;
      const idle=await traffic.evaluate(background);
      await traffic.hover();
      const hover=await traffic.evaluate(background);
      await traffic.evaluate(e=>e.classList.add('ymaps-2-1-79-_checked'));
      assert.equal(new Set([idle,hover,await traffic.evaluate(background)]).size,3);
      assert.deepEqual((await read()).preserved,light.preserved);
      await traffic.evaluate(e=>e.classList.remove('ymaps-2-1-79-_checked'));
      const zoom=page.locator('.courier-route__map .ymaps-2-1-79-zoom__icon').first();
      assert.notEqual(await zoom.evaluate(e=>getComputedStyle(e).filter),'none');
      await page.emulateMedia({forcedColors:'active'});
      assert.equal(await zoom.evaluate(e=>getComputedStyle(e).filter),'none');
      await page.emulateMedia({forcedColors:'none'});
      const [normal,selected]=dark.rows;
      assert.notEqual(normal[0],selected[0]);
      for(const row of dark.rows)assert.equal(new Set(row).size,1,'row and inner cell colours must match');
      await page.locator('.row-selected').hover();
      assert.deepEqual((await read()).rows[1],selected);
      await page.locator('.react-grid-Row').first().hover();
      const hovered=(await read()).rows[0];
      assert.notEqual(hovered[0],normal[0]);assert.equal(new Set(hovered).size,1);
      const cell=page.locator('.react-grid-Cell').first();
      await cell.evaluate(e=>e.classList.add('react-grid-Cell--selected'));
      assert.deepEqual((await read()).rows[0].slice(1,3),[selected[0],selected[0]]);
      await cell.evaluate(e=>e.classList.remove('react-grid-Cell--selected'));
      await page.keyboard.press('Tab');
      assert.equal(await page.locator('.time-control__slider-handle').evaluate(e=>
        e.matches(':focus-visible')&&getComputedStyle(e).outlineStyle!=='none'),true);
      const player=page.locator('.courier-route__map .time-control');
      await player.evaluate(e=>e.classList.add('time-control_disabled'));
      assert.deepEqual(await player.evaluate(e=>[getComputedStyle(e).opacity,getComputedStyle(e).pointerEvents]),['0.4','none']);
      await player.evaluate(e=>e.classList.remove('time-control_disabled'));
      await page.mouse.move(0,0);
      await theme('light');assert.deepEqual(await read(),light);
      await theme('dark');assert.deepEqual(await read(),dark);
    }
    return {light,native,bright,min:Math.min(...ratios),count:ratios.length};
  }finally{await page.close()}
}
module.exports={checkRoute,fixture};
