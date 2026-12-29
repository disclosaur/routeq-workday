'use strict';
// Mock documents only. No account data, upload handlers, requests or downloads.
const assert=require('node:assert/strict');
const path=require('node:path');
const button=(text,action='')=>`<button class="modal-footer-button ${action}" ${action.endsWith('-disabled')?'disabled':''}>
  <span class="modal-footer-button__title">${text}</span></button>`;
const routes=`<div class="import-modal" role="dialog"><div class="file-dnd-layout__content">
  <div class="import-modal__content">
    <div class="import-sidebar"><h2>Импорт маршрутов</h2>
      <button class="import-sidebar__upload-action button3 button3_theme_action">Загрузить файл</button>
      <div class="import-sidebar__tab import-sidebar__tab_active">Настройки</div>
      <div class="import-sidebar__tab import-sidebar__tab_disabled">Карта</div>
      <div class="import-sidebar__tab import-sidebar__tab_disabled" data-test-anchor="routes-tab">Маршруты
        <span class="import-sidebar__tab-subtitle">Не загружены</span></div>
      <div class="import-sidebar__actions">${button('Отмена')}${button('Импорт','modal-footer-button_action-disabled')}</div>
    </div>
    <div class="planning-setting"><div class="planning-setting__settings"><h2>Настройки</h2>
      <div class="planning-setting__fieldset"><b>Дата маршрута</b><button class="bb-ui-picker">12 мая</button></div>
      <div class="planning-setting__fieldset"><b>Статус новых заказов</b>
        <div class="planning-setting__fieldset__field_select">
          <div class="test-control"><span class="test-singleValue">Согласован</span><input role="combobox" aria-expanded="false">
            <div class="dropdown-icon"><svg width="16" height="12"><path d="M1 3L8 10L15 3H12L8 7L4 3Z"/><path fill="none"/></svg></div>
          </div>
          <div class="test-menu" hidden><div role="listbox"><div role="option">Не согласован</div><div role="option">Согласован</div></div></div>
          <input type="hidden" name="initial-status" value="confirmed">
        </div>
      </div>
    </div><div class="planning-setting__examples">
      <strong class="planning-setting__examples__title">Примеры файлов</strong>
      <a class="planning-setting__file" href="#sample"><span class="planning-setting__file__title">Скачать простой пример файла</span></a>
    </div></div>
  </div></div>
</div>`;
const iconButton=(text,type)=>`<button class="bb-ui-button bb-ui-button_priority_${type}"><i class="bb-ui-button__icon">↓</i>${text}</button>`;
const importTitles={
  'import-orders-items':'Импорт товарного состава',
  'import-pay-info':'Импорт платежной информации',
  'import-sms-delivery-confirmation':'Импорт заказов для обязательного подтверждения по SMS'
};
const prefixes=Object.keys(importTitles);
const forImports=render=>prefixes.map(render).join('');
const intro=p=>`<div class="${p}"><div class="file-dnd-layout__content"><div class="${p}-intro-screen">
  <div class="${p}-header"><h2 class="${p}-header__title">${importTitles[p]}</h2></div>
  <div class="${p}-intro-screen__block">
    <strong class="${p}-intro-screen__title">${p==='import-orders-items'?'Товары в заказах':'Загрузите файл с заказами'}</strong>
    <p class="${p}-intro-screen__description">Заполните <a href="#help" class="bb-ui-external-link">шаблон</a> и выберите файл.</p>
    ${iconButton('Скачать пример','secondary')} ${iconButton('Загрузить файл','primary')}
  </div>
</div></div></div>`;
const grid=(extra='')=>`<div class="table-notification-container${extra?' '+extra:''}">
  <div class="notifications"><div class="group__head group__head_open">Ошибки <span class="group__head-count-value">2</span></div>
  <div class="notification notification_active">Укажите номер</div><div class="notification">Проверьте адрес</div></div>
  <div class="data-grid-table"><div class="react-grid-HeaderCell"><span class="data-grid-table__column-description">Номер</span></div>
    <div class="react-grid-Row"><div class="react-grid-Cell data-grid-table__notification_warn"><div class="react-grid-Cell__value">Повтор</div></div>
    <div class="react-grid-Cell data-grid-table__notification_warn data-grid-table__notification_error data-grid-table__notification_active">
      <div class="react-grid-Cell__value">Ошибка</div></div></div></div>
  <div class="react-contextmenu"><div class="react-contextmenu-item react-contextmenu-item--selected">Строка</div></div>
</div><div class="file-dnd-layout__drag"><span class="file-dnd-layout__drag-text">Перетащите файл</span></div>`;
const preview=`<div class="import-modal" role="dialog">
  <div class="import-sidebar"><div class="import-sidebar__tab" data-test-anchor="routes-tab">Маршруты</div>
    <div class="import-sidebar__tab import-sidebar__tab_error">Заказы</div>
    <button class="button3 button3_theme_normal">Загрузить файл</button>${button('Импорт','modal-footer-button_action')}</div>
  ${grid()}
  <div class="import-map"><div class="geo-coding-panel"><div class="geo-coding-panel__column_left">Адрес</div>
    <div class="geo-coding-section__head"><span class="geo-coding-section__head-count">2</span></div>
    <div class="geo-coding-match__point geo-coding-match__point_selected">Точка</div>
    <button class="geo-coding-match__geocode-button" disabled></button><span class="indicator_good"></span></div>
    <div class="ymap3"><button class="ymaps3x0-react--control-button ymaps3x0-react--zoom-control-in">+</button></div>
  </div></div>
  ${forImports(p=>`<div class="${p}"><div class="${p}-table-screen">${grid(p+'-table-screen__notifications')}
    <button class="bb-ui-button bb-ui-button_priority_primary bb-ui-button_disabled"><i class="bb-ui-button__icon">↑</i>Импорт</button></div></div>`)}
  <div class="dashboard"><div class="dashboard-loading-modal"><span class="dashboard-loading-modal__message">Загрузка</span></div></div>
  <div class="notifications-manager"><div class="notification-wrap notification-wrap_level_success">
    <span class="notification-wrap__header">Завершено</span><span class="notification-wrap__body">Данные проверены</span></div></div>`;
const style=`
  *{box-sizing:border-box}body{margin:0;font:14px/1.35 Arial;color:#262c33;background:white}
  h2{font-size:20px;margin:0 0 18px}button{font:inherit;border:1px solid #ccc;padding:9px 12px;border-radius:6px;background:white}
  .import-modal{background:white;border-radius:12px;overflow:hidden}
  .import-modal__content{display:grid;grid-template-columns:192px 1fr;min-height:388px}
  .import-sidebar{display:flex;flex-direction:column;border-right:1px solid #e0e0e0}
  .import-sidebar h2{padding:18px 16px 0}
  .import-sidebar__upload-action{margin:0 14px 14px}
  .import-sidebar__tab{padding:15px 16px;font-weight:bold}
  .import-sidebar__tab_active,.import-sidebar__tab:hover{background:#eaf2fd;color:#2f80ed}
  .import-sidebar__tab_disabled,.import-sidebar__tab-subtitle{color:#808080}
  .import-sidebar__tab-subtitle{display:block;font-weight:400}
  .import-sidebar__actions{display:flex;gap:8px;padding:12px;margin-top:auto}
  .modal-footer-button{flex:1;background:white;color:#262c33;border:1px solid #e4e7ea;padding:9px}
  .modal-footer-button:hover{background:#f8f8f8}
  .planning-setting{display:flex;flex-direction:column}
  .planning-setting__settings{padding:18px}
  .planning-setting__fieldset{display:grid;grid-template-columns:120px 1fr;align-items:center;margin:15px 0;gap:6px}
  .planning-setting__fieldset__field_select{position:relative}
  .test-control{background:white;padding:9px;border:1px solid #ccc;border-radius:4px;display:flex;justify-content:space-between}
  .test-control input{position:absolute;width:1px;opacity:0}
  .test-singleValue{color:#333}
  .test-menu{position:absolute;top:44px;width:100%;background:white;border-radius:5px;padding:4px 0}
  [role=option]{padding:6px 10px}
  [role=option]:last-child{background-color:#2684ff}
  [role=option].keyboard{background-color:#deebff}
  .planning-setting__examples{margin-top:auto;background:#f8f8f8;border-top:1px solid #e0e0e0;padding:16px 18px}
  .planning-setting__file{display:block;margin-top:8px;text-decoration:none}
  .planning-setting__file__title{color:black}
  ${forImports(p=>`
  .${p}-header,.${p}-intro-screen__title{color:#262c33}
  .${p}-header h2{margin:0 0 8px}
  .${p}-intro-screen__block{text-align:center;padding:12px 0 4px}
  .${p}-intro-screen__title{font-size:17px}
  .${p}-intro-screen__description{color:#92a1b3;margin:7px 0 16px}
  .${p}-table-screen__notifications{border-top:1px solid #f4f6f8}`)}
  .bb-ui-button__icon{margin-right:8px;color:#07f}
  .bb-ui-button_priority_primary .bb-ui-button__icon{color:white}
  .group__head_open,.group__head:hover,.file-dnd-layout__drag,.geo-coding-panel,.geo-coding-section__head,
  .react-contextmenu,.notification-wrap,.dashboard-loading-modal,.ymaps3x0-react--control-button{background:white}
  .notification_active{background:#d8d8d8}
  .notification-wrap{border-left:4px solid #19a680}
  .notification-wrap__header,.notification-wrap__body,.geo-coding-panel__column_left{color:#262c33}
  .geo-coding-match__geocode-button{opacity:0}
  .indicator_good{color:#19a680}
  .data-grid-table__notification_warn{background:#fc0}
  .data-grid-table__notification_error{background:#f00}
  .data-grid-table__column-description,.group__head-count-value{color:#808080}
`;
const fixtures={routes,items:intro('import-orders-items'),intros:forImports(intro),preview};
function importFixture(view){
  const html=fixtures[view];
  assert(html);
  return `<!doctype html><html lang="ru"><meta charset="utf-8"><style>${style}</style><body>
    <div class="content">${html}</div><div class="unrelated"><div class="import-modal"><div class="import-sidebar__tab_active"></div></div>
    <div class="test-control"></div><div class="notification_active"></div></div>
    <script>
      const field=document.querySelector('.test-control input');
      if(field)field.parentNode.onclick=()=>{
        field.focus();const menu=document.querySelector('.test-menu');
        menu.hidden=!menu.hidden;field.setAttribute('aria-expanded',!menu.hidden);
      };
    </script></body></html>`;
}

// Sample the rendered fill, including the tint over react-select's native
// keyboard highlight. Computed backgroundColor alone misses this layer.
async function optionColors(page){
  const pixels=await page.screenshot();
  return page.evaluate(async data=>{
    const img=await createImageBitmap(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/png'}));
    const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
    const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);img.close();
    return [...document.querySelectorAll('[role=option]')].map(e=>{
      const r=e.getBoundingClientRect();
      const rgb=ctx.getImageData(r.right-9,r.top+r.height/2,1,1).data.slice(0,3);
      return ['option',getComputedStyle(e).color,'rgb('+rgb.join(', ')+')'];
    });
  },pixels.toString('base64'));
}
async function checkImports(browser,dir,contrast,reference=false){
  const page=await browser.newPage({viewport:{width:890,height:930},offline:true,serviceWorkers:'block'});
  const light={},failures=[];
  let min=Infinity,count=0;
  const inspect=(name,rows)=>{
    for(const [selector,fg,bg] of rows){
      const ratio=contrast(fg,bg);count++;min=Math.min(min,ratio);
      if(!(ratio>=4.5))failures.push({name,selector,fg,bg,ratio});
    }
  };
  const css=(s,p='backgroundColor')=>page.locator(s).evaluate((e,p)=>getComputedStyle(e)[p],p);
  const read=()=>page.evaluate(()=>[...document.querySelectorAll('.content *')].filter(e=>
    e.getBoundingClientRect().width&&e.getAttribute('role')!=='option'&&
    [...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())).map(e=>{
      let p=e;
      while(p.parentElement&&getComputedStyle(p).backgroundColor==='rgba(0, 0, 0, 0)')p=p.parentElement;
      return [e.className||e.tagName,getComputedStyle(e).color,getComputedStyle(p).backgroundColor];
    }));
  const set=async (mode,on=true)=>page.evaluate(([v,active])=>{
    document.documentElement.dataset.rqTheme=v;
    document.documentElement.toggleAttribute('data-rq-cabinet',active);
  },[mode,on]);
  try{
    await page.route('**/*',r=>r.abort());
    for(const name of ['routes','intros','preview']){
      await page.goto('about:blank');
      await page.setContent(importFixture(name));
      await page.mouse.move(885,920);
      const original=await read();
      for(const file of ['theme.css','cabinet.css'])await page.addStyleTag({path:path.join(dir,file)});
      await set('dark',false);assert.deepEqual(await read(),original,name+' inactive');
      await set('light');light[name]=await read();assert.deepEqual(light[name],original,name+' light');
      await set('dark');const dark=await read();inspect(name,dark);
      if(name==='intros'&&!reference){
        // Compare both titles, description, link, buttons and icons in one render.
        const colors=dark.map(([,fg,bg])=>[fg,bg]);
        const size=colors.length/prefixes.length;
        assert.equal(size,8);
        prefixes.forEach((prefix,i)=>assert.deepEqual(colors.slice(i*size,(i+1)*size),colors.slice(0,size),prefix));
      }
      assert.equal(await css('.unrelated .test-control'),'rgb(255, 255, 255)');
      assert.equal(await css('.unrelated .import-sidebar__tab_active'),'rgb(234, 242, 253)');
      assert.equal(await css('.unrelated .notification_active'),'rgb(216, 216, 216)');
      if(name==='routes'){
        const ctl='.content .test-control';
        const idle=await css(ctl,'borderColor');
        await page.locator(ctl).click();
        const options=page.locator('[role=option]');
        const normal=await optionColors(page);inspect('status',normal);
        await options.first().evaluate(e=>e.classList.add('keyboard'));
        const key=await optionColors(page);inspect('keyboard',key);
        await options.last().hover();
        const hover=await optionColors(page);inspect('hover',hover);
        if(!reference){
          const status=page.locator('input[name=initial-status]');
          assert.match(await css('[role=option]:last-child','boxShadow'),/inset/);
          await status.evaluate(e=>e.value='new');
          assert.match(await css('[role=option]:first-child','boxShadow'),/inset/);
          assert.doesNotMatch(await css('[role=option]:last-child','boxShadow'),/inset/);
          await status.evaluate(e=>e.value='confirmed');
        }
        await options.last().evaluate(e=>e.setAttribute('aria-selected','true'));
        inspect('aria',await optionColors(page));
        if(!reference){
          assert.notEqual(await css(ctl,'borderColor'),idle);
          assert.equal(await css('.dropdown-icon path:first-child','fill'),'rgb(178, 194, 215)');
          assert.equal(await css('.dropdown-icon path:last-child','fill'),'none');
          assert.notEqual(normal[0][2],normal[1][2]);
          assert.notEqual(key[0][2],normal[0][2]);
          assert.notEqual(hover[1][2],normal[1][2]);
          assert.match(await css('[role=option]:last-child','boxShadow'),/inset/);
          assert.notEqual(await css('.modal-footer-button:first-child'),await css('.modal-footer-button:last-child'));
          assert(await page.locator('.modal-footer-button:last-child').isDisabled());
          assert.equal(await css('.test-menu'),'rgb(37, 49, 67)');
          assert.equal(await css(ctl),'rgb(20, 28, 39)');
        }
        await page.locator(ctl).click();
        await page.locator('.modal-footer-button:first-child').hover();
        inspect('cancel hover',await read());
        await page.locator('.planning-setting__file').hover();inspect('example hover',await read());
      }
      if(name==='preview'&&!reference){
        const issues=await page.locator('.react-grid-Cell__value').evaluateAll(nodes=>nodes.map(e=>getComputedStyle(e).backgroundColor));
        assert.deepEqual(issues,['routes',...prefixes].flatMap(()=>['rgb(71, 46, 28)','rgb(73, 39, 45)']));
        const tables=await page.locator('[class$="-table-screen"]').evaluateAll(nodes=>nodes.map(e=>[
          getComputedStyle(e.querySelector('.table-notification-container')).borderTopColor,
          getComputedStyle(e.querySelector('.bb-ui-button_disabled .bb-ui-button__icon')).color
        ]));
        assert.deepEqual(tables,prefixes.map(()=>['rgb(55, 70, 90)','rgb(173, 190, 211)']));
        assert.equal(await css('.indicator_good','color'),'rgb(25, 166, 128)');
        assert.equal(await css('.notification-wrap','borderLeftColor'),'rgb(25, 166, 128)');
        assert.equal(await css('.geo-coding-match__geocode-button','opacity'),'0');
      }
      await page.mouse.move(885,920);await set('light');
      assert.deepEqual(await read(),original,name+' restored');
    }
    if(!reference)assert.deepEqual(failures,[]);
    return {light,stats:{count,min,lowContrast:failures.length}};
  }finally{await page.close()}
}
module.exports={checkImports,importFixture};
