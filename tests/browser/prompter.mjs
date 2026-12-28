#!/usr/bin/env node
/**
 * Суфлёр в настоящем браузере: монитор автора и планшет рядом с камерой.
 *
 * Прежний суфлёр не работал в главном: кнопка «Старт» запускала часы, а текст
 * стоял. Поэтому проверяется не кнопка, а сам текст: поехал после старта,
 * стоит на паузе, читаемое слово — у строки чтения, а планшет с другим
 * размером букв показывает то же слово.
 *
 * Временная база; рабочие данные не трогаются. TT_SHOTS — папка для снимков.
 */
import {chromium} from 'playwright';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const root=process.cwd(),dir=await mkdtemp(path.join(root,'.test-tmp-prompter-'));
const env={...process.env,DATABASE_PATH:path.join(dir,'db.sqlite'),STORAGE_DIR:path.join(dir,'storage'),THUMB_DIR:path.join(dir,'thumbs'),LIVE_DIR:path.join(dir,'live'),SESSION_SECRET:'chk-secret-not-production',ADMIN_PASSWORD:'chk-password',FIREBASE_SERVICE_ACCOUNT_FILE:'',NODE_ENV:'production'};
execFileSync(process.execPath,['node_modules/drizzle-kit/bin.cjs','migrate'],{env,stdio:'ignore'});
const port=3271,base='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{env,stdio:['ignore','ignore','inherit']});
let browser;
// Выдуманный текст: настоящие сценарии в публичный репозиторий не кладём.
const words='лодка стоит у берега и тихо качается пока ветер гонит по воде мелкую рябь'.split(' ');
const long=n=>Array.from({length:n},(_,i)=>words[i%words.length]).join(' ')+'.';
const SCRIPT=`## 01 · Берег (7 с)\n\n${long(30)}\n\n[Камера ниже.]\n\nВ КАДРЕ: ${long(12)} // ${long(10)}\n\n##? 01Б · Другое начало\n\n${long(8)}\n\n## 02 · Лес\n\n${long(40)}`;
try{
 for(let i=0;i<80;i++){try{await fetch(base+'/api/health');break;}catch{await new Promise(r=>setTimeout(r,250));}}
 const login=await fetch(base+'/api/auth',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'chk-password'})});
 const cookie=login.headers.get('set-cookie').split(';')[0],eq=cookie.indexOf('=');
 assert.equal((await fetch(base+'/api/library',{method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify({action:'setup'})})).status,200);
 browser=await chromium.launch({executablePath:process.env.TT_BROWSER_EXECUTABLE||undefined});
 const errors=[];
 const open=async(viewport,touch,owner)=>{
  const ctx=await browser.newContext({viewport,hasTouch:touch,isMobile:touch,locale:'ru-RU'});
  if(owner)await ctx.addCookies([{name:cookie.slice(0,eq),value:cookie.slice(eq+1),url:base}]);
  // Размытие лучей фона студии без видеокарты занимает секунды на кадр и забивает очередь.
  await ctx.addInitScript(()=>Object.defineProperty(CanvasRenderingContext2D.prototype,'filter',{set(){},get:()=>'none'}));
  const page=await ctx.newPage();page.on('pageerror',e=>errors.push(e.message));return page;
 };
 const ready=async page=>{await page.waitForFunction(()=>!document.querySelector('.splash'),null,{timeout:15000});await page.waitForTimeout(300);};
 const shot=(page,name)=>process.env.TT_SHOTS?page.screenshot({path:path.join(process.env.TT_SHOTS,name+'.png')}):null;
 // Что на экране чтения: сдвиг текста, номер слова на строке чтения и насколько оно от неё далеко.
 const look=page=>page.evaluate(()=>{
  const all=[...document.querySelectorAll('.tt-pr-roll [data-w]')],read=all.filter(w=>w.classList.contains('is-read')).length;
  const now=all[Math.min(read,all.length-1)].getBoundingClientRect(),guide=document.querySelector('.tt-pr-guide').getBoundingClientRect();
  return {top:document.querySelector('.tt-pr-roll').getBoundingClientRect().top,word:read,total:all.length,off:Math.abs((now.top+now.bottom)/2-(guide.top+guide.bottom)/2),line:now.height,phase:document.querySelector('.tt-prompter').dataset.phase};
 });
 // Нажать и дождаться слова: на медленной машине кадр приходит не сразу.
 const until=async(page,ok,what)=>{for(let i=0;i<40;i++){const l=await look(page);if(ok(l))return l;await sleep(100);}assert.fail(what+': '+JSON.stringify(await look(page)));};
 const sleep=ms=>new Promise(r=>setTimeout(r,ms));

 // Слушатель: раздела нет, по ссылке — вход.
 const guest=await open({width:1440,height:900},false,false);
 await guest.goto(base+'/');await ready(guest);
 assert.equal(await guest.locator('.bottom-nav-prompter,.tt-pr-section').count(),0,'слушателю виден суфлёр');
 await guest.goto(base+'/?view=prompter&screen=1');await guest.waitForURL(/\/login\?to=prompter/,{timeout:15000});
 await guest.fill('input[type=password]','chk-password');await guest.click('button[type=submit]');
 await guest.waitForURL(/view=prompter&screen=1/,{timeout:15000});await guest.locator('.tt-prompter').waitFor({timeout:15000});
 await guest.context().close();

 // Телефон автора: нижняя панель прежняя, из шести кнопок.
 const phone=await open({width:390,height:844},true,true);
 await phone.goto(base+'/');await ready(phone);
 assert.equal(await phone.locator('.bottom-nav-item').count(),6,'в нижней панели телефона появилась лишняя кнопка');
 await phone.context().close();

 const pc=await open({width:1920,height:945},false,true);
 await pc.goto(base+'/');await ready(pc);
 await pc.locator('.bottom-nav-prompter').click();await pc.locator('.tt-pr-section').waitFor();
 // Семь кнопок панели помещаются и в невысоком окне ноутбука.
 await pc.setViewportSize({width:1366,height:600});await sleep(300);
 const rail=await pc.evaluate(()=>{const r=document.querySelector('.bottom-nav').getBoundingClientRect();return {top:r.top,left:innerHeight-r.bottom};});
 assert.ok(rail.top>=0&&rail.left>=0,'боковая панель студии не помещается в окно 1366×600: '+JSON.stringify(rail));
 await pc.setViewportSize({width:1920,height:945});
 // Файл прежнего суфлёра.
 const old=`<!DOCTYPE html><title>True Thrills • Старый • Суфлёр</title><script>const parts=${JSON.stringify([{n:'01',title:'Берег',pause:7,lines:[['З','Лодка стоит.']]}])};</script>`;
 await pc.setInputFiles('.tt-pr-scripts input[type=file]',{name:'old.html',mimeType:'text/html',buffer:Buffer.from(old)});
 await pc.locator('.tt-pr-main h2',{hasText:'Старый'}).waitFor({timeout:10000});
 await pc.setInputFiles('.tt-pr-scripts input[type=file]',{name:'Проба.md',mimeType:'text/markdown',buffer:Buffer.from('# Проба\n\n'+SCRIPT)});
 await pc.locator('.tt-pr-main h2',{hasText:'Проба'}).waitFor({timeout:10000});
 await sleep(400);await shot(pc,'section');
 assert.ok(await pc.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=1,'раздел шире экрана');
 assert.match(await pc.locator('.tt-pr-qr').getAttribute('data-qr-url'),/view=prompter&screen=1$/);

 const start=async()=>{await pc.locator('.tt-pr-open').click();await pc.locator('.tt-pr-roll [data-w]').first().waitFor();};

 // Планшет Tab S8 Ultra: сенсорный, свой размер букв.
 const tab=await open({width:1480,height:924},true,true);
 await tab.goto(base+'/?view=prompter&screen=1');await tab.locator('.tt-pr-roll [data-w]').first().waitFor({timeout:15000});await ready(tab);
 await pc.locator('.tt-pr-link.is-on').waitFor({timeout:8000});
 for(let i=0;i<4;i++)await tab.getByRole('button',{name:'Буквы больше'}).click();

 assert.equal(await pc.locator('.tt-beams').count(),1);
 await start();await sleep(500);
 assert.equal(await pc.locator('.tt-beams').count(),0,'фон студии рисуется под суфлёром и отнимает кадры у текста');
 const still=await look(pc);assert.equal(still.total,92,'в тексте не те слова (запасная сцена попала в «Весь текст»?)');
 assert.equal(still.word,0);assert.equal(still.phase,'idle');
 await pc.keyboard.press('Space');const started=performance.now();await sleep(600);
 assert.equal((await look(pc)).phase,'lead','нет отсчёта перед стартом');
 assert.equal((await look(tab)).phase,'lead','планшет не увидел старт с ПК');await shot(pc,'lead');
 await sleep(8000-(performance.now()-started));
 const [run,far]=await Promise.all([look(pc),look(tab)]);const due=((performance.now()-started)/1000-3)*2;
 assert.equal(run.phase,'run');
 assert.ok(still.top-run.top>run.line*.6,'«Старт» нажат, а текст стоит: сдвиг '+(still.top-run.top).toFixed(1)+' px');
 assert.ok(Math.abs(run.word-due)<=3,'при 120 сл/мин к этому времени положено '+due.toFixed(1)+' слов, а прочитано '+run.word);
 assert.ok(run.off<run.line*.9,'читаемое слово в '+Math.round(run.off)+' px от строки чтения');
 assert.ok(Math.abs(run.word-far.word)<=1,'ПК на слове '+run.word+', планшет на '+far.word);
 assert.ok(far.off<far.line*.9,'на планшете читаемое слово не у строки чтения');
 assert.ok(far.line>run.line*1.1,'размер букв планшета не свой');
 await shot(pc,'reading');await shot(tab,'tablet');

 // Кнопки уходят, пока идёт текст.
 assert.equal(await pc.locator('.tt-prompter.is-quiet').count(),1,'кнопки не ушли во время чтения');

 // Пауза с планшета — касанием текста: стоят оба.
 await tab.locator('.tt-pr-stage').tap();await sleep(500);
 const [p1,t1]=await Promise.all([look(pc),look(tab)]);await sleep(1200);const [p2,t2]=await Promise.all([look(pc),look(tab)]);
 assert.equal(p1.phase,'idle','пауза с планшета не дошла до ПК');assert.equal(p1.top,p2.top,'на паузе текст ПК едет');assert.equal(t1.top,t2.top,'на паузе текст планшета едет');

 // Стрелка — следующая фраза, на обоих экранах.
 await pc.keyboard.press('ArrowDown');await sleep(500);
 const [next,nextTab]=await Promise.all([look(pc),look(tab)]);
 assert.ok(next.word>p2.word,'стрелка не перешла к следующей фразе');assert.equal(next.word,nextTab.word,'фразы на экранах разошлись');
 // Колесо двигает текст руками и оставляет его там.
 await pc.mouse.move(900,500);await pc.mouse.wheel(0,300);await sleep(700);
 const rolled=await look(pc);assert.ok(rolled.word>next.word,'колесо не двигает текст');assert.equal((await look(tab)).word,rolled.word,'планшет не пошёл за колесом');

 // «Ждать меня»: доезжает до конца сцены и стоит.
 await pc.keyboard.press('Escape');await pc.locator('.tt-prompter').waitFor({state:'detached'});
 await pc.locator('.tt-beams').waitFor({state:'attached',timeout:3000}); // фон студии вернулся
 assert.ok(await pc.evaluate(()=>document.querySelector('.bottom-nav').getBoundingClientRect().left>=0),'студия осталась за краем экрана');
 await pc.getByLabel('Ждать меня в конце сцены').check();
 await start();await pc.keyboard.press('Home');
 await until(pc,l=>l.word===0,'Home не вернул в начало');
 for(const w of [30,42]){await pc.keyboard.press('ArrowDown');await until(pc,l=>l.word===w,'стрелка не привела к слову '+w);}
 await pc.keyboard.press('Space');await pc.locator('.tt-prompter[data-phase=held]').waitFor({timeout:15000});
 await tab.locator('.tt-prompter[data-phase=held]').waitFor({timeout:3000});await shot(pc,'held');
 const held=await look(pc);await pc.keyboard.press('Space');await sleep(3200);
 assert.ok((await look(pc)).word>held.word,'после конца сцены текст не пошёл дальше');

 // Темп на ходу: слово то же.
 // Кнопки во время чтения спрятаны: сначала их будит мышь.
 await pc.mouse.move(700,600);await pc.locator('.tt-prompter:not(.is-quiet)').waitFor({timeout:2000});
 const before=await look(pc),t0=performance.now();await pc.getByRole('button',{name:'Быстрее'}).click();await sleep(120);
 const after=await look(pc),could=(performance.now()-t0)/1000*2.2+1.5;
 assert.ok(after.word>=before.word&&after.word-before.word<=could,'смена темпа сбила место: со слова '+before.word+' на '+after.word);

 // Сервер замолчал — чтение на ПК не останавливается.
 await pc.context().setOffline(true);const cut=await look(pc);assert.equal(cut.phase,'run');
 await until(pc,l=>l.word>cut.word+2,'без связи чтение встало');
 await pc.locator('.tt-pr-offline').waitFor({timeout:4000});await pc.context().setOffline(false);
 await pc.locator('.tt-pr-offline').waitFor({state:'detached',timeout:8000});

 // Конец текста и повтор.
 for(let i=0;i<30&&(await look(pc)).phase!=='ended';i++){await pc.keyboard.press('ArrowDown');await sleep(120);}
 assert.equal((await look(pc)).phase,'ended');
 await pc.keyboard.press('Space');await until(pc,l=>l.word===0,'повтор начался не с начала');
 await pc.keyboard.press('Space');

 // Перезагрузка страницы не теряет сценарий и место.
 await until(pc,l=>l.phase==='idle','пауза не сработала');await pc.keyboard.press('ArrowDown');const kept=await until(tab,l=>l.word===30,'планшет не перешёл к фразе');
 await pc.goto(base+'/?view=prompter');await ready(pc);await start();await until(pc,l=>l.word===kept.word,'после перезагрузки место потеряно');
 assert.deepEqual(errors,[],'ошибки страницы: '+errors.join('; '));
 console.log('PASS: суфлёр — «Старт» двигает текст в заданном темпе, слово у строки чтения; ПК и планшет на одном слове; пауза, фразы, колесо, конец сцены и темп на ходу работают с обоих экранов; без связи чтение продолжается; слушателю раздел закрыт');
}finally{await browser?.close();server.kill();await rm(dir,{recursive:true,force:true});}
