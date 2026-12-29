'use strict';
// Reproduce mounted overlays and interactive states with synthetic data only.
const assert=require('node:assert/strict');
const path=require('node:path');
const fixture=`<!doctype html><html lang="ru"><meta charset="utf-8"><style>
  body{margin:0;font:14px/1.4 Arial,sans-serif}
  main{padding:18px;display:grid;grid-template-columns:1fr 1fr;gap:16px}
  .map{height:248px;position:relative;background:#141c27;border-radius:12px}
  .pin{position:absolute;top:184px;left:46%;font:bold 14px Arial;background:white;color:#111;border-radius:18px;border:2px solid #228aea}
  .ymaps-2-1-79-balloon{position:absolute;bottom:72px;left:20%;width:240px;color:black;pointer-events:none}
  .ymaps-2-1-79-balloon__layout,.ymaps-2-1-79-balloon__content,.ymaps-2-1-79-balloon__tail::after{background:white}
  .ymaps-2-1-79-balloon__tail::after{content:"";position:absolute;left:45%;width:12px;height:12px;bottom:-6px;transform:rotate(45deg)}
  .yandex-balloon-title{padding:10px 14px 5px;font-weight:bold}
  .ymaps-2-1-79-balloon-content__footer{padding-bottom:10px;color:#777}
  .yandex-balloon-content-table{width:100%;border-collapse:collapse;font-size:12px}
  .courier-map .yandex-balloon-content-table__row{display:block;color:#262c33;padding:3px 14px}
  .courier-map .yandex-balloon-content-table tbody tr:nth-child(odd){background:#f5f6f7}
  .yandex-balloon-content-table__highlight{color:#92a1b3}
  .ymaps3x0-react--controls{padding:14px;display:flex;justify-content:flex-end;align-items:flex-start;gap:8px}
  .ymaps3x0-react--control-button{border:0;border-radius:8px;background:white;color:inherit;padding:9px 13px;font:inherit}
  .calendar-solution-viewer-v2-yandex-maps-link__icon{color:#ff3333;margin-right:8px}
  .styled-data-table{display:flex;align-items:start}
  .react-grid-HeaderCell{padding:4px 8px;width:100px;border-radius:4px 4px 0 0}
  .styled-data-table .data-table .react-grid-HeaderCell:is(:hover,.hovered){background:#f5f6f7!important}
  .data-table{display:flex;width:100%}
  .routes-settings__container{min-height:220px}
  .bb-ui-mini-picker__options-list{background:#fff;border-radius:8px;overflow:hidden;margin-top:8px}
  .bb-ui-mini-picker__option{color:#000;padding:10px 16px;border-bottom:1px solid #eee}
  .bb-ui-mini-picker__option_warning{color:#f66}
  .bb-ui-mini-picker__option:hover{background:#e5f1ff}
</style><body><main class="content">
<div class="courier-route__map"><div class="courier-map"><div class="courier-map__map map">
  <button class="pin">1</button>
  <template><div class="ymaps-2-1-79-balloon"><div class="ymaps-2-1-79-balloon__layout">
    <div class="ymaps-2-1-79-balloon__content"><div class="yandex-balloon-title">Заказ А</div>
    <div class="ymaps-2-1-79-balloon-content__footer"><table class="yandex-balloon-content-table"><tbody>
      <tr class="yandex-balloon-content-table__row"><td>Клиент не указан</td></tr>
      <tr class="yandex-balloon-content-table__row"><td>09:00 – 12:00 <span class="yandex-balloon-content-table__highlight">UTC+3</span></td></tr>
      <tr class="yandex-balloon-content-table__row"><td>Точка А</td></tr>
    </tbody></table></div></div></div><div class="ymaps-2-1-79-balloon__tail"></div></div></template>
</div></div></div>
<div class="calendar-solution-viewer-v2-map map"><div class="ymaps3x0-react--controls">
  <button class="ymaps3x0-react--button ymaps3x0-react--control-button calendar-solution-viewer-v2-yandex-maps-link">
    <span class="calendar-solution-viewer-v2-yandex-maps-link__icon">●</span>Маршрут по дорогам</button>
  <button class="ymaps3x0-react--control-button ymaps3x0-react--zoom-control-in"><span class="ymaps3x0-react--icon-zoom-in">+</span></button>
</div></div>
<div class="courier-route-table-v2"><div class="styled-data-table"><div class="data-table">
  <div class="react-grid-HeaderCell"><div class="styled-data-table__header-title" tabindex="0">Внешний клиентский номер</div></div>
  <div class="react-grid-HeaderCell"><div class="styled-data-table__header-title">Статус</div></div>
</div></div></div>
<div class="courier-route__route-settings"><div class="routes-settings__container" data-test-anchor="courier-route-picker">
  <button class="bb-ui-button bb-ui-mini-picker">Изменить выбранный маршрут</button>
  <div class="bb-ui-mini-picker__options-list" hidden>
    <div class="bb-ui-mini-picker__option" tabindex="0"><div class="bb-ui-mini-picker__option-container">Передать маршрут курьеру</div></div>
    <div class="bb-ui-mini-picker__option"><div class="bb-ui-mini-picker__option-container">Передать часть заказов</div></div>
    <div class="bb-ui-mini-picker__option"><div class="bb-ui-mini-picker__option-container">Передать маршрут на GPS-трекер</div></div>
    <div class="bb-ui-mini-picker__option bb-ui-mini-picker__option_warning"><div class="bb-ui-mini-picker__option-container">Удалить маршрут</div></div>
  </div>
</div></div>
</main><script>
  const pin=document.querySelector('.pin'),menu=document.querySelector('.bb-ui-mini-picker__options-list');
  pin.onmouseenter=()=>pin.parentElement.append(document.querySelector('template').content.cloneNode(true));
  pin.onmouseleave=()=>document.querySelector('.ymaps-2-1-79-balloon')?.remove();
  document.querySelector('.bb-ui-mini-picker').onclick=()=>menu.hidden=!menu.hidden;
</script></body></html>`;

async function checkInteractions(browser,dir,contrast,reference=false){
  const page=await browser.newPage({viewport:{width:920,height:570},serviceWorkers:'block'});
  try{
    await page.route('**/*',r=>r.abort());
    await page.setContent(fixture);
    const theme=(value,on=true)=>page.evaluate(([v,active])=>{
      document.documentElement.dataset.rqTheme=v;
      document.documentElement.toggleAttribute('data-rq-cabinet',active);
    },[value,on]);
    const read=selector=>page.locator(selector).evaluateAll(nodes=>nodes.map(n=>{
      const style=getComputedStyle(n);
      let surface=n;
      while(surface.parentElement&&getComputedStyle(surface).backgroundColor==='rgba(0, 0, 0, 0)')surface=surface.parentElement;
      return [n.className,style.color,getComputedStyle(surface).backgroundColor];
    }));
    const pin=page.locator('.pin'),menu=page.locator('.bb-ui-mini-picker'),option=page.locator('.bb-ui-mini-picker__option');
    const road=page.locator('.calendar-solution-viewer-v2-yandex-maps-link');
    const row='.yandex-balloon-content-table__row';
    const balloon=()=>read('.ymaps-2-1-79-balloon__layout,.ymaps-2-1-79-balloon__content,.yandex-balloon-title,'+
      '.ymaps-2-1-79-balloon-content__footer,'+row+','+row+' td,.yandex-balloon-content-table__highlight');
    const sample=async()=>{
      await page.mouse.move(0,0);
      await pin.hover();
      const popup=await balloon();
      assert.equal(popup.length,11);
      const tail=await page.locator('.ymaps-2-1-79-balloon__tail').evaluate(e=>getComputedStyle(e,'::after').backgroundColor);
      const regular=await read('.calendar-solution-viewer-v2-yandex-maps-link');
      await road.hover();assert.equal((await balloon()).length,0);
      const hover=await read('.calendar-solution-viewer-v2-yandex-maps-link');
      const headers=[];
      for(const cell of await page.locator('.react-grid-HeaderCell').all()){
        await cell.hover();
        headers.push(...await read('.react-grid-HeaderCell:hover .styled-data-table__header-title'));
      }
      await menu.click();
      const items=await read('.bb-ui-mini-picker__option-container');
      for(const el of [option.first(),option.last()]){
        await el.hover();
        items.push(...await read('.bb-ui-mini-picker__option:hover .bb-ui-mini-picker__option-container'));
      }
      await menu.click();
      assert.equal(await option.first().isVisible(),false);
      await pin.hover();assert.deepEqual(await balloon(),popup);
      const fixed=await read('.pin,.calendar-solution-viewer-v2-yandex-maps-link__icon');
      return {popup,tail,regular,hover,headers,items,pin:fixed[0],icon:fixed[1][1]};
    };
    const base=await sample();
    for(const file of ['theme.css','cabinet.css'])await page.addStyleTag({path:path.join(dir,file)});
    await theme('light');const light=await sample();assert.deepEqual(light,base);
    await theme('dark',false);assert.deepEqual(await sample(),base);
    await theme('dark');const dark=await sample();
    const pairs=[...dark.popup,...dark.regular,...dark.hover,...dark.headers,...dark.items];
    const ratios=pairs.map(([,fg,bg])=>contrast(fg,bg));
    const bright=pairs.filter(([,fg,bg])=>contrast('rgb(0, 0, 0)',bg)>5).length;
    if(!reference){
      assert.equal(bright,0);
      assert.equal(pairs.length,21);
      pairs.forEach(([name],i)=>assert(ratios[i]>=4.5,name+' contrast '+ratios[i]));
      assert.equal(dark.tail,dark.popup[0][2]);
      assert.deepEqual(dark.pin,base.pin);assert.equal(dark.icon,base.icon);
      assert.notDeepEqual(dark.regular,dark.hover);
      assert.notEqual(dark.items[0][1],dark.items[3][1]);
      assert.equal(dark.items[3][1],dark.items[5][1]);
      const first=page.locator('.react-grid-HeaderCell').first();
      await first.evaluate(e=>e.classList.add('hovered'));
      assert.deepEqual(await read('.hovered .styled-data-table__header-title'),[dark.headers[0]]);
      await first.evaluate(e=>e.classList.remove('hovered'));
      await first.locator('.styled-data-table__header-title').focus();
      assert.deepEqual(await read('.react-grid-HeaderCell:focus-within .styled-data-table__header-title'),[dark.headers[0]]);
      await first.locator('.styled-data-table__header-title').blur();
      await theme('light');assert.deepEqual(await balloon(),light.popup);
      await theme('dark');assert.deepEqual(await balloon(),dark.popup);
      await page.keyboard.press('Tab');
      await road.focus();
      assert.equal(await road.evaluate(e=>getComputedStyle(e).outlineStyle),'solid');
      await menu.click();await option.first().focus();
      assert.deepEqual(await read('.bb-ui-mini-picker__option:focus-within .bb-ui-mini-picker__option-container'),[dark.items[4]]);
      await menu.click();await theme('light');assert.deepEqual(await sample(),light);
    }
    return {light,bright,min:Math.min(...ratios),count:pairs.length,headerContrast:contrast(...dark.headers[0].slice(1))};
  }finally{await page.close()}
}
module.exports={checkInteractions,fixture};
