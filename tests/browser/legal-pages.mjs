#!/usr/bin/env node
/**
 * Политика и правила глазами слушателя на телефоне.
 *
 * Владелец нашёл это сам 29 декабря: стрелка «назад» выбрасывала из настроек
 * на главную, строка с кнопками уезжала под полоску состояния, а смена языка
 * пряталась за словом «English». Здесь проверяется путь целиком: ушли из
 * настроек, сменили язык и документ, вернулись — снова настройки, причём и
 * стрелкой на странице, и системной «Назад».
 *
 * Временная база; рабочие данные не трогаются. TT_SHOTS — папка для снимков.
 */
import {chromium} from 'playwright';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const root=process.cwd(),dir=await mkdtemp(path.join(root,'.test-tmp-legal-'));
const env={...process.env,DATABASE_PATH:path.join(dir,'db.sqlite'),STORAGE_DIR:path.join(dir,'storage'),THUMB_DIR:path.join(dir,'thumbs'),LIVE_DIR:path.join(dir,'live'),SESSION_SECRET:'chk-secret-not-production',ADMIN_PASSWORD:'chk-password',FIREBASE_SERVICE_ACCOUNT_FILE:'',NODE_ENV:'production'};
execFileSync(process.execPath,['node_modules/drizzle-kit/bin.cjs','migrate'],{env,stdio:'ignore'});
const port=3272,base='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{env,stdio:['ignore','ignore','inherit']});
let browser;
try{
 for(let i=0;i<80;i++){try{await fetch(base+'/api/health');break;}catch{await new Promise(r=>setTimeout(r,250));}}
 const login=await fetch(base+'/api/auth',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'chk-password'})});
 const cookie=login.headers.get('set-cookie').split(';')[0],eq=cookie.indexOf('=');
 for(const body of [{action:'setup'},{action:'legal',name:'True Thrills Test',contact:'legal@example.org'}])
  assert.equal((await fetch(base+'/api/library',{method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify(body)})).status,200);
 browser=await chromium.launch({executablePath:process.env.TT_BROWSER_EXECUTABLE||undefined});
 const errors=[];
 const open=async(viewport,{touch=true,owner=false,locale='ru-RU'}={})=>{
  const ctx=await browser.newContext({viewport,hasTouch:touch,isMobile:touch,locale});
  if(owner)await ctx.addCookies([{name:cookie.slice(0,eq),value:cookie.slice(eq+1),url:base}]);
  await ctx.addInitScript(()=>Object.defineProperty(CanvasRenderingContext2D.prototype,'filter',{set(){},get:()=>'none'}));
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));return page;
 };
 const ready=async page=>{await page.waitForFunction(()=>!!document.querySelector('.main-content')&&!document.querySelector('.splash'),null,{timeout:15000});await page.waitForTimeout(300);};
 const view=page=>page.locator('.main-content').getAttribute('data-view');
 const shot=(page,name)=>process.env.TT_SHOTS?page.screenshot({path:path.join(process.env.TT_SHOTS,name+'.png')}):null;
 const leave=async(page,link)=>{await page.locator(link).first().click();await page.locator('.legal-page h1').waitFor();};
 const settings=async page=>{await page.goto(base+'/?mode=listen&client=android&view=home');await ready(page);await page.getByRole('button',{name:'Настройки'}).first().click();await page.locator('.legal-links').waitFor();};
 const heading=(page,text)=>page.locator('.legal-page h1',{hasText:text}).waitFor({timeout:10000});
 const pickLanguage=async(page,name)=>{await page.locator('.legal-lang-button').click();await page.locator('.legal-lang-list a',{hasText:name}).click();await page.locator('.legal-lang-button',{hasText:name}).waitFor();};

 const page=await open({width:360,height:640});
 // Стрелка на странице и системная «Назад»: сразу и после смены языка и документа.
 for(const [how,back] of [['стрелка',()=>page.locator('.legal-back').click()],['системная «Назад»',()=>page.goBack()]])for(const wander of [false,true]){
  await settings(page);
  await page.locator('.legal-links').scrollIntoViewIfNeeded();
  const before=await page.evaluate(()=>scrollY);
  await leave(page,'.legal-links a[href="/privacy"]');
  if(wander){await pickLanguage(page,'Italiano');await heading(page,'Informativa');await page.locator('.legal-tabs a',{hasText:'Termini'}).click();await heading(page,'Termini');}
  await back();await ready(page);
  assert.equal(await view(page),'settings',how+(wander?' после смены языка и документа':'')+' увела из настроек в другой раздел');
  const after=await page.evaluate(()=>scrollY);
  assert.ok(Math.abs(after-before)<60,how+': настройки открылись не на том месте: было '+before+', стало '+after);
 }
 // Сайт на ПК: из подвала раздела — обратно в этот раздел.
 const site=await open({width:1440,height:900},{touch:false});
 await site.goto(base+'/');await ready(site);await site.locator('.desk-tab',{hasText:'Аудио'}).click();await leave(site,'.site-footer a[href="/rules"]');
 await site.locator('.legal-back').click();await ready(site);assert.equal(await view(site),'podcasts','из подвала «Аудио» стрелка вернула не в «Аудио»');
 // Прямая ссылка: возвращаться некуда — главная.
 const direct=await open({width:390,height:844},{locale:'en-US'});
 await direct.goto(base+'/privacy?lang=en');await direct.locator('.legal-back').click();await ready(direct);assert.equal(await view(direct),'home','по прямой ссылке стрелка ведёт не на главную');
 // Каждый документ открывается на каждом языке, и язык переходит с вкладки на вкладку.
 for(const [code,privacy,rules] of [['ru','Политика','Правила'],['uk','Політика','Правила'],['ro','Politica','Reguli'],['it','Informativa','Termini'],['en','Privacy Policy','Terms and Conditions']]){
  await direct.goto(base+'/privacy?lang='+code);await heading(direct,privacy);
  await direct.locator('.legal-tabs a').nth(1).click();await heading(direct,rules);if(code==='en')await shot(direct,'legal-en');
  assert.equal(await direct.locator('main.legal-page').getAttribute('lang'),code,'правила на '+code+' открылись на другом языке');
  assert.equal(await direct.locator('.legal-lang-list a').count(),5,'в списке не пять языков');
 }

 // Вид: кнопки не мельче 48 px, ничего не вылезает вбок, даты нет, строка на месте при прокрутке.
 for(const width of [320,390]){
  for(const [locale,word] of [['ru-RU','Язык'],['uk-UA','Мова'],['ro-MD','Limba'],['it-IT','Lingua']]){
   const p=await open({width,height:844},{locale});const at=locale+', '+width+' px: ';
   for(const kind of ['privacy','rules']){
    await p.goto(base+'/'+kind);await p.locator('.legal-page h1').waitFor();
    assert.ok((await p.locator('.legal-lang-button').innerText()).startsWith(word),at+'на кнопке языка нет слова «'+word+'»');
    if(kind==='privacy'&&locale==='ru-RU')await shot(p,'legal-'+width);
    await p.locator('.legal-lang-button').click();
    const small=await p.locator('.legal-nav a,.legal-nav button,.legal-tabs a').evaluateAll(all=>all.filter(b=>b.getBoundingClientRect().height<48).map(b=>b.textContent));
    assert.deepEqual(small,[],at+'кнопки мельче 48 px');
    const wide=await p.evaluate(()=>[document.documentElement.scrollWidth-innerWidth,...[...document.querySelectorAll('.legal-nav a,.legal-nav button,.legal-tabs a')].map(b=>{const r=b.getBoundingClientRect();return Math.max(r.right-innerWidth,-r.left,b.scrollWidth-b.clientWidth);})].filter(x=>x>0));
    assert.deepEqual(wide,[],at+'верхняя строка не помещается');
    const row=await p.evaluate(()=>['.legal-back','.legal-lang-button'].map(s=>document.querySelector(s).getBoundingClientRect()).map(r=>[r.top,r.left,r.right]));
    assert.ok(row[0][0]===row[1][0]&&row[0][2]<=row[1][1]-6,at+'«Назад» и язык налезают друг на друга');
    assert.ok(row[0][0]>=20,at+'кнопки прижаты к верху: '+row[0][0]);
    if(kind==='privacy'&&locale==='ru-RU')await shot(p,'legal-'+width+'-menu');
    await p.mouse.click(30,700);assert.equal(await p.locator('.legal-lang-list').isVisible(),false,at+'список языков не закрылся нажатием мимо');
    assert.doesNotMatch(await p.locator('.legal-page').innerText(),/20\d\d-\d\d-\d\d|Последнее изменение|Остання зміна|Ultima modific/,at+'на странице снова дата изменения');
    await p.evaluate(()=>scrollTo(0,2000));await p.waitForTimeout(100);
    assert.ok(await p.evaluate(()=>{const r=document.querySelector('.legal-back').getBoundingClientRect();return scrollY>1000&&r.top>=0&&r.top<80;}),at+'при прокрутке «Назад» уехала с экрана');
   }
   await p.context().close();
  }
 }
 // Отступ под полоску состояния: браузер на ПК её не изображает, поэтому смотрим правило.
 const rule=await direct.evaluate(()=>[...document.styleSheets].flatMap(s=>[...s.cssRules]).find(r=>r.selectorText==='.legal-nav')?.cssText??'');
 assert.match(rule,/safe-area-inset-top/,'верхняя строка документа не отступает от полоски состояния телефона');
 // Системная «Назад» при открытом списке закрывает список.
 await direct.locator('.legal-lang-button').click();
 assert.equal(await direct.evaluate(()=>window.trueThrills.back()),true);await direct.waitForTimeout(100);
 assert.equal(await direct.locator('.legal-lang-list').isVisible(),false,'системная «Назад» не закрыла список языков');
 assert.equal(await direct.evaluate(()=>!!window.trueThrills),false,'после закрытия списка «Назад» остаётся перехваченной');

 // Студия автора на ПК: из настроек — обратно в настройки студии, а не в вид слушателя.
 const pc=await open({width:1920,height:945},{touch:false,owner:true});
 await pc.goto(base+'/?view=settings');await ready(pc);await leave(pc,'.legal-links a[href="/privacy"]');await shot(pc,'legal-pc');
 await pc.locator('.legal-back').click();await ready(pc);
 assert.equal(await view(pc),'settings');assert.equal(await pc.locator('.app-shell.is-author').count(),1,'из документа автор вернулся в вид слушателя');
 assert.deepEqual(errors,[],'ошибки страницы');
 console.log('PASS: из политики и правил возвращаются туда, откуда ушли; язык и раздел видны сразу, кнопки не мельче 48 px и не под полоской состояния, даты изменения нет');
}finally{await browser?.close();server.kill();await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
