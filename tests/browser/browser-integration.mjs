import {chromium} from 'playwright';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtemp,mkdir,rm} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
const root=process.cwd(),dir=await mkdtemp(path.join(root,'.test-tmp-ui-'));
const env={...process.env,DATABASE_PATH:path.join(dir,'db.sqlite'),STORAGE_DIR:path.join(dir,'storage'),LIVE_DIR:path.join(dir,'live'),SESSION_SECRET:'ui-test-secret-not-production',ADMIN_PASSWORD:'ui-test-password',FIREBASE_SERVICE_ACCOUNT_FILE:''};
execFileSync(process.execPath,['node_modules/drizzle-kit/bin.cjs','migrate'],{env,stdio:'inherit'});
await mkdir('outputs/ui',{recursive:true});
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3131'],{env,stdio:'inherit'});
let browser,worker;
try{
const base='http://127.0.0.1:3131';
for(let i=0;i<60;i++){try{await fetch(base+'/api/health');break;}catch{await new Promise(resolve=>setTimeout(resolve,250));}}
const login=await fetch(base+'/api/auth',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'ui-test-password'})});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];
async function post(data){const r=await fetch(base+'/api/library',{method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify(data)});assert.equal(r.status,200);return r.json();}
await post({action:'setup'});
worker=spawn(process.execPath,['server/live-worker.mjs'],{env,stdio:'inherit'});
const story=await post({kind:'story',title:'История у горного озера',body:'Дорога уходила к озеру. Ветер стихал, и становились слышны птицы.\n\n'.repeat(70),published:true});
const wav=Buffer.alloc(44+44100*2*8);wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(44100,24);wav.writeUInt32LE(88200,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
const upload=await fetch(base+'/api/audio',{method:'POST',headers:{cookie,'content-type':'audio/wav','x-upload-size':String(wav.length)},body:wav});assert.equal(upload.status,200);const {key}=await upload.json();
const podcast=await post({kind:'podcast',audioCategory:'podcast',title:'Проверка подкаста',audioKey:key,duration:8,published:true});
browser=await chromium.launch({channel:process.env.TT_BROWSER_EXECUTABLE?undefined:(process.env.TT_BROWSER_CHANNEL||'chrome'),executablePath:process.env.TT_BROWSER_EXECUTABLE,headless:true,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
try{
 const page=await browser.newPage({viewport:{width:390,height:844}});const errors=[],blocked=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error')console.log('Browser:',m.text());if(/Content Security Policy/i.test(m.text()))blocked.push(m.text());});
 await page.goto(base+'/?mode=listen&view=podcasts&post='+podcast.id);await page.locator('.podcast-player').waitFor();
 await page.waitForFunction(()=>{const a=document.querySelector('.podcast-player audio');return a&&a.currentTime>1&&a.duration===8;});
 const times=await page.locator('.podcast-times').innerText();assert.match(times,/00:08|0:08/);
 await page.locator('.player-extras select').first().selectOption('1.5');assert.equal(await page.locator('.podcast-player audio').evaluate(a=>a.playbackRate),1.5);
 await page.locator('.podcast-toggle').click();await page.waitForFunction(()=>document.querySelector('.podcast-player audio')?.paused===true);await page.screenshot({path:'outputs/ui/player-mobile.png',fullPage:true});
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 // Читалка в настоящем браузере: размер шрифта переживает перезапуск, и от
 // него меняется разбивка на страницы — значит страницы считает текст, а не
 // заранее заданное число.
 await page.goto(base+'/?mode=listen&view=stories&post='+story.id);await page.locator('.tt-reader-line').first().waitFor();await page.waitForTimeout(400);
 const pageCount=()=>page.evaluate(()=>Number(document.querySelector('.tt-reader-page-count')?.textContent.split('/')[1]));
 const small=await pageCount();
 assert.ok(small>1,'текст истории должен разбиться на страницы, а не остаться одной');
 await page.locator('[aria-label="Настройки чтения"]').click();await page.locator('.tt-reader-themes').waitFor();
 for(let i=0;i<3;i++){await page.locator('[aria-label="Больше"]').click();await page.waitForTimeout(250);}
 const big=await pageCount();
 assert.ok(big>small,'крупный шрифт обязан дать больше страниц: было '+small+', стало '+big);
 await page.screenshot({path:'outputs/ui/reader-mobile.png',fullPage:true});
 await page.locator('.tt-reader-sheet [aria-label="Отмена"]').click();
 await page.reload();await page.locator('.tt-reader-line').first().waitFor();await page.waitForTimeout(600);
 assert.equal(await pageCount(),big,'размер шрифта не пережил перезапуск: страниц стало '+await pageCount()+' вместо '+big);
 // Донат на главной остаётся виден и без настроенных площадок: это правило
 // проекта, а не украшение.
 await page.goto(base+'/?mode=listen');await page.locator('.support-strip,.support-card').first().waitFor();
 assert.ok((await page.locator('.support-strip,.support-card').first().innerText()).trim().length>0,'строка поддержки должна показывать текст');
 await post({action:'donations',links:[{kind:'boosty',url:'https://boosty.to/truethrills'},{kind:'paypal',url:'https://paypal.me/truethrills'}]});
 // Площадок две, и выбор между ними делает слушатель: сердечко на главной
 // открывает окно с обеими. Прежняя проверка требовала href у кнопки, то есть
 // у элемента, у которого его не бывает, и потому ничего не проверяла.
 await page.goto(base+'/?mode=listen');await page.locator('.support-button').waitFor();
 await page.locator('.support-button').click();
 await page.locator('.donate-choice').first().waitFor();
 assert.deepEqual(await page.locator('.donate-choice').evaluateAll(els=>els.map(el=>el.getAttribute('href'))),['https://boosty.to/truethrills','https://paypal.me/truethrills'],'в окне поддержки обе площадки');
 assert.deepEqual(await page.locator('.donate-choice span').allInnerTexts(),['Boosty','PayPal'],'площадки подписаны');
 await page.keyboard.press('Escape');
 // Плашка поддержки в плеере превратилась в сердечко у трёх точек, и оно
 // открывает тот же выбор площадки, что и на главной. Рядом с ним — явный
 // выход: раньше закрыть плеер можно было только системной кнопкой телефона.
 await page.goto(base+'/?mode=listen&view=podcasts&post='+podcast.id);await page.locator('.podcast-player.is-open').waitFor();
 await page.locator('.player-sheet-actions .player-donate').click();
 await page.locator('.donate-choice').first().waitFor();
 assert.deepEqual(await page.locator('.donate-choice').evaluateAll(els=>els.map(el=>el.getAttribute('href'))),['https://boosty.to/truethrills','https://paypal.me/truethrills'],'в плеере поддержка тоже даёт выбор площадки');
 // Escape закрывает окно выбора, а заодно доходит до плеера и сворачивает
 // его — поэтому перед проверкой выхода разворачиваем обратно.
 await page.keyboard.press('Escape');await page.waitForTimeout(300);
 if(await page.locator('.podcast-player.is-mini').count()){await page.locator('.mini-open').click();await page.locator('.podcast-player.is-open').waitFor();}
 assert.equal(await page.locator('.podcast-player .player-support').count(),0,'широкая плашка поддержки из плеера убрана');
 await page.locator('.player-close').click();await page.waitForTimeout(300);
 assert.equal(await page.locator('.podcast-player').count(),0,'кнопка закрытия закрывает плеер, а не сворачивает его');
 // Ссылка по языку телефона осталась на плашке поддержки главной: слот там
 // один. PayPal в России не работает, Boosty за её пределами почти не знают.
 await page.goto(base+'/?mode=listen');await page.locator('.soft-support .support-strip').waitFor();
 assert.equal(await page.locator('.soft-support .support-strip').getAttribute('href'),'https://boosty.to/truethrills','русский интерфейс — Boosty');
 {const italian=await browser.newContext({locale:'it-IT',viewport:{width:390,height:844}});
  const eq=cookie.indexOf('=');await italian.addCookies([{name:cookie.slice(0,eq),value:cookie.slice(eq+1),url:base}]);
  const page2=await italian.newPage();await page2.goto(base+'/?mode=listen');await page2.locator('.soft-support .support-strip').waitFor();
  assert.equal(await page2.locator('.soft-support .support-strip').getAttribute('href'),'https://paypal.me/truethrills','итальянский интерфейс — PayPal');
  await italian.close();}
 await page.goto(base+'/?mode=listen');await page.locator('.support-strip').first().waitFor();
 // Вход в студию — только на широком экране. Владелец: «если я открываю сайт
 // на телефоне и захожу в настройки, там всё ещё есть возможность войти в
 // студию, убери это, вход в студию должен быть только в программе на ПК».
 // Эта проверка требовала вход и в браузере телефона и после той правки
 // упала — её не прогнали вместе с правкой. Теперь: телефон в браузере — входа
 // нет, широкий экран — есть, приложение на Android — нет. Проверяем то, что
 // видно на экране: мост TrueThrillsNative подставляем до загрузки страницы,
 // как это делает само приложение.
 await page.goto(base+'/?mode=listen&view=settings');await page.locator('.settings-panel').first().waitFor();
 assert.equal(await page.locator('.settings-panel a[href="/login"]').count(),0,'в браузере телефона входа в студию быть не должно — владелец просил его только на ПК');
 // 13 октября владелец убрал вход и из браузера на ПК: «если у меня есть
 // приложение студия на ПК, убери». Вход остаётся только в программе для ПК
 // (WebView2: window.chrome.webview подставляем до загрузки, как она сама).
 {const wide=await browser.newPage({viewport:{width:1280,height:900}});
  await wide.goto(base+'/?mode=listen&view=settings');await wide.locator('.settings-panel').first().waitFor();
  assert.equal(await wide.locator('.settings-panel a[href="/login"]').count(),0,'в браузере на ПК входа для автора быть не должно — владелец оставил его только в программе для ПК');
  await wide.close();}
 {const exe=await browser.newContext({viewport:{width:1280,height:900}});
  await exe.addInitScript(()=>{window.chrome=window.chrome||{};window.chrome.webview={postMessage(){},addEventListener(){},removeEventListener(){}};});
  const p=await exe.newPage();await p.goto(base+'/?mode=listen&view=settings');await p.locator('.settings-panel').first().waitFor();
  assert.equal(await p.locator('.settings-panel a[href="/login"]').count(),1,'в программе для ПК вход для автора должен быть');
  await exe.close();}
 {const phone=await browser.newContext({viewport:{width:390,height:844}});
  await phone.addInitScript(()=>{window.TrueThrillsNative={postMessage(){}};});
  const app=await phone.newPage();await app.goto(base+'/?mode=listen&view=settings');await app.locator('.settings-panel').first().waitFor();
  assert.equal(await app.locator('.settings-panel a[href="/login"]').count(),0,'в приложении на Android входа в студию быть не должно');
  await phone.close();}
 await page.screenshot({path:'outputs/ui/donation-home.png',fullPage:true});
 // Real browser MediaRecorder -> HTTP upload -> FFmpeg HLS -> browser playback.
 const ownerContext=await browser.newContext({permissions:['microphone'],viewport:{width:1280,height:900}});
 const eq=cookie.indexOf('=');await ownerContext.addCookies([{name:cookie.slice(0,eq),value:cookie.slice(eq+1),url:base}]);
 const studio=await ownerContext.newPage();await studio.goto(base+'/?view=live');await studio.getByLabel('Название эфира').fill('Browser live archive');await studio.getByRole('button',{name:'Начать эфир',exact:true}).click();
 await studio.locator('.stop-live-button').waitFor();
 await page.goto(base+'/?mode=listen&view=live');await page.locator('.live-cta').click();
 // Кольца пульсируют только при настоящем воспроизведении — по ним и видно,
 // что звук пошёл, а не что экран нарисовал «Мы в эфире».
 try{await page.waitForFunction(()=>document.querySelector('.live-rings.is-pulsing')!==null,{},{timeout:45000});}catch(e){await page.screenshot({path:'outputs/ui/live-failure.png',fullPage:true});console.log('Live UI:',await page.locator('.live-stage').innerText());
 throw e;}
 // Донат виден во время эфира — это правило проекта, а не украшение.
 assert.equal(await page.locator('.live-stage .support-strip').getAttribute('href'),'https://boosty.to/truethrills','во время эфира поддержка ведёт на настоящую площадку');
 await page.screenshot({path:'outputs/ui/donation-live.png',fullPage:true});
 await studio.locator('.stop-live-button').click();await studio.waitForFunction(()=>!document.querySelector('.stop-live-button'),{},{timeout:30000});
 await page.waitForFunction(async()=>{const r=await fetch('/api/library');return (await r.json()).items.some(p=>p.title==='Browser live archive'&&p.duration>0);},{},{timeout:30000});
 await ownerContext.close();
 // Mock only the transport boundary to check that the new APK uses one native player, not duplicate HTML audio.
 await page.addInitScript(()=>{const bridge={onmessage:null,postMessage(text){const r=JSON.parse(text);window.__commands=(window.__commands||[]).concat(r.method);setTimeout(()=>bridge.onmessage?.({data:JSON.stringify({id:r.id,data:{id:r.args.id||window.__id,active:true,playing:true,loading:false,position:2000,duration:8000,rate:1,sleepUntil:0}})}),0);if(r.args.id)window.__id=r.args.id;}};window.TrueThrillsNative=bridge;});
 await page.goto(base+'/?mode=listen&view=podcasts&post='+podcast.id);await page.locator('.podcast-player').waitFor();await page.waitForFunction(()=>window.__commands?.includes('player.load'));assert.equal(await page.locator('.podcast-player audio').count(),0);
 await page.locator('.podcast-toggle').click();await page.waitForFunction(()=>window.__commands?.includes('player.pause'));
 // Политика содержимого (аудит 13 декабря) не должна ничего блокировать в
 // самом приложении: плеер, читалка, эфир и запись работают с ней так же.
 assert.deepEqual(blocked,[],'политика содержимого заблокировала часть приложения: '+blocked.join(' | '));
 const csp=(await page.request.get(base+'/')).headers()['content-security-policy']??'';
 assert.match(csp,/script-src 'self' 'unsafe-inline'(;|$)/,'на сайте должна стоять политика скриптов без eval: '+csp);
 assert.match(csp,/worker-src 'self' blob:/,'фоновые обработчики разрешены только с сайта и из blob: '+csp);
 assert.deepEqual(errors,[]);console.log('PASS: 390px layout, audio duration/progress/rate, reading restore, donation visibility/home/live, real MediaRecorder to FFmpeg HLS browser playback and published archive, native transport without duplicate audio');
}finally{await browser.close();}
}finally{if(worker){worker.kill('SIGTERM');await new Promise(resolve=>{if(worker.exitCode!==null)resolve();else worker.once('exit',resolve);});}server.kill('SIGTERM');await new Promise(resolve=>{if(server.exitCode!==null)resolve();else server.once('exit',resolve);});await rm(dir,{recursive:true,force:true});}
