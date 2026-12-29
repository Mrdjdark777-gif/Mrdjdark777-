#!/usr/bin/env node
/**
 * Суфлёр в настоящем браузере, в студии автора на ПК.
 *
 * Прежний суфлёр не работал в главном: кнопка «Старт» запускала часы, а текст
 * стоял. Поэтому проверяется не кнопка, а сам текст: поехал после старта,
 * стоит на паузе, читаемое слово — у строки чтения. И то, о чём владелец
 * просил отдельно (29 декабря): текст сам подстраивается под размер экрана,
 * вход — плиткой на главной, а в боковой панели и на планшете суфлёра нет.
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

 // Слушатель: раздела нет ни на главной, ни по ссылке.
 const guest=await open({width:1440,height:900},false,false);
 for(const url of ['/','/?view=prompter']){await guest.goto(base+url);await ready(guest);assert.equal(await guest.locator('.home-tile-prompter,.tt-pr-section').count(),0,'слушателю виден суфлёр: '+url);}
 await guest.context().close();
 // Телефон и планшет автора: суфлёр им не нужен, нижняя панель прежняя.
 for(const [name,size] of [['телефоне',{width:390,height:844}],['планшете',{width:1480,height:924}]]){
  const page=await open(size,true,true);await page.goto(base+'/');await ready(page);
  assert.equal(await page.locator('.home-tile-prompter').count(),0,'на '+name+' появился суфлёр');
  assert.equal(await page.locator('.bottom-nav-item').count(),6,'в нижней панели на '+name+' не шесть кнопок');
  await page.context().close();
 }

 const pc=await open({width:1920,height:945},false,true);
 await pc.goto(base+'/');await ready(pc);
 assert.equal(await pc.locator('.bottom-nav-item').count(),6,'в боковой панели не шесть кнопок');
 assert.equal(await pc.locator('.bottom-nav',{hasText:'Суфлёр'}).count(),0,'суфлёр снова в боковой панели');
 for(const [w,rows] of [[2560,1],[1920,1],[1800,1],[1600,1],[1180,1],[1100,2]]){
  await pc.setViewportSize({width:w,height:945});await sleep(250);
  const tops=await pc.locator('.home-actions .home-tile').evaluateAll(b=>b.map(x=>Math.round(x.getBoundingClientRect().top)));
  const gap=await pc.evaluate(()=>Math.round(document.querySelector('.home-actions').getBoundingClientRect().left-document.querySelector('.bottom-nav').getBoundingClientRect().right));
  assert.ok(gap>=16,'боковая панель студии ложится на плитки при ширине '+w+': зазор '+gap+' px');
  assert.equal(new Set(tops).size,rows,'плитки главной при ширине '+w+' не в '+rows+' ряд(а): '+tops);
 }
 await pc.setViewportSize({width:1920,height:945});
 await pc.locator('.home-tile-prompter').click();await pc.locator('.tt-pr-section').waitFor();

 // Файл прежнего суфлёра и обычный текст.
 const put=(name,mimeType,text)=>pc.setInputFiles('.tt-pr-scripts input[type=file]',{name,mimeType,buffer:Buffer.from(text)});
 const title=text=>pc.locator('.tt-pr-main h2',{hasText:text}).waitFor({timeout:10000});
 await put('old.html','text/html',`<!DOCTYPE html><title>True Thrills • Старый • Суфлёр</title><script>const parts=${JSON.stringify([{n:'01',title:'Берег',pause:7,lines:[['З','Лодка стоит.']]}])};</script>`);
 await title('Старый');
 await put('нет.html','text/html','<html><p>Просто страница</p></html>');await pc.getByText('В этом файле нет сценария').waitFor({timeout:5000});
 await put('Проба.md','text/markdown','# Проба\n\n'+SCRIPT);await title('Проба');
 // Правка в студии и удаление выбранного: открывается тот, что остался.
 await pc.getByRole('button',{name:'Изменить сценарий'}).click();
 const box=pc.locator('.tt-pr-source');assert.match(await box.inputValue(),/Другое начало/);
 for(const h of [945,768]){await pc.setViewportSize({width:1920,height:h});await sleep(200);const cut=await pc.evaluate(()=>{const d=document.querySelector('.editor-dialog').getBoundingClientRect(),b=[...document.querySelectorAll('.editor-actions button')].at(-1).getBoundingClientRect();return Math.round(b.bottom-d.bottom);});assert.ok(cut<=0,'в окне правки срезаны кнопки при высоте '+h+': на '+cut+' px');}
 await pc.setViewportSize({width:1920,height:945});
 await pc.locator('.editor-dialog input').fill('Проба 2');await pc.getByRole('button',{name:'Сохранить'}).click();await title('Проба 2');
 await pc.locator('.editor-dialog').waitFor({state:'detached'});
 await pc.locator('.tt-pr-scripts li button',{hasText:'Старый'}).click();await title('Старый');
 await pc.locator('.tt-pr-head').getByRole('button').nth(1).click();await pc.locator('[data-slot=alert-dialog-content]').getByRole('button').last().click();
 await title('Проба 2');assert.equal(await pc.locator('.tt-pr-scripts li').count(),1);
 await sleep(400);await shot(pc,'section');
 for(const w of [1920,1280,1040]){await pc.setViewportSize({width:w,height:945});await sleep(200);assert.ok(await pc.evaluate(()=>document.documentElement.scrollWidth-innerWidth)<=1,'раздел шире окна '+w);}
 await pc.setViewportSize({width:1920,height:945});

 const start=async()=>{await pc.locator('.tt-pr-open').click();await pc.locator('.tt-pr-roll [data-w]').first().waitFor();};
 assert.equal(await pc.locator('.tt-beams').count(),1);
 await start();await sleep(500);
 assert.equal(await pc.locator('.tt-beams').count(),0,'фон студии рисуется под суфлёром и отнимает кадры у текста');
 const still=await look(pc);assert.equal(still.total,92,'в тексте не те слова (запасная сцена попала в «Весь текст»?)');
 assert.equal(still.word,0);assert.equal(still.phase,'idle');

 // Текст подстраивается под экран: крупнее на большом, не шире панели, и
 // строк видно от четырёх до десяти в любом окне.
 const fit=()=>pc.evaluate(()=>{const text=document.querySelector('.tt-pr-text'),stage=document.querySelector('.tt-pr-stage').getBoundingClientRect(),roll=document.querySelector('.tt-pr-roll').getBoundingClientRect(),s=getComputedStyle(text);
  const bar=document.querySelector('.tt-pr-bar').getBoundingClientRect();
  return {font:parseFloat(s.fontSize),rows:stage.height/parseFloat(s.lineHeight),inside:roll.left>=stage.left&&roll.right<=stage.right,wide:Math.max(...[...document.querySelectorAll('.tt-pr-roll [data-w]')].map(w=>w.getBoundingClientRect().right))<=stage.right,bar:bar.left>=0&&bar.right<=innerWidth&&bar.bottom<=innerHeight};});
 const sizes={};
 for(const [w,h] of [[2560,1440],[1920,1080],[1920,945],[1366,650],[960,945],[700,900],[1280,480]]){
  await pc.setViewportSize({width:w,height:h});await sleep(250);const name=w+'×'+h,f=await fit();sizes[name]=f.font;
  assert.ok(f.inside&&f.wide,'текст не помещается по ширине в окне '+name);assert.ok(f.bar,'кнопки не помещаются в окне '+name);
  assert.ok(f.rows>=4&&f.rows<=19,'в окне '+name+' видно строк: '+f.rows.toFixed(1));
  await until(pc,l=>l.off<l.line*.9,'в окне '+name+' строка чтения в стороне от слова');
 }
 assert.ok(sizes['2560×1440']>sizes['1920×945']*1.3&&sizes['1920×945']>sizes['1366×650']*1.3&&sizes['1366×650']>sizes['700×900']*1.2,'размер букв не меняется вместе с окном: '+JSON.stringify(sizes));
 await pc.setViewportSize({width:1920,height:945});await sleep(250);
 const auto=(await fit()).font;
 await pc.keyboard.press('+');await pc.keyboard.press('+');await sleep(150);assert.ok(Math.abs((await fit()).font-auto*1.2)<1,'«+» не увеличивает буквы');
 await pc.keyboard.press('0');await sleep(150);assert.ok(Math.abs((await fit()).font-auto)<.5,'«0» не возвращает размер под экран');

 // Старт.
 const from=await look(pc);
 await pc.keyboard.press('Space');const started=performance.now();await sleep(600);
 assert.equal((await look(pc)).phase,'lead','нет отсчёта перед стартом');
 const clear=await pc.evaluate(()=>{const c=document.querySelector('.tt-pr-lead>span').getBoundingClientRect(),w=document.querySelector('[data-w]').getBoundingClientRect();return c.top-w.bottom;});
 assert.ok(clear>=0,'отсчёт закрывает строку, с которой начинать');await shot(pc,'lead');
 await sleep(Math.max(0,8000-(performance.now()-started)));
 const run=await look(pc),due=((performance.now()-started)/1000-3)*2;
 assert.equal(run.phase,'run','после отсчёта текст не пошёл');
 assert.ok(from.top-run.top>run.line*.6,'«Старт» нажат, а текст стоит: сдвиг '+(from.top-run.top).toFixed(1)+' px');
 assert.ok(Math.abs(run.word-due)<=3,'при 120 сл/мин к этому времени положено '+due.toFixed(1)+' слов, а прочитано '+run.word);
 assert.ok(run.off<run.line*.9,'читаемое слово в '+Math.round(run.off)+' px от строки чтения');
 await shot(pc,'reading');
 assert.equal(await pc.locator('.tt-prompter.is-quiet').count(),1,'кнопки не ушли во время чтения');
 // Окно поменяли на ходу: слово то же и по-прежнему у строки чтения.
 await pc.setViewportSize({width:1100,height:700});const turned=await until(pc,l=>l.off<l.line*.9,'после смены окна слово не у строки чтения');
 assert.ok(turned.word>=run.word&&turned.word<=run.word+8,'после смены окна место потеряно: со слова '+run.word+' на '+turned.word);
 await pc.setViewportSize({width:1920,height:945});

 // Пауза касанием текста: стоит.
 await pc.mouse.click(960,420);const p1=await until(pc,l=>l.phase==='idle','щелчок по тексту не ставит паузу');await sleep(1200);
 assert.equal((await look(pc)).top,p1.top,'на паузе текст едет');
 await pc.keyboard.press('ArrowDown');const next=await until(pc,l=>l.word>p1.word,'стрелка не перешла к следующей фразе');
 await pc.mouse.move(900,500);await pc.mouse.wheel(0,300);await until(pc,l=>l.word>next.word,'колесо не двигает текст');await sleep(400);
 const rolled=await look(pc);await sleep(400);assert.equal((await look(pc)).word,rolled.word,'после колеса текст вернулся');
 // Колесо и сразу пробел: старт не должен отмениться.
 await pc.mouse.wheel(0,40);await pc.keyboard.press('Space');await sleep(500);assert.equal((await look(pc)).phase,'lead','старт сразу после колеса отменился');
 await pc.keyboard.press('Space');await until(pc,l=>l.phase==='idle','пауза во время отсчёта не сработала');
 // Мышью за текст: потянули вниз — вернулись назад, без случайного старта.
 await pc.mouse.move(900,400);await pc.mouse.down();await pc.mouse.move(900,640,{steps:6});await pc.mouse.up();
 const pulled=await until(pc,l=>l.word<rolled.word,'текст не тянется мышью');assert.equal(pulled.phase,'idle','протяжка запустила чтение');

 // Студия под суфлёром не ловит клавиши, а после закрытия на месте.
 assert.equal(await pc.evaluate(()=>document.querySelector('.app-shell').inert),true);
 await pc.keyboard.press('Escape');await pc.locator('.tt-prompter').waitFor({state:'detached'});
 await pc.locator('.tt-beams').waitFor({state:'attached',timeout:3000}); // фон студии вернулся
 assert.ok(await pc.evaluate(()=>document.querySelector('.bottom-nav').getBoundingClientRect().left>=0&&!document.querySelector('.app-shell').inert),'студия осталась за краем экрана или не отвечает');

 // «Ждать меня»: доезжает до конца сцены и стоит.
 await pc.getByLabel('Ждать меня в конце сцены').click();
 await start();await pc.keyboard.press('Home');
 await until(pc,l=>l.word===0,'Home не вернул в начало');
 for(const w of [30,42]){await pc.keyboard.press('ArrowDown');await until(pc,l=>l.word===w,'стрелка не привела к слову '+w);}
 await pc.keyboard.press('Space');await pc.locator('.tt-prompter[data-phase=held]').waitFor({timeout:15000});await shot(pc,'held');
 const held=await look(pc);await pc.keyboard.press('Space');await until(pc,l=>l.word>held.word+1,'после конца сцены текст не пошёл дальше');

 // Темп на ходу: слово то же. Кнопки во время чтения спрятаны: сначала их будит мышь.
 await pc.mouse.move(700,600);await pc.locator('.tt-prompter:not(.is-quiet)').waitFor({timeout:2000});
 const before=await look(pc),t0=performance.now();await pc.getByRole('button',{name:'Быстрее'}).click();await sleep(120);
 const after=await look(pc),could=(performance.now()-t0)/1000*2.2+1.5;
 assert.ok(after.word>=before.word&&after.word-before.word<=could,'смена темпа сбила место: со слова '+before.word+' на '+after.word);

 // Сеть пропала — чтение не останавливается.
 await pc.context().setOffline(true);const cut=await look(pc);assert.equal(cut.phase,'run');
 await until(pc,l=>l.word>cut.word+2,'без связи чтение встало');await pc.context().setOffline(false);

 // Закрыли на ходу: дальше текст сам не едет.
 await pc.keyboard.press('Escape');await pc.locator('.tt-prompter').waitFor({state:'detached'});await sleep(400);
 const stopped=await pc.locator('.tt-pr-place .tt-pr-clock').innerText();await sleep(1600);
 assert.equal(await pc.locator('.tt-pr-place .tt-pr-clock').innerText(),stopped,'закрытый суфлёр продолжает идти');

 // Конец текста и повтор.
 await start();for(let i=0;i<30&&(await look(pc)).phase!=='ended';i++){await pc.keyboard.press('ArrowDown');await sleep(120);}
 assert.equal((await look(pc)).phase,'ended');
 await pc.keyboard.press('Space');await until(pc,l=>l.word===0,'повтор начался не с начала');
 await pc.keyboard.press('Space');await until(pc,l=>l.phase==='idle','пауза не сработала');

 // Перезагрузка страницы не теряет сценарий, место и настройки.
 await pc.keyboard.press('ArrowDown');const kept=await until(pc,l=>l.word===30,'стрелка не привела к слову 30');await sleep(200);
 await pc.goto(base+'/?view=prompter');await ready(pc);await title('Проба 2');
 assert.equal(await pc.getByLabel('Ждать меня в конце сцены').getAttribute('data-state'),'checked','настройка не сохранилась');
 await start();await until(pc,l=>l.word===kept.word,'после перезагрузки место потеряно');
 assert.deepEqual(errors,[],'ошибки страницы: '+errors.join('; '));
 console.log('PASS: суфлёр — открывается плиткой с главной, в панели и на планшете его нет; «Старт» двигает текст в заданном темпе, слово у строки чтения; буквы подстраиваются под окно от 700×900 до 2560×1440, место при этом не теряется; пауза, фразы, колесо, протяжка, конец сцены и темп на ходу работают; без связи чтение продолжается, закрытый суфлёр стоит');
}finally{await browser?.close();server.kill();await rm(dir,{recursive:true,force:true});}
