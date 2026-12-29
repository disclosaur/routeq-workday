'use strict';
// Reproduce the two monitoring portals without real data, form submission or file access.
const assert=require('node:assert/strict');
const path=require('node:path');
const close='<button type="button" class="bb-ui-close-button" data-dismiss><span class="bb-ui-close-button__icon">×</span></button>';
const field=(label,content)=>`<div class="form-control"><div class="form-control__label">${label}</div>${content}</div>`;
const dropdown=(label,text,selected=false)=>field(label,`<div class="bb-ui-drop-down">
  <button type="button" class="bb-ui-drop-down__control"><span class="bb-ui-drop-down__${selected?'single-value':'placeholder'}">${text}</span>
    <span class="bb-ui-drop-down__drop-down-indicator">⌄</span></button>
  <div class="bb-ui-drop-down__menu" hidden>
    <div role="option" class="bb-ui-drop-down__option"><span class="select-option select-option_is-searching">Тест <span class="select-option__highlight-text">А</span></span></div>
    <div role="option" class="bb-ui-drop-down__option bb-ui-drop-down__option--is-selected"><span class="select-option select-option_is-searching">Тест <span class="select-option__highlight-text">Б</span></span></div>
    <div class="bb-ui-drop-down__menu-notice">Ничего не найдено</div>
  </div></div>`);
const actionsFixture=`<!doctype html><html lang="ru"><meta charset="utf-8"><style>
  *{box-sizing:border-box}body{margin:0;color:#262c33;font:14px/18px Arial;background:white}
  [role=dialog]{width:min(420px,96%);margin:12px auto}
  .modal-base__container,.dialog__content{background:#fff;border-radius:16px;margin:0}
  .modal-base__title,.dialog__title{font:bold 24px/28px Arial;padding:20px}
  .modal-base__title,.select-option__highlight-text{color:#262c33}
  .bb-ui-close-button{float:right;border:0;background:transparent;font-size:26px;padding:0 2px}
  .bb-ui-close-button__icon{color:#c9d0d9}.bb-ui-button__icon{color:#07f}
  .create-route-modal__body{padding:0 20px}.form-control{padding-bottom:20px}
  .form-control__label{margin-bottom:12px;color:#627488}
  button,input{font:inherit;color:inherit;background:white}
  .bb-ui-text-field,.bb-ui-picker,.bb-ui-drop-down__control,.bb-ui-button{border:1px solid #c9d0d9;border-radius:8px;
    padding:0 16px;height:40px;display:flex;align-items:center;justify-content:space-between;width:100%}
  .bb-ui-text-field__control{border:0;width:100%;padding:0}.bb-ui-button{font-weight:bold;width:auto;min-width:116px;justify-content:center}
  .modal-base__footer,.dialog__buttons,.dashboard-title__actions-container{display:flex;justify-content:space-between;padding:20px}
  .modal-base__footer_has-border{border-top:1px solid #e4e7ea}
  .dialog__subtitle{padding:0 20px}.dialog__subtitle,.select-option_is-searching{color:#92a1b2}
  .bb-ui-drop-down__menu-notice{color:#999}.bb-ui-drop-down{position:relative}
  .bb-ui-drop-down__menu{position:absolute;z-index:5;width:100%;background:white}
  .bb-ui-drop-down__menu>div{padding:8px}
</style><body>
<div class="dashboard-title__actions-container">
  <button data-test-anchor="create-route" class="bb-ui-button bb-ui-button_priority_secondary"><span class="bb-ui-button__icon">＋</span>Добавить маршрут</button>
  <button data-test-anchor="delete-routes" class="bb-ui-button bb-ui-button_priority_secondary">Удалить маршруты</button>
</div>
<div role="dialog" class="modal-base create-route-modal" hidden>
  <form class="modal-base__container" data-test-anchor="modal-container" onsubmit="return false">
    <div class="modal-base__title">${close}Добавить маршрут</div>
    <div class="create-route-modal__body">
      ${field('Название','<div class="bb-ui-text-field"><input class="bb-ui-text-field__control" value="Маршрут 01"></div><span class="form-control__error" hidden>Заполните название</span>')}
      ${field('Дата','<button type="button" class="bb-ui-picker"><span class="bb-ui-picker__text">29 дек 2026</span><span class="bb-ui-picker__icon">▦</span></button>')}
      ${dropdown('Склад','Склад не выбран')}${dropdown('Курьер','Курьер не выбран')}${dropdown('Способ передвижения','Автомобиль',true)}
    </div>
    <div class="modal-base__footer modal-base__footer_has-border">
      <button type="button" data-test-anchor="submit-button" class="bb-ui-button bb-ui-button_priority_primary bb-ui-button_disabled">Добавить маршрут</button>
      <button type="button" data-dismiss class="bb-ui-button bb-ui-button_priority_secondary">Отмена</button>
    </div>
  </form>
</div>
<div role="dialog" hidden><div class="dialog__content">
  <div class="dialog__title">${close}Удалить маршруты?</div>
  <div class="dialog__subtitle">Будут удалены маршруты за выбранный день.</div>
  <div class="dialog__buttons">
    <button id="dialog-remove-submit" class="bb-ui-button bb-ui-button_priority_primary bb-ui-button_negative">Да, удалить</button>
    <button id="dialog-cancel-button" data-dismiss class="bb-ui-button bb-ui-button_priority_secondary">Отмена</button>
  </div>
</div></div>
<div class="other" hidden><div class="modal-base__container"></div><div class="dialog__content"></div></div>
<script>
  const find=s=>document.querySelector(s);
  find('[data-test-anchor=create-route]').onclick=()=>find('.create-route-modal').hidden=false;
  find('[data-test-anchor=delete-routes]').onclick=()=>find('#dialog-cancel-button').closest('[role=dialog]').hidden=false;
  for(const e of document.querySelectorAll('[data-dismiss]'))e.onclick=()=>e.closest('[role=dialog]').hidden=true;
  for(const e of document.querySelectorAll('.bb-ui-drop-down__control'))e.onclick=()=>e.nextElementSibling.hidden=!e.nextElementSibling.hidden;
  find('input').oninput=e=>{
    find('.bb-ui-text-field').classList.toggle('bb-ui-text-field_invalid',!e.target.value);
    find('.form-control__error').hidden=!!e.target.value;
  };
</script></body></html>`;

async function checkActions(browser,dir,contrast,reference=false){
  const page=await browser.newPage({viewport:{width:720,height:920},offline:true,serviceWorkers:'block'});
  const css=(s,p='backgroundColor')=>page.locator(s).evaluate((e,k)=>getComputedStyle(e)[k],p);
  const theme=(mode,active=true)=>page.evaluate(([v,on])=>{
    document.documentElement.dataset.rqTheme=v;
    document.documentElement.toggleAttribute('data-rq-cabinet',on);
  },[mode,active]);
  const read=()=>page.evaluate(()=>[...document.querySelectorAll('body *')].filter(e=>
    e.getBoundingClientRect().width&&(e.matches('input')||[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())))
    .map(e=>{
      let bg=e;
      while(bg.parentElement&&getComputedStyle(bg).backgroundColor==='rgba(0, 0, 0, 0)')bg=bg.parentElement;
      return [e.className||e.tagName,getComputedStyle(e).color,getComputedStyle(bg).backgroundColor];
    }));
  const stats={};
  async function measure(state){
    const rows=await read();
    assert(rows.length>3);
    const ratios=rows.map(([name,fg,bg])=>{
      const value=contrast(fg,bg);
      if(!reference)assert(value>=4.5,[state,name,value,fg,bg].join(' '));
      return value;
    });
    stats[state]=Math.min(...ratios);
  }
  const create='[data-test-anchor=create-route]',remove='[data-test-anchor=delete-routes]';
  try{
    await page.route('**/*',r=>r.abort());
    await page.setContent(actionsFixture);
    const light={};
    for(const [key,button] of Object.entries({create,remove})){
      await page.click(button);light[key]=await read();
      await page.locator('[role=dialog]:visible .bb-ui-close-button').click();
    }
    for(const file of ['theme.css','cabinet.css'])await page.addStyleTag({path:path.join(dir,file)});
    for(const [key,button] of Object.entries({create,remove})){
      await page.click(button);
      await theme('dark',false);assert.deepEqual(await read(),light[key]);
      await theme('light');assert.deepEqual(await read(),light[key]);
      await theme('dark');await measure(key);
      if(!reference){
        assert.equal(await css('[role=dialog]:visible'),'rgba(0, 0, 0, 0)');
        assert.equal(await css('[role=dialog]:visible > :first-child'),'rgb(26, 34, 46)');
        assert.equal(await css('.other .modal-base__container'),'rgb(255, 255, 255)');
        assert.equal(await css('.other .dialog__content'),'rgb(255, 255, 255)');
      }
      if(key==='create'){
        assert.equal(await page.locator('.form-control__label').count(),5);
        await page.fill('input','');await measure('invalid');
        assert.equal(await css('.bb-ui-text-field','borderTopColor'),'rgb(255, 165, 154)');
        await page.fill('input','Маршрут 01');await page.keyboard.press('Tab');
        assert.equal(await css('.bb-ui-picker','outlineStyle'),'solid');
        for(const [i,control] of (await page.locator('.bb-ui-drop-down__control').all()).entries()){
          await control.click();
          const menu=page.locator('.bb-ui-drop-down__menu:visible');
          await menu.locator('[role=option]').first().hover();
          assert.equal(await menu.locator('.select-option__highlight-text').count(),2);
          await measure(['depot','courier','mode'][i]);
          if(!reference){
            assert.equal(await menu.locator('.select-option__highlight-text').last().evaluate(e=>getComputedStyle(e).color),'rgb(12, 36, 62)');
            assert.equal(await css('.bb-ui-drop-down:has(.bb-ui-drop-down__menu:not([hidden]))'),'rgba(0, 0, 0, 0)');
          }
          await control.click();
        }
        const add=page.locator('[data-test-anchor=submit-button]');
        const disabled=await css('[data-test-anchor=submit-button]');
        await add.evaluate(e=>e.classList.remove('bb-ui-button_disabled'));
        await add.hover();await measure('enabled');
        if(!reference)assert.notEqual(await css('[data-test-anchor=submit-button]'),disabled);
        await add.evaluate(e=>e.classList.add('bb-ui-button_disabled'));
      }else{
        await page.hover('#dialog-remove-submit');await measure('danger');
        assert.equal(await css('#dialog-remove-submit','color'),'rgb(255, 165, 154)');
        // The generic dialog reuses this id for unrelated confirmations.
        await page.locator('#dialog-remove-submit').evaluate(e=>e.classList.remove('bb-ui-button_negative'));
        assert.equal(await css('[role=dialog] .dialog__content'),'rgb(255, 255, 255)');
        await page.locator('#dialog-remove-submit').evaluate(e=>e.classList.add('bb-ui-button_negative'));
        await page.locator(remove).evaluate(e=>e.setAttribute('data-test-anchor','other-action'));
        assert.equal(await css('[role=dialog] .dialog__content'),'rgb(255, 255, 255)');
        await page.locator('[data-test-anchor=other-action]').evaluate(e=>e.setAttribute('data-test-anchor','delete-routes'));
      }
      await page.locator('[role=dialog]:visible .bb-ui-close-button').hover();
      await measure(key+'Close');
      await page.mouse.move(1,1);await theme('light');assert.deepEqual(await read(),light[key]);
      await page.getByRole('button',{name:'Отмена',exact:true}).click();
      assert.equal(await page.locator('[role=dialog]:visible').count(),0);
    }
    return {stats,light};
  }finally{await page.close()}
}
module.exports={actionsFixture,checkActions};
