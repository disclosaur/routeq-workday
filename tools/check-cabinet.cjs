'use strict';
// Local fixtures only. Optional development dependency: Playwright with Chromium.
const {chromium}=require('playwright');
const {checkPlanning}=require('./check-planning.cjs');
const {checkCalendar}=require('./check-calendar.cjs');
const {checkRoute}=require('./check-route.cjs');
const {checkInteractions}=require('./check-interactions.cjs');
const {checkMenus}=require('./check-planning-menus.cjs');
const {checkImports}=require('./check-imports.cjs');
const {checkActions}=require('./check-dashboard-actions.cjs');
const path=require('node:path');
const assert=require('node:assert/strict');

const fixture=`<!doctype html><html lang="ru"><style>
body{padding:24px;font:15px Arial}
.couriers-list__title-label,.couriers-line__details-number{color:rgb(125,138,153)}
.couriers-line__details-name{color:rgb(38,44,51)}
.couriers-line__item{padding:12px 0}
.deliveries__toolbox{padding:20px}
.react-tagsinput{background:white;border-bottom:2px solid #d9d9d9;height:27px;padding:2px 0 0 4px}
.react-tagsinput-input{background:white;border:none;height:23px}
</style><body><div class="couriers-list">
<div class="couriers-list__header-row"><span class="couriers-list__title-label">Курьер</span></div>
<div class="couriers-line__item"><div class="couriers-line__left"><a href="#courier" class="couriers-line__details">
<div class="couriers-line__details-container"><span class="couriers-line__details-name">Курьер 1</span>
<span class="couriers-line__details-number">001</span></div></a></div></div></div>
<div class="deliveries"><div class="deliveries__toolbox"><div class="deliveries__toolbox-item">
<div class="filter"><div class="react-tagsinput"><span class="filter__layout-container">
<input class="react-tagsinput-input" placeholder="Поиск"></span></div></div></div></div></div>
</body></html>`;
function contrast(a,b){
  const light=color=>color.match(/\d+/g).map(s=>+s/255)
    .map(x=>x<=0.04045?x/12.92:((x+.055)/1.055)**2.4)
    .reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0)+.05;
  return +Math.max(light(a)/light(b),light(b)/light(a)).toFixed(2);
}
async function check(browser,dir,reference){
  const page=await browser.newPage({viewport:{width:720,height:410},serviceWorkers:'block'});
  try{
    await page.route('**/*',r=>r.abort());
    await page.setContent(fixture);
    for(const file of ['theme.css','cabinet.css'])await page.addStyleTag({path:path.join(dir,file)});
    const read=()=>page.evaluate(()=>{
      const css=sel=>getComputedStyle(document.querySelector(sel)),wrap=css('.react-tagsinput');
      return {bg:css('body').backgroundColor,name:css('.couriers-line__details-name').color,
        number:css('.couriers-line__details-number').color,title:css('.couriers-list__title-label').color,
        row:css('.couriers-line__item').backgroundColor,wrap:wrap.backgroundColor,border:wrap.borderBottomColor,
        field:css('input').backgroundColor,inner:css('input').outlineStyle,outer:wrap.outlineStyle,
        height:document.querySelector('.react-tagsinput').offsetHeight};
    });
    const theme=(value,on)=>page.evaluate(([v,on])=>{
      document.documentElement.dataset.rqTheme=v;
      document.documentElement.toggleAttribute('data-rq-cabinet',on);
    },[value,on]);
    await theme('light',true);const light=await read();
    await theme('dark',false);const native=await read();
    await theme('dark',true);const dark=await read();
    assert.equal(native.name,'rgb(38, 44, 51)');assert.equal(light.name,native.name);
    assert.equal(light.wrap,'rgb(255, 255, 255)');assert.equal(native.wrap,light.wrap);
    assert.equal(dark.height,light.height);
    if(!reference){
      for(const field of ['name','number','title'])assert(contrast(dark[field],dark.bg)>=4.5,field);
      assert.equal(dark.wrap,dark.field);assert.notEqual(dark.wrap,light.wrap);
      assert(contrast(dark.border,dark.wrap)>=3);
      await page.hover('.couriers-line__details-name');const hover=await read();
      assert(contrast(hover.name,hover.row)>=4.5);assert(contrast(hover.number,hover.row)>=4.5);
      await page.focus('input');const focus=await read();
      assert.equal(focus.outer,'solid');assert.equal(focus.inner,'none');assert.notEqual(focus.border,dark.border);
      await theme('light',true);await page.locator('input').blur();await page.mouse.move(0,0);
      assert.deepEqual(await read(),light);
    }
    return {light,native,dark,ratio:contrast(dark.name,dark.bg)};
  }finally{await page.close()}
}
(async()=>{
  const browser=await chromium.launch({channel:'chromium',headless:true,chromiumSandbox:true,
    proxy:{server:'http://127.0.0.1:9'},args:['--disable-quic','--host-resolver-rules=MAP * ~NOTFOUND']});
  try{
    const [current=path.join(__dirname,'../extension'),previous]=process.argv.slice(2);
    const now=await check(browser,current,false);
    const planning=await checkPlanning(browser,current,contrast,false);
    const calendar=await checkCalendar(browser,current,contrast,false);
    const route=await checkRoute(browser,current,contrast,false);
    const interactions=await checkInteractions(browser,current,contrast);
    const menus=await checkMenus(browser,current,contrast);
    const imports=await checkImports(browser,current,contrast);
    const actions=await checkActions(browser,current,contrast);
    console.log('Monitoring actions, minimum contrast',actions.stats);
    console.log('Monitoring imports',imports.stats);
    console.log('Planning menus and dialogs',menus.stats);
    console.log('Interactive states, minimum contrast',interactions.min,'samples',interactions.count,'header',interactions.headerContrast);
    if(previous){
      const oldActions=await checkActions(browser,previous,contrast,true);
      assert.deepEqual(actions.light,oldActions.light);
      console.log('Previous monitoring actions',oldActions.stats);
      const oldImports=await checkImports(browser,previous,contrast,true);
      assert.deepEqual(imports.light,oldImports.light);
      console.log('Previous imports',oldImports.stats);
      const oldMenus=await checkMenus(browser,previous,contrast,true);
      assert.deepEqual(menus.light,oldMenus.light);
      console.log('Previous planning menus and dialogs',oldMenus.stats);
      const previousStates=await checkInteractions(browser,previous,contrast,true);
      assert.deepEqual(interactions.light,previousStates.light);
      console.log('Previous interactive states, minimum contrast',previousStates.min,'bright surfaces',previousStates.bright,'header',previousStates.headerContrast);
      const oldRoute=await checkRoute(browser,previous,contrast,true);
      assert.deepEqual(route.light,oldRoute.light);
      assert.deepEqual(route.native,oldRoute.native);
      console.log('Previous route bright surfaces',oldRoute.bright,'minimum contrast',oldRoute.min);
      const old=await check(browser,previous,true);
      const before=await checkPlanning(browser,previous,contrast,true);
      const oldCalendar=await checkCalendar(browser,previous,contrast,true);
      assert.deepEqual(calendar.light,oldCalendar.light);
      console.log('Previous calendar bright samples',oldCalendar.bright);
      assert.deepEqual(planning.light,before.light);
      console.log('Previous planning title contrast',before.title);
      assert.deepEqual(now.light,old.light);assert.deepEqual(now.native,old.native);
      assert.equal(now.dark.height,old.dark.height);
      console.log('Previous name contrast',old.ratio,'search background',old.dark.wrap);
    }
    console.log('Name contrast',now.ratio,'search background',now.dark.wrap,'height',now.dark.height);
    console.log('Planning title contrast',planning.title,'minimum',planning.min,'labels',planning.count);
    console.log('Calendar bright samples',calendar.bright,'minimum contrast',calendar.min,'labels',calendar.count);
    console.log('Route bright surfaces',route.bright,'minimum contrast',route.min,'labels',route.count);
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
