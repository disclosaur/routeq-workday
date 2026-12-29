'use strict';
// Exercise a real unpacked extension in a temporary profile. All host documents
// are synthetic, and requests outside the fixture are blocked.
const assert=require('node:assert/strict');
const path=require('node:path');
const {chromium}=require('playwright');
const {fixture}=require('./check-interactions.cjs');
const {fixture:menus}=require('./check-planning-menus.cjs');
const {importFixture}=require('./check-imports.cjs');
const {actionsFixture}=require('./check-dashboard-actions.cjs');
const dir=path.resolve(process.argv[2]||'dist/RouteQ-Workday');
const origin='https://yandex.ru';
const base='/courier/companies/101/depots/';
const dashboard=base+'all/dashboard';
const items=dashboard+'/orders-items';
const marker=base+'10/couriers/11/routes/12';
const planners=[base+'all/mvrp/solution/example',base+'all/planning/solution/example'];
const sample=day=>`<!doctype html><html lang="ru"><meta charset="utf-8"><style>
  body{margin:0;font:14px Arial}.dashboard{display:flex;height:98vh}
</style><body><main class="content"><section class="dashboard"><div class="dashboard__container">
<div class="dashboard__dashboard-title"><span class="dashboard-title__title-orders">5 заказов</span></div>
<div class="dashboard__dashboard-orders"><div class="bb-ui-orders-status-chart__label"><span class="bb-ui-orders-status-chart__label-count">${Number(day.slice(-2))%5}</span>
<span class="bb-ui-orders-status-chart__label-subTitle">доставлены вовремя</span></div></div>
<div class="dashboard__dashboard-count"><span class="dashboard-count__total">2</span></div>
<div class="dashboard__dashboard-couriers-navigation"></div>
<div class="dashboard__dashboard-couriers">Маршруты · ${day}</div></div></section></main></body></html>`;

(async()=>{
  const ctx=await chromium.launchPersistentContext('',{
    channel:'chromium',headless:true,chromiumSandbox:true,offline:true,proxy:{server:'http://127.0.0.1:9'},
    locale:'ru-RU',timezoneId:'Europe/Moscow',viewport:{width:1080,height:810},
    args:['--disable-quic','--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking',
      '--no-first-run','--disable-extensions-except='+dir,'--load-extension='+dir]
  });
  try{
    const loads=[],errors=[];
    await ctx.route('**/*',r=>{
      const u=new URL(r.request().url()),day=u.searchParams.get('date')||'default';
      if(u.origin!==origin||![dashboard,items,base+'10/dashboard',marker,...planners].includes(u.pathname))return r.abort();
      loads.push(u.pathname+'?'+day);
      const body=u.pathname===dashboard&&u.searchParams.has('test-actions')?actionsFixture:
        u.pathname===items?importFixture('items'):u.pathname===dashboard&&u.searchParams.has('test-import')?
        importFixture('routes'):planners.includes(u.pathname)?menus:u.pathname===marker?fixture:sample(day);
      return r.fulfill({status:200,contentType:'text/html; charset=utf-8',body});
    });
    const worker=ctx.serviceWorkers()[0]||await ctx.waitForEvent('serviceworker',{timeout:8000});
    assert.equal(await worker.evaluate(()=>chrome.runtime.id),'oinedkgdfbddhldjioknhdmfadebmdai');
    const version=await worker.evaluate(()=>chrome.runtime.getManifest().version);
    const theme=value=>worker.evaluate(v=>chrome.storage.local.set({'rq.theme.v1':v}),value);
    await theme('dark');
    const page=await ctx.newPage();
    page.setDefaultTimeout(5000);
    page.on('pageerror',err=>errors.push(err.message));
    const input=page.getByLabel('Дата мониторинга',{exact:true});
    const layout=page.getByLabel('Рабочее пространство',{exact:true});
    const click=name=>page.getByRole('button',{name,exact:true}).click();
    const prefix=origin+dashboard+'?date=';
    const suffix='&sort=name-asc';
    const today=()=>page.evaluate(()=>{
      const now=new Date(),two=x=>String(x).padStart(2,'0');
      return [now.getFullYear(),two(now.getMonth()+1),two(now.getDate())].join('-');
    });
    async function check(day,url,active='0'){
      await page.waitForURL(url);
      await input.waitFor({state:'visible'});
      assert.equal(await input.inputValue(),day);
      assert.equal(await layout.inputValue(),active);
      assert.equal(await page.locator('.rq-bar').getAttribute('data-rq-version'),version);
      const data=new URL(url).searchParams.get('date')||'default';
      assert.equal(await page.locator('.dashboard__dashboard-couriers').textContent(),'Маршруты · '+data);
      if(data!=='default'&&active!=='3')assert.equal(await page.locator('.rq-big').textContent(),Number(day.slice(-2))%5+' из 5');
    }
    await page.goto(prefix+'2026-12-23'+suffix);
    await check('2026-12-23',prefix+'2026-12-23'+suffix);
    assert.equal(await page.locator('.dashboard__dashboard-title').isVisible(),false);
    for(const i of [1,2,3,0]){
      await layout.selectOption(String(i));
      assert.equal(await input.inputValue(),'2026-12-23');assert(await input.isVisible());
      assert.equal(await page.locator('.dashboard__dashboard-title').isVisible(),i===2);
    }
    await click('Следующий день');await check('2026-12-24',prefix+'2026-12-24'+suffix);
    await page.goBack();await check('2026-12-23',prefix+'2026-12-23'+suffix);
    await page.goForward();await check('2026-12-24',prefix+'2026-12-24'+suffix);
    await click('Предыдущий день');await check('2026-12-23',prefix+'2026-12-23'+suffix);
    const beforeTyping=loads.length;
    await input.focus();
    await input.press('2');
    await input.press('Escape');
    assert.equal(await input.inputValue(),'2026-12-23');
    await input.pressSequentially('27',{delay:100});
    assert.equal(await input.inputValue(),'2026-12-27');
    assert.equal(page.url(),prefix+'2026-12-23'+suffix);
    assert.equal(loads.length,beforeTyping);
    await input.press('Enter');await check('2026-12-27',prefix+'2026-12-27'+suffix);
    assert.equal(loads.length,beforeTyping+1);
    await input.focus();
    await input.press('1');await input.press('Tab');
    assert.equal(page.url(),prefix+'2026-12-27'+suffix);
    await input.pressSequentially('10',{delay:100});
    assert.equal(await input.inputValue(),'2026-10-01');
    await input.press('Enter');await check('2026-10-01',prefix+'2026-10-01'+suffix);
    await layout.selectOption('1');
    await input.fill('2026-12-31');await check('2026-12-31',prefix+'2026-12-31'+suffix,'1');
    await click('Следующий день');await check('2027-01-01',prefix+'2027-01-01'+suffix,'1');
    await page.reload();await check('2027-01-01',prefix+'2027-01-01'+suffix,'1');
    await page.goto(origin+base+'10/dashboard?sort=name-asc&filter=ok#list');
    const now=await today();
    await check(now,origin+base+'10/dashboard?sort=name-asc&filter=ok#list','1');
    const url=day=>origin+base+'10/dashboard?sort=name-asc&filter=ok&date='+day+'#list';
    await input.fill('2024-02-28');await check('2024-02-28',url('2024-02-28'),'1');
    await click('Следующий день');await check('2024-02-29',url('2024-02-29'),'1');
    await click('Перейти на сегодня');await check(now,url(now),'1');
    const count=loads.length;
    await input.fill('');assert.equal(await input.inputValue(),now);
    await click('Перейти на сегодня');assert.equal(loads.length,count);
    await page.setViewportSize({width:360,height:720});
    assert(await input.isVisible());
    assert(await page.locator('.rq-bar').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
    await page.setViewportSize({width:1080,height:810});
    await page.goto(origin+marker+'?date=2026-01-01');
    for(const mode of ['dark','light','dark']){
      await theme(mode);
      await page.waitForSelector('html[data-rq-cabinet][data-rq-theme='+mode+']');
      const surface=mode==='dark'?'rgb(37, 49, 67)':'rgb(255, 255, 255)';
      const bg=selector=>page.locator(selector).evaluate(e=>getComputedStyle(e).backgroundColor);
      await page.locator('.pin').hover();
      assert.equal(await bg('.ymaps-2-1-79-balloon__content'),surface);
      assert.equal(await bg('.calendar-solution-viewer-v2-yandex-maps-link'),surface);
      await page.locator('.react-grid-HeaderCell').first().hover();
      assert.equal(await bg('.react-grid-HeaderCell:hover'),mode==='dark'?'rgb(44, 67, 96)':'rgb(245, 246, 247)');
      await page.locator('.bb-ui-mini-picker').click();
      assert.equal(await bg('.bb-ui-mini-picker__options-list'),surface);
      await page.locator('.bb-ui-mini-picker').click();
    }
    for(const [i,pathname] of planners.entries()){
      await page.goto(origin+pathname);
      await page.waitForSelector('html[data-rq-cabinet][data-rq-theme=dark]');
      const cases=i?['calendar-columns-settings','calendar-solution-viewer-v2-zones','calendar-filters','calendar-dates',
        'employees','calendar-solution-viewer-v2-search','calendar-export','calendar-monitoring']:
        ['solver-v2-columns-settings-overlay','solver-v2-zones','solver-v2-filter','solver-v2-view','export','monitoring','internal','json'];
      for(const key of cases){
        await page.locator('[data-open="'+key+'"]').click();
        const menu=page.locator('main > div');
        await menu.waitFor({state:'visible'});
        const white=await menu.evaluate(e=>[e,...e.querySelectorAll('*')].filter(n=>
          !n.matches('.bb-ui-toggle-switch__switch')&&getComputedStyle(n).backgroundColor==='rgb(255, 255, 255)').map(n=>n.className));
        assert.deepEqual(white,[],key);
        await page.keyboard.press('Escape');
        assert.equal(await menu.count(),0);
      }
    }
    for(const [url,selector,prop,dark,light] of [
      [dashboard+'?test-import', '.planning-setting__examples','backgroundColor','rgb(20, 28, 39)','rgb(248, 248, 248)'],
      [items,'.import-orders-items-intro-screen__title','color','rgb(241, 245, 251)','rgb(38, 44, 51)']
    ]){
      await page.goto(origin+url);
      if(url!==items)await page.locator('.content .test-control').click();
      for(const mode of ['dark','light','dark']){
        await theme(mode);
        await page.waitForSelector('html[data-rq-cabinet][data-rq-theme='+mode+']');
        assert.equal(await page.locator(selector).evaluate((e,p)=>getComputedStyle(e)[p],prop),mode==='dark'?dark:light);
        if(url!==items)assert(await page.locator('[role=listbox]').isVisible());
      }
    }
    await page.goto(origin+dashboard+'?test-actions');
    for(const action of ['create-route','delete-routes']){
      await page.locator('[data-test-anchor="'+action+'"]').click();
      const dialog=page.locator('[role=dialog]:visible');
      for(const mode of ['dark','light','dark']){
        await theme(mode);
        await page.waitForSelector('html[data-rq-cabinet][data-rq-theme='+mode+']');
        const bg=await dialog.locator(':scope > :first-child').evaluate(e=>getComputedStyle(e).backgroundColor);
        assert.equal(bg,mode==='dark'?'rgb(26, 34, 46)':'rgb(255, 255, 255)');
      }
      await click('Отмена');
      assert.equal(await dialog.count(),0);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',version,'MV3',ctx.browser().version(),'day navigation, 4 layouts, history, reload, depot, sort, filter, narrow UI, dark/light/dark, planner portals, imports, create/delete dialogs');
  }finally{await ctx.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
