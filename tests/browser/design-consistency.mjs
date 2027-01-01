#!/usr/bin/env node
/**
 * Второстепенные места в общем стиле: ошибки, пустые состояния, окна,
 * уведомления. Основные экраны проверяют свои файлы; здесь — то, что обычно
 * забывают и что 29 декабря выбивалось: белая английская «404», треугольник
 * на кнопке «Читать», неправда под пустым поиском, крестик 16 точек, серо-
 * коричневые окна, синее уведомление, видео без номера, «АУДИО» в плеере у
 * трека с типом «МУЗЫКА», плитки ПК разной высоты.
 *
 * Временная база; рабочие данные не трогаются.
 */
import {chromium} from 'playwright';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtemp,rm,readFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const root=process.cwd(),dir=await mkdtemp(path.join(root,'.test-tmp-look-'));
const env={...process.env,DATABASE_PATH:path.join(dir,'db.sqlite'),STORAGE_DIR:path.join(dir,'storage'),THUMB_DIR:path.join(dir,'thumbs'),LIVE_DIR:path.join(dir,'live'),SESSION_SECRET:'chk-secret-not-production',ADMIN_PASSWORD:'chk-password',FIREBASE_SERVICE_ACCOUNT_FILE:'',NODE_ENV:'production'};
execFileSync(process.execPath,['node_modules/drizzle-kit/bin.cjs','migrate'],{env,stdio:'ignore'});
const port=3273,base='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{env,stdio:['ignore','ignore','inherit']});
const problems=[],check=(ok,text)=>{if(!ok)problems.push(text);};
let browser;
try{
 for(let i=0;i<80;i++){try{await fetch(base+'/api/health');break;}catch{await new Promise(r=>setTimeout(r,250));}}
 const login=await fetch(base+'/api/auth',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'chk-password'})});
 const cookie=login.headers.get('set-cookie').split(';')[0];
 const post=async d=>{const r=await fetch(base+'/api/library',{method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify(d)});assert.equal(r.status,200,await r.text());};
 const cover=async f=>{const b=await readFile(path.join(root,'tests/fixtures/demo-covers',f));return (await (await fetch(base+'/api/cover',{method:'POST',headers:{cookie,'content-type':'image/jpeg','x-upload-size':String(b.length)},body:b})).json()).key;};
 await post({action:'setup'});
 const seconds=4,rate=8000,wav=Buffer.alloc(44+rate*2*seconds);
 wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(rate*2*seconds,40);
 const audioKey=(await (await fetch(base+'/api/audio',{method:'POST',headers:{cookie,'content-type':'audio/wav','x-upload-size':String(wav.length)},body:wav})).json()).key;
 await post({kind:'video',title:'Выжить любой ценой',description:'Видео.',videoUrl:'https://www.youtube.com/watch?v=dQw4w9WgXcQ',published:true,coverKey:await cover('tile-waterfall.jpg')});
 await post({kind:'podcast',audioCategory:'music',title:'Не конец',description:'Песня.',audioKey,duration:seconds,published:true,coverKey:await cover('tile-forest.jpg')});
 // История — последняя: она и стоит на обложке главной.
 await post({kind:'story',title:'Пока я ещё человек',description:'Рассказ.',body:'Текст истории.',published:true,coverKey:await cover('hero-lake.jpg')});

 browser=await chromium.launch({executablePath:process.env.TT_BROWSER_EXECUTABLE||undefined});
 const errors=[];
 const open=async options=>{const c=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'ru-RU',...options});
  await c.addInitScript(()=>Object.defineProperty(CanvasRenderingContext2D.prototype,'filter',{set(){},get:()=>'none'}));
  const page=await c.newPage();page.on('pageerror',e=>errors.push(e.message));return page;};
 const go=async(page,url)=>{await page.goto(base+url);await page.waitForFunction(()=>!!document.querySelector('.main-content')&&!document.querySelector('.splash'),null,{timeout:15000});await page.waitForTimeout(300);};
 /** Тёплая ли заливка: у приложения синего и зелёного не меньше, чем красного. */
 const colours=(page,selector)=>page.locator(selector).first().evaluate(e=>{const s=getComputedStyle(e),rgb=(s.backgroundImage+' '+s.backgroundColor).match(/rgba?\([^)]+\)/g)??[];
  return rgb.map(c=>c.match(/[\d.]+/g).map(Number)).filter(c=>c.length<4||c[3]>=.5);});
 const teal=list=>list.length>0&&list.every(([r,g,b])=>g>=r&&b>=r&&b-g<=14);

 const page=await open();
 // Страница, которой нет: своя, на языке телефона, тёмная даже при светлой теме телефона, с выходом.
 for(const [locale,title] of [['ru-RU','Такой страницы нет'],['uk-UA','Такої сторінки немає'],['ro-MD','Pagina nu există'],['it-IT','Questa pagina non esiste']]){
  const p=await open({locale,colorScheme:'light'});const answer=await p.goto(base+'/net-takoy');
  assert.equal(answer.status(),404,'несуществующий адрес отвечает не 404');
  check(await p.locator('.not-found h1').innerText().catch(()=>'')===title,locale+': на «404» нет заголовка «'+title+'»');
  const [r,g,b]=(await p.evaluate(()=>getComputedStyle(document.body).backgroundColor)).match(/\d+/g).map(Number);
  check(r+g+b<120,locale+': страница «404» светлая');
  const exit=p.locator('.not-found a');
  if(await exit.count()){check((await exit.boundingBox()).height>=48,locale+': кнопка выхода с «404» мельче 48');await exit.tap();await p.waitForFunction(()=>!!document.querySelector('.main-content'));}
  else check(false,locale+': с «404» нет выхода');
  await p.context().close();
 }
 // Публикацию удалили, а ссылка на неё осталась: уведомление в цветах приложения.
 await go(page,'/?post=net-takoy');await page.locator('[data-sonner-toast]').first().waitFor();await page.waitForTimeout(500);
 check(teal(await colours(page,'[data-sonner-toast]')),'уведомление не в цветах приложения: '+JSON.stringify(await colours(page,'[data-sonner-toast]')));

 // Главная: на кнопке истории книга, а не «воспроизвести».
 await go(page,'/?mode=listen&view=home');
 const action=page.locator('.scene-action');
 check((await action.innerText()).trim()==='Читать'&&await action.locator('.lucide-book-open').count()===1&&await action.locator('.lucide-play').count()===0,'на кнопке «Читать» не книга');
 // Окна: общий цвет, крестик под палец и с русским именем.
 const dialog=async(name)=>{await page.locator('[role=dialog]').waitFor();await page.waitForTimeout(400);
  const c=await colours(page,'[role=dialog]');check(teal(c),name+': окно не в цветах приложения: '+JSON.stringify(c));
  const close=page.getByRole('dialog').getByRole('button',{name:'Закрыть',exact:true});
  check(await close.count()===1,name+': у крестика нет имени «Закрыть»');
  const box=await page.locator('[role=dialog] [data-slot=dialog-close]').first().boundingBox();check(box&&box.width>=44&&box.height>=44,name+': крестик мельче 44: '+JSON.stringify(box));
  const over=await page.evaluate(()=>{const d=document.querySelector('[role=dialog]'),x=d.querySelector('[data-slot=dialog-close]').getBoundingClientRect(),r=document.createRange();r.selectNodeContents(d.querySelector('[data-slot=dialog-title]'));return [...r.getClientRects()].some(t=>t.right>x.left&&t.bottom>x.top&&t.top<x.bottom);});
  check(!over,name+': название заходит под крестик');
  await page.touchscreen.tap(box.x+4,box.y+box.height/2);await page.locator('[role=dialog]').waitFor({state:'detached',timeout:5000}).catch(()=>check(false,name+': нажатие в край крестика не закрыло окно'));};
 // Слушатель ничего не может убрать с главной: долгое нажатие на постер и на
 // кнопку под ним меню не открывает, а старая пометка «убрано» не действует.
 check(await page.locator('.scene-menu').count()===0,'кнопка меню на постере вернулась');
 const poster=await page.locator('.scene-title').textContent();
 for(const target of ['.scene','.soft-hero-foot .scene-action']){
  await page.locator(target).dispatchEvent('pointerdown',{button:0,pointerType:'touch',isPrimary:true});await page.waitForTimeout(800);
  check(await page.getByRole('dialog').count()===0,'долгое нажатие ('+target+') открыло меню');
  await page.locator(target).dispatchEvent('pointercancel',{pointerType:'touch'});}
 await page.evaluate(async()=>{const d=await (await fetch('/api/library')).json(),shown=document.querySelector('.scene-title').textContent;localStorage.setItem('tt-hidden-v1',JSON.stringify(d.items.filter(p=>p.title===shown).map(p=>({id:p.id,at:0}))));});
 await go(page,'/?mode=listen');
 check(await page.locator('.scene-title').textContent()===poster,'старая пометка «убрано» сменила постер');
 await go(page,'/?mode=listen&view=videos');
 check(await page.locator('.post-card .post-cover > span').innerText().catch(()=>'')==='01','у видео в карточке нет номера, как у аудио и историй');
 await page.locator('.post-card .post-title').tap();await dialog('окно видео');

 // Пустой поиск не врёт, что в разделе ничего нет.
 await go(page,'/?mode=listen&view=podcasts');await page.locator('.catalog-search input').fill('ььь');
 const empty=await page.locator('.empty-state').innerText();
 check(empty.includes('Ничего не найдено')&&empty.includes('другое слово')&&!empty.includes('ещё не добавил'),'пустой поиск: «'+empty.replace(/\s+/g,' ')+'»');
 // Плеер называет тип так же, как карточка.
 await page.locator('.catalog-search input').fill('');await page.locator('.post-card .post-title').tap();await page.locator('.podcast-player.is-open').waitFor();
 const tagline=await page.locator('.podcast-player .player-tagline').allInnerTexts();
 check(tagline.some(x=>x.includes('МУЗЫКА'))&&!tagline.some(x=>x.includes('АУДИО')),'карточка пишет «МУЗЫКА», а плеер: '+JSON.stringify(tagline));

 // ПК: плитки одного ряда одной высоты, есть у них длительность или нет.
 const pc=await open({viewport:{width:1440,height:900},isMobile:false,hasTouch:false});await go(pc,'/?mode=listen&view=home');
 const heights=await pc.locator('.desk-fresh .desk-tile').evaluateAll(all=>all.map(t=>Math.round(t.getBoundingClientRect().height)));
 check(heights.length===2&&new Set(heights).size===1,'плитки главной на ПК разной высоты: '+JSON.stringify(heights));
 check(await pc.locator('.desk-cta .lucide-book-open').count()===1,'на ПК на кнопке «Читать» не книга');

 assert.deepEqual(errors,[],'ошибки страницы');
 assert.deepEqual(problems,[],'\n'+problems.join('\n'));
 console.log('PASS: «404», уведомления, окна, пустой поиск, номера карточек, тип в плеере и плитки ПК — в общем стиле');
}finally{await browser?.close();server.kill();await rm(dir,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
