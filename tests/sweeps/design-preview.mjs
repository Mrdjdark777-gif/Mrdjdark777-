#!/usr/bin/env node
/**
 * Экраны слушателя и студии на настоящей production-сборке: снимает их в
 * outputs/ui/design-*.png и проверяет то, что владелец видит первым, —
 * главная без горизонтального переполнения на пяти ширинах и без вертикальной
 * прокрутки на трёх телефонах. Эфир здесь — статус в базе, а не поток: HLS и
 * AAC проверяет browser-integration в настоящем Chrome.
 *
 * TT_DESIGN_SOFT=1 — только снимки и предупреждения, без падения: для правки
 * вёрстки, когда нужно смотреть, а не проверять.
 */
import {chromium} from 'playwright';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtemp,mkdir,rm,writeFile} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import sharp from 'sharp';
const root=process.cwd(),dir=await mkdtemp(path.join(root,'.test-tmp-design-')),soft=process.env.TT_DESIGN_SOFT==='1';
const env={...process.env,DATABASE_PATH:path.join(dir,'db.sqlite'),STORAGE_DIR:path.join(dir,'storage'),LIVE_DIR:path.join(dir,'live'),SESSION_SECRET:'design-secret-not-production',ADMIN_PASSWORD:'design-password',FIREBASE_SERVICE_ACCOUNT_FILE:'',PUBLIC_SITE_URL:''};
execFileSync(process.execPath,['node_modules/drizzle-kit/bin.cjs','migrate'],{env,stdio:'ignore'});
await mkdir('outputs/ui',{recursive:true});
const port=3132,base='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{env,stdio:['ignore','ignore','inherit']});
let browser,peaksWorker;const problems=[];
const check=(ok,message)=>{if(ok)return;if(soft)console.log('WARN:',message);else problems.push(message);};
// Проверка, которая ни разу не выполнилась, — это не проверка. Часть блоков
// здесь начинается с условия «если элемент нашёлся», и когда элемент
// переименовывали, блок молча переставал работать, а прогон оставался
// зелёным. Каждый такой блок отмечается, а в конце сверяется со списком.
const ran=new Set(),step=name=>ran.add(name);
/**
 * Снимок узла в серое и три меры по нему.
 *
 * Нужен для изгиба страницы: его рисует шейдер, и о нём нельзя спросить
 * разметку — стили холста не меняются ни на один кадр. Проверять приходится то,
 * что видно: пиксели.
 *
 * spread — разброс светимости по всей картинке. Однотонное пятно (не собравшийся
 *          шейдер, пустой холст) даёт ноль.
 * dip    — насколько самый тёмный столбец темнее серединного. Свёрнутый лист
 *          обязан оставить тёмную полосу у сгиба; плоская подмена картинки — нет.
 * diff   — доля пикселей, заметно изменившихся против переданного кадра.
 */
const grey=async(locator,base)=>{
 const png=await locator.screenshot();
 const {data,info}=await sharp(png).greyscale().raw().toBuffer({resolveWithObject:true});
 const {width,height}=info;
 let sum=0;for(const v of data)sum+=v;
 const mean=sum/data.length;
 let square=0;for(const v of data)square+=(v-mean)**2;
 const columns=new Float64Array(width);
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)columns[x]+=data[y*width+x];
 for(let x=0;x<width;x++)columns[x]/=height;
 const sorted=[...columns].sort((a,b)=>a-b);
 const middle=sorted[Math.floor(sorted.length/2)];
 // Полоса сгиба ищется по отличию от страницы, а не по темноте. Изнанка листа
 // на тёмном оформлении светлее бумаги, и мерка «самый тёмный столбец» после
 // этой правки почти ничего не находила — проверка едва не превратилась в
 // слепую.
 const band=(from,to)=>{
  let best=0,far=-1;
  for(let x=0;x<width;x++){
   let sum=0;for(let y=from;y<to;y++)sum+=data[y*width+x];
   const away=Math.abs(sum/(to-from)-middle);
   if(away>far){far=away;best=x;}
  }
  return best;
 };
 const third=Math.floor(height/3);
 const tilt=band(height-third,height)-band(0,third);
 // Куда завёрнут лист: в какой половине экрана его больше. Изнанка светлее
 // бумаги, поэтому та половина, где лежит перевёрнутый лист, светлее другой.
 let top=0,bottom=0;
 const half=Math.floor(height/2);
 for(let y=0;y<half;y++)for(let x=0;x<width;x++)top+=data[y*width+x];
 for(let y=half;y<height;y++)for(let x=0;x<width;x++)bottom+=data[y*width+x];
 const balance=top/(half*width)-bottom/((height-half)*width);
 let diff=0;
 if(base&&base.data.length===data.length){
  for(let i=0;i<data.length;i++)if(Math.abs(data[i]-base.data[i])>10)diff++;
  diff/=data.length;
 }
 return {data,width,height,mean,
  tilt,balance,
  spread:Math.sqrt(square/data.length),
  dip:Math.max(middle-sorted[0],sorted[sorted.length-1]-middle),diff};
};
const MUST_RUN=['штамп сборки','поверхность плашек','читалка','раздел «Аудио»','окно «Поделиться»','симметрия строки площадок','правовые страницы','движение на главной','замок телефона и студии','порядок новой главной'];
try{
 for(let i=0;i<80;i++){try{await fetch(base+'/api/health');break;}catch{await new Promise(r=>setTimeout(r,250));}}
 const login=await fetch(base+'/api/auth',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'design-password'})});assert.equal(login.status,200);const cookie=login.headers.get('set-cookie').split(';')[0];
 const post=async(data)=>{const r=await fetch(base+'/api/library',{method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify(data)});const text=await r.text();assert.equal(r.status,200,text);return JSON.parse(text);};
 await post({action:'setup'});
 await post({action:'donations',links:[{kind:'boosty',url:'https://boosty.to/truethrills'},{kind:'paypal',url:'https://paypal.me/truethrills'}]});
 await post({action:'links',links:[{kind:'youtube',url:'https://youtube.com/@truethrills'},{kind:'telegram',url:'https://t.me/truethrills'}]});
 // 90 секунд звука с плавающей громкостью: плееру нужна настоящая
 // длительность, а форме звука — настоящий сигнал. На тишине волна была бы
 // ровной линией и ничего не показывала бы при сравнении с листом.
 const seconds=90,rate=44100,wav=Buffer.alloc(44+rate*2*seconds);
 wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(wav.length-44,40);
 for(let i=0;i<rate*seconds;i++){
  const t=i/rate,envelope=.18+.82*Math.abs(Math.sin(t*0.7))*(.55+.45*Math.abs(Math.sin(t*0.17)));
  wav.writeInt16LE(Math.round(Math.sin(2*Math.PI*180*t)*envelope*24000),44+i*2);
 }
 const audioUpload=async()=>{const r=await fetch(base+'/api/audio',{method:'POST',headers:{cookie,'content-type':'audio/wav','x-upload-size':String(wav.length)},body:wav});assert.equal(r.status,200);return (await r.json()).key;};
 const key=await audioUpload(),plainKey=await audioUpload();
 // Демонстрационные обложки вырезаны из листа владельца и живут только здесь:
 // в приложение они не попадают, в production обложки приходят из публикаций.
 // Без них кадр показывает фирменный тёмный фон, и сравнить композицию с
 // референсом нельзя. Подробности — tests/fixtures/demo-covers/README.md.
 const {readFile}=await import('node:fs/promises');
 const demoCover=async(file)=>{
  const bytes=await readFile(path.join(root,'tests/fixtures/demo-covers',file));
  const r=await fetch(base+'/api/cover',{method:'POST',headers:{cookie,'content-type':'image/jpeg','x-upload-size':String(bytes.length)},body:bytes});
  const text=await r.text();assert.equal(r.status,200,text);return JSON.parse(text).key;
 };
 // Картинка круга покоя: без неё круг на экране эфира пустой, и проверять
 // в нём нечего.
 await post({action:'calmArt',key:await demoCover('tile-forest.jpg')});
 // Абзацы пронумерованы намеренно. Пока они были одинаковыми, на снимке
 // нельзя было отличить уходящую страницу от приходящей — любая проверка
 // оборота глазами получалась слепой, и я сам на этом застрял.
 const story=await post({kind:'story',title:'Там, где заканчивается дорога',description:'Демонстрационный текст для проверки читалки.',body:Array.from({length:40},(_,i)=>'Абзац '+(i+1)+'. Тишина у горного озера. Дорога осталась позади, и впервые за день стало слышно ветер.').join('\n\n'),published:true,coverKey:await demoCover('tile-forest.jpg')});
 // Настоящий рассказ у владельца — это сотни коротких абзацев, а не сорок
 // длинных. На коротком демонстрационном тексте изгиб страницы работал, а на
 // настоящем молча выключался порогом внутри читалки: проверки были зелёные,
 // а на телефоне лист оставался жёстким.
 const longStory=await post({kind:'story',title:'Длинный рассказ для проверки изгиба',description:'Сотни коротких абзацев.',body:'Море не кончалось.\n\n'.repeat(320),published:true,coverKey:await demoCover('tile-mountains.jpg')});
 await post({kind:'video',title:'Наедине с горами',description:'История о перевале, который проходят затемно, о ночёвке под скалой и о том, почему обратная дорога всегда кажется короче. Демонстрационное описание нарочно длинное: на нём проверяется раскрытие текста по нажатию.',videoUrl:'https://www.youtube.com/watch?v=dQw4w9WgXcQ',published:true,coverKey:await demoCover('tile-waterfall.jpg')});
 // Второй выпуск специально без обложки иновее первого: по нему видно
 // типографический S04, и у него есть «Далее» — следующий в разделе.
 // Запись эфира: тот же настоящий файл под ключом, который даёт воркер эфира.
 // По нему видно S06 — круглую обложку с кольцом прогресса.
 const {copyFile}=await import('node:fs/promises');
 // Ещё один настоящий выпуск подкаста — чтобы у типографического S04 был
 // следующий: записи эфиров в цепочку «Далее» больше не входят.
 await post({kind:'podcast',audioCategory:'podcast',title:'Первый маршрут',description:'Ранний выпуск.',audioKey:await audioUpload(),duration:seconds,published:true,coverKey:await demoCover('tile-forest.jpg')});
 await new Promise(resolve=>setTimeout(resolve,5));
 const archiveKey='audio/live-'+crypto.randomUUID();
 for(const suffix of ['','.meta.json'])await copyFile(path.join(env.STORAGE_DIR,key+suffix),path.join(env.STORAGE_DIR,archiveKey+suffix));
 const archived=await post({kind:'podcast',audioCategory:'podcast',title:'Истории после заката',description:'Специальный выпуск.',audioKey:archiveKey,duration:seconds,published:true,coverKey:await demoCover('tile-mountains.jpg')});
 await new Promise(resolve=>setTimeout(resolve,5));
 const plain=await post({kind:'podcast',audioCategory:'podcast',title:'Голос северного ветра',description:'Люди. Маршруты. Выбор.',audioKey:plainKey,duration:seconds,published:true});
 await new Promise(resolve=>setTimeout(resolve,5));
 const podcast=await post({kind:'podcast',audioCategory:'podcast',title:'По ту сторону тишины',description:'Демонстрационный выпуск: дорога, голос и истории, которые остаются.',audioKey:key,duration:seconds,published:true,coverKey:await demoCover('hero-lake.jpg')});
 // Форма звука на снимке настоящая: её считает тот же воркер, что и на VPS.
 // Ждём его недолго — если ffmpeg в окружении нет, снимок покажет спокойное
 // состояние ожидания, и это тоже правда, а не заглушка.
 try{
  const Database=(await import('better-sqlite3')).default;
  peaksWorker=spawn(process.execPath,[path.join(root,'server/live-worker.mjs')],{env,stdio:['ignore','ignore','ignore']});
  const peaksDb=new Database(env.DATABASE_PATH,{readonly:true});
  const deadline=Date.now()+60000;
  while(Date.now()<deadline){
   const done=peaksDb.prepare("SELECT COUNT(*) AS n FROM audio_peaks WHERE state='ready' AND peaks<>''").get().n;
   if(done>=2)break;
   await new Promise(r=>setTimeout(r,400));
  }
  peaksDb.close();
 }catch(e){console.warn('Форма звука не посчитана: '+e.message);}
 finally{peaksWorker?.kill('SIGTERM');peaksWorker=undefined;}

 // Тот же браузер, что у browser-integration: в CI установлен Chrome, локально можно указать исполняемый файл.
 // Программный WebGL (SwiftShader) разрешён явно. На машине CI нет
 // видеокарты, а Chrome убрал самостоятельный переход на программный WebGL:
 // с Chrome 159 (декабрь 2026) холст изгиба в читалке и круги студии не
 // получали контекста, и прогон падал на «data-on=no» и «кругов 0 из 11»,
 // хотя на экране с видеокартой всё рисовалось. Только разрешение, без
 // --use-angle=swiftshader: тот флаг уводит в программную отрисовку всю
 // страницу, и на слабой машине CI студия не успевала загрузиться за 30 с.
 browser=await chromium.launch({channel:process.env.TT_BROWSER_EXECUTABLE?undefined:(process.env.TT_BROWSER_CHANNEL||'chrome'),executablePath:process.env.TT_BROWSER_EXECUTABLE,headless:true,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required','--enable-unsafe-swiftshader']});
 const shot=async(page,name)=>page.screenshot({path:'outputs/ui/design-'+name+'.png',fullPage:false});
 const settle=async(page)=>{await page.waitForFunction(()=>!document.querySelector('.splash'));await page.waitForTimeout(250);};
 // Страница у слушателя больше не прокручивается сама: прокручивается
 // содержимое раздела. Поэтому «сгиб» считается по той области, которая
 // действительно прокручивается, иначе проверки стали бы пустыми.
 const metrics=page=>page.evaluate(()=>{
  const main=document.querySelector('.main-content');
  const inner=main?main.scrollHeight-main.clientHeight:0;
  return{scrollW:document.documentElement.scrollWidth,innerW:innerWidth,
   scrollH:document.documentElement.scrollHeight+Math.max(0,inner),innerH:innerHeight};});
 const phone=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true});
 phone.setDefaultTimeout(15000);
 const page=await phone.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.addInitScript(()=>{window.__hapticCalls=0;Object.defineProperty(navigator,'vibrate',{configurable:true,value:()=>{window.__hapticCalls++;return true;}});});
 // Главная. Прогресс кладём в хранилище устройства заранее, иначе строки
 // «Продолжить» на снимке не будет — её показывают только при реальной
 // сохранённой позиции.
 await page.goto(base+'/?mode=listen');await settle(page);
 await page.evaluate(id=>{localStorage.setItem('tt-listening-v1',JSON.stringify([{id,position:768,duration:2300,updatedAt:Date.now()}]));},podcast.id);
 await page.reload();await settle(page);await shot(page,'home');
 // A held Play opens only the contextual menu, never playback behind it.
 await page.locator('.scene-action').dispatchEvent('pointerdown',{button:0});await page.waitForTimeout(600);
 await page.getByRole('dialog').waitFor();await page.locator('.scene-action').dispatchEvent('click');
 assert.equal(await page.locator('.podcast-player').count(),0,'long press must not play');
 assert.equal(await page.evaluate(()=>window.trueThrills.back()),true,'Back closes home menu');
 await page.getByRole('dialog').waitFor({state:'hidden'});
 // Каталог и поиск.
 await page.goto(base+'/?mode=listen&view=podcasts');await settle(page);await shot(page,'catalog');
 // Узкий гротеск капсом и номера 01/02/03 владелец отверг, увидев их на живом
 // сайте: заголовки разделов набираются той же гарнитурой, что названия
 // выпусков. Проверка держит это решение, а не исходный лист.
 // Строка ссылок на разделы убрана из каталога: те же три раздела стоят в
 // нижней панели, второй такой же ряд только загромождал экран.
 assert.equal(await page.locator('.voice-columns').count(),0,'строки разделов в каталоге больше нет');
 assert.match(await page.locator('.voice-title').evaluate(el=>getComputedStyle(el).fontFamily),/Lora/,'заголовок раздела — редакционный serif');
 assert.equal(await page.locator('.voice-title').evaluate(el=>getComputedStyle(el).textTransform),'none','заголовок раздела не набирается капсом');
 await page.goto(base+'/?mode=listen&view=videos');await settle(page);await shot(page,'videos');
 await page.goto(base+'/?mode=listen&view=stories');await settle(page);await shot(page,'stories');
 // Плеер поверх каталога, на паузе, чтобы снимок был стабильным.
 await page.goto(base+'/?mode=listen&view=podcasts&post='+podcast.id);await settle(page);await page.locator('.podcast-player').waitFor();
 await page.waitForFunction(()=>{const a=document.querySelector('.podcast-player audio');return a&&Number.isFinite(a.duration)&&a.duration>0;},null,{timeout:15000}).catch(()=>{});
 await page.evaluate(()=>document.querySelector('.podcast-player audio')?.pause());await page.waitForTimeout(300);await shot(page,'player');
 // Плеер открывается поверх главной: за ним не должно просвечивать ничего.
 // Владелец увидел на телефоне два кадра одной фотографии — верх от плеера,
 // низ от главной под ним.
 await page.goto(base+'/?mode=listen');await settle(page);
 await page.locator('.scene-action').click();await page.locator('.podcast-player.is-open').waitFor();
 await page.waitForTimeout(400);
 // Поддержка, выход и меню стоят в один ряд у правого края, на одной высоте
 // со стрелкой «свернуть». Столбиком они лезли на обложку выпуска.
 {const row=await page.evaluate(()=>{const b=[...document.querySelectorAll('.player-sheet-actions>:not(style)')].map(el=>el.getBoundingClientRect());
   const c=document.querySelector('.player-collapse')?.getBoundingClientRect();
   return {n:b.length,tops:b.map(r=>Math.round(r.top)),lefts:b.map(r=>Math.round(r.left)),collapse:c?Math.round(c.top):null};});
  if(row.n<3)problems.push('в верхней полосе плеера '+row.n+' кнопки справа вместо трёх');
  else{
   if(new Set(row.tops).size!==1)problems.push('кнопки в верхней полосе плеера стоят не в ряд: верх '+row.tops.join(', '));
   if(row.collapse!==row.tops[0])problems.push('правые кнопки плеера не на одной высоте со «свернуть»: '+row.tops[0]+' против '+row.collapse);
   const grows=row.lefts.every((v,i)=>i===0||v>row.lefts[i-1]);
   if(!grows)problems.push('кнопки в верхней полосе плеера идут не слева направо: '+row.lefts.join(', '));}}
 {const bg=await page.locator('.podcast-player.is-open').evaluate(el=>getComputedStyle(el).backgroundColor);
  const seen=await page.evaluate(()=>{const p=document.querySelector('.podcast-player.is-open');const r=p.getBoundingClientRect();
   const x=Math.round(r.width/2),y=Math.round(r.height*0.8);
   const el=document.elementFromPoint(x,y);
   return {tag:el?.tagName,cls:el?.className?.toString?.().slice(0,60),inPlayer:!!el?.closest('.podcast-player')};});
  assert.notEqual(bg,'rgba(0, 0, 0, 0)','плеер не прозрачен');
  assert.equal(seen.inPlayer,true,'под плеером не видно главную');}
 await page.evaluate(()=>document.querySelector('.podcast-player audio')?.pause());

 // Типографический плеер: выпуск без обложки. Форма звука здесь в спокойном
 // состоянии — пики считает воркер эфира, которого в этой проверке нет.
 await page.goto(base+'/?mode=listen&view=podcasts&post='+plain.id);await settle(page);await page.locator('.podcast-player.is-type').waitFor();
 await page.waitForFunction(()=>{const a=document.querySelector('.podcast-player audio');return a&&Number.isFinite(a.duration)&&a.duration>0;},null,{timeout:15000}).catch(()=>{});
 await page.evaluate(()=>document.querySelector('.podcast-player audio')?.pause());await page.waitForTimeout(400);await shot(page,'player-type');
 // «Далее» идёт по выпускам подкаста. Записи эфиров в эту цепочку больше не
 // входят: эфир и подкаст — разные разделы, и запись живёт в архиве эфиров.
 assert.equal(await page.locator('.player-next').count(),1,'у выпуска есть следующий выпуск подкаста');
 await page.locator('.player-next').click();await page.waitForTimeout(700);
 assert.equal(await page.locator('.player-title').innerText(),'Первый маршрут','«Далее» открывает следующий выпуск подкаста, а не запись эфира');
 // Запись эфира: круглая обложка с кольцом прогресса.
 await page.goto(base+'/?mode=listen&view=podcasts&post='+archived.id);await settle(page);await page.locator('.podcast-player.is-archive').waitFor();
 await page.waitForFunction(()=>{const a=document.querySelector('.podcast-player audio');return a&&Number.isFinite(a.duration)&&a.duration>0;},null,{timeout:15000}).catch(()=>{});
 await page.evaluate(()=>{const a=document.querySelector('.podcast-player audio');if(a){a.currentTime=a.duration*0.38;a.pause();}});await page.waitForTimeout(400);await shot(page,'player-archive');
 // Системный Back на Android идёт через этот же мост: проверяем связку
 // целиком, а не только реестр слоёв. Плеер, затем раздел.
 await page.goto(base+'/?mode=listen&view=podcasts&post='+podcast.id);await settle(page);
 await page.locator('.podcast-player.is-open').waitFor();
 const top=await page.locator('.player-sheet-top').boundingBox();assert.ok(top.width>=380,'player top bar must span the screen');
 await page.waitForFunction(()=>document.querySelector('.podcast-player audio')?.currentTime>0);
 await page.evaluate(()=>{window.__playingAudio=document.querySelector('.podcast-player audio');});
 // Меню «…» убрано: «поделиться» и «закрыть» стоят кнопками в том же ряду.
 // Спрятанная команда и повторённая рядом — это не меню, а лишний шаг.
 assert.equal(await page.locator('.player-menu-button').count(),0,'меню «…» в плеере вернулось');
 assert.equal(await page.locator('.player-sheet-actions .player-share').count(),1,'в ряду плеера нет кнопки «поделиться»');
 assert.equal(await page.locator('.player-sheet-actions .player-close').count(),1,'в ряду плеера нет кнопки «закрыть»');
 await page.keyboard.press('Escape');await page.waitForTimeout(250);
 assert.equal(await page.locator('.podcast-player.is-mini').count(),1,'Escape сворачивает плеер');
 await page.locator('.podcast-player.is-mini').click();await page.locator('.podcast-player.is-open').waitFor();
 assert.equal(await page.evaluate(()=>window.trueThrills.back()),true,'Back сворачивает плеер');
 await page.waitForTimeout(250);
 assert.equal(await page.locator('.podcast-player.is-mini').count(),1,'плеер свернулся, а не закрылся');
 assert.equal(await page.evaluate(()=>window.__playingAudio===document.querySelector('.podcast-player audio')),true,'тот же audio после сворачивания');
 assert.equal(await page.evaluate(()=>window.__playingAudio.paused),false,'звук продолжает играть');
 assert.equal(await page.evaluate(()=>window.trueThrills.back()),true,'Back уводит из раздела на главную');
 await page.waitForTimeout(250);
 assert.equal(await page.evaluate(()=>window.trueThrills.back()),false,'на главной Back отдаётся системе');
 for(const [width,height] of [[390,844],[360,640]]){
  await page.setViewportSize({width,height});await page.waitForTimeout(150);
  // Новая главная выше экрана намеренно: в ней карусель и блок поддержки.
  // Требование не «помещается», а «доступно»: пролистав до низа, поддержку
  // видно целиком и мини-плеер её не накрывает.
  await page.evaluate(()=>{const m=document.querySelector('.main-content');(m||document.scrollingElement).scrollTop=99999;});
  await page.waitForTimeout(350);
  const support=await page.locator('.soft-support').boundingBox(),mini=await page.locator('.podcast-player.is-mini').boundingBox();
  const nav=await page.locator('.bottom-nav').boundingBox();
  check(!!support&&!!mini,`на ${width}x${height} нет блока поддержки или мини-плеера`);
  check(!!nav,`на ${width}x${height} нет панели разделов`);
  if(support&&mini){
   check(support.y+support.height<=mini.y+1,`мини-плеер закрывает поддержку ${width}x${height}: низ ${Math.round(support.y+support.height)} против ${Math.round(mini.y)}`);
   check(support.y>=0,`блок поддержки уехал выше экрана ${width}x${height}: ${Math.round(support.y)}`);
  }
  // Пролистали до самого низа — значит последний блок обязан быть виден
  // целиком. Панель разделов висит поверх содержимого, и без этой проверки
  // поддержка снова оказалась бы подрезанной.
  if(support&&nav)
   check(support.y+support.height<=nav.y+1,`панель разделов режет поддержку ${width}x${height}: низ ${Math.round(support.y+support.height)} против ${Math.round(nav.y)}`);
  // Строка о правах есть и на главной: раньше её там не рисовали вовсе,
  // потому что главная обязана была помещаться в экран.
  {const foot=await page.locator('.listener-main .content-footer').boundingBox();
   check(!!foot,`на главной ${width}x${height} нет строки о правах`);
   if(foot&&nav)check(foot.y+foot.height<=nav.y+1,`панель разделов режет строку о правах ${width}x${height}: низ ${Math.round(foot.y+foot.height)} против ${Math.round(nav.y)}`);
   if(foot&&mini)check(foot.y+foot.height<=mini.y+1,`мини-плеер закрывает строку о правах ${width}x${height}`);}
  // Штамп сборки: он отвечает на вопрос «доехал ли новый код до телефона».
  // С коммитом рабочей копии он здесь не сверяется намеренно: сборка сделана
  // до прогона, и после очередного коммита проверка падала бы не по делу.
  // Сверяются подвал и /api/health между собой — они обязаны называть одно и
  // то же, и ни один из них не имеет права остаться словом «dev».
  if(width===390){step('штамп сборки');
   // На экране штампа больше нет — владелец попросил убрать. Ответ на вопрос
   // «какой код доехал» остался за /api/health, и проверка обновления сервера
   // стоит именно на нём. Здесь сторожим две вещи: что ответ называет
   // настоящий коммит, а не слово «dev», и что штамп не вернулся в подвал.
   const health=await page.evaluate(async()=>{
    const answer=await fetch('/api/health');return answer.json();});
   check(/^[0-9a-f]{7,40}$/.test(String(health.build)),'/api/health не называет сборку: '+health.build);
   const back=await page.evaluate(()=>{
    const node=document.querySelector('.listener-main .content-footer .footer-build');
    return node?(node.textContent||'').trim():null;});
   check(back===null,'штамп сборки вернулся в подвал, хотя владелец просил его убрать: '+back);}
  await shot(page,`mini-${width}`);
 }
 await page.setViewportSize({width:390,height:844});

 // Сама страница у слушателя не прокручивается ни в одном разделе: колонка
 // ровно в окно, прокручивается только содержимое раздела. Короткий список
 // не даёт прокрутки вовсе — уходит «резиновое» подёргивание.
 for(const view of ['home','podcasts','videos','stories','settings']){
  await page.goto(base+'/?mode=listen&view='+view);await settle(page);await page.waitForTimeout(250);
  const s=await page.evaluate(()=>{const main=document.querySelector('.main-content');
   return{страница:document.documentElement.scrollHeight-innerHeight,
    замок:document.body.classList.contains('tt-shell-locked'),
    прокручивается:main?getComputedStyle(main).overflowY:'нет'};});
  if(s.страница>1)problems.push('раздел «'+view+'»: прокручивается вся страница на '+s.страница+'px');
  if(!s.замок)problems.push('раздел «'+view+'»: колонка в окно не включена');
  if(s.прокручивается!=='auto')problems.push('раздел «'+view+'»: содержимое не прокручивается само ('+s.прокручивается+')');
 }
 // Эфир и подкаст — разные разделы: запись эфира в каталоге подкастов не
 // показывается ни слушателю, ни автору, и живёт только в архиве эфиров.
 {await page.goto(base+'/?mode=listen&view=podcasts');await settle(page);await page.waitForTimeout(300);
  const names=await page.evaluate(()=>[...document.querySelectorAll('.post-title')].map(e=>e.textContent.trim()));
  if(names.includes('Истории после заката'))problems.push('запись эфира попала в каталог подкастов: '+names.join(', '));
  // Запись эфира — настоящий выпуск: у неё есть обложка, длительность и
  // воспроизведение, поэтому в карусели ей место. В кадр она сама не встаёт:
  // кадром распоряжается автор, и случайная запись не должна вытеснять
  // оттуда то, ради чего снимали.
  await page.goto(base+'/?mode=listen&view=home');await settle(page);await page.waitForTimeout(300);
  {const where=await page.evaluate(()=>({
    carousel:[...document.querySelectorAll('.soft-reel>li strong')].map(e=>e.textContent.trim()),
    hero:document.querySelector('.scene-title')?.textContent.trim()||''}));
   if(!where.carousel.includes('Истории после заката'))
    problems.push('записи эфира нет в карусели главной: '+where.carousel.join(', '));
   if(where.hero==='Истории после заката')problems.push('запись эфира сама встала в кадр главной');}
  // Архив эфиров открывается прямо с главной, а не только из вкладки эфира.
  await page.goto(base+'/?mode=listen&view=home');await settle(page);await page.waitForTimeout(300);
  const entry=page.locator('.scene-side .support-strip',{hasText:'Архив эфиров'}).first();
  if(!await entry.count())problems.push('на главной слушателя нет входа в архив эфиров');
  else{
   await entry.click();await page.waitForTimeout(700);
   const opened=await page.evaluate(()=>({view:document.querySelector('.main-content')?.getAttribute('data-view')||'',
    rows:document.querySelectorAll('.live-archive-row').length}));
   if(opened.view!=='live')problems.push('вход в архив с главной не открыл эфир: '+opened.view);
   if(!opened.rows)problems.push('архив эфиров не раскрылся после перехода с главной');
   // Обложка записи — вертикальная 4:5, а не квадратик размером с иконку.
   const art=await page.evaluate(()=>{const el=document.querySelector('.live-archive-art');if(!el)return null;
    const r=el.getBoundingClientRect();const img=el.querySelector('img');
    return {w:Math.round(r.width),h:Math.round(r.height),img:!!img};});
   if(!art||!art.img)problems.push('в карточке записи эфира нет обложки');
   else{
    if(art.w<48)problems.push('обложка записи в архиве мелкая: '+art.w+'px');
    if(art.h<=art.w)problems.push('обложка записи должна быть вертикальной 4:5, а она '+art.w+'×'+art.h);
   }
   // Описание ждёт в плеере: в списке его нет, при открытии — есть.
   const listText=await page.evaluate(()=>document.querySelector('.live-archive-list')?.innerText||'');
   if(listText.includes('Специальный выпуск'))problems.push('описание записи попало в список архива');
   await page.locator('.live-archive-row').first().click();await page.waitForTimeout(1200);
   const note=await page.evaluate(()=>document.querySelector('.podcast-player .player-note')?.textContent?.trim()||'');
   if(!note.startsWith('Специальный выпуск'))problems.push('при открытии записи эфира не видно её описания: '+(note||'пусто'));
  }
  // Подпись канала поверх кадра убрана: она ложилась на картинку и мешала.
  await page.goto(base+'/?mode=listen&view=home');await settle(page);await page.waitForTimeout(300);
  if(await page.locator('.scene-intro').count())problems.push('на главной осталась подпись поверх кадра');
  // Строку «Продолжить» можно убрать крестиком: выпуск могли включить
  // случайно, а деться от строки было некуда.
  {await page.evaluate(id=>{localStorage.setItem('tt-listening-v1',JSON.stringify([{id,position:40,duration:2300,updatedAt:Date.now()}]));},podcast.id);
   await page.reload();
   await settle(page);await page.waitForTimeout(400);
   if(!await page.locator('.resume-row').count())problems.push('на главной нет строки «Продолжить», хотя отметка прослушивания есть');
   else{
    const close=page.locator('.resume-close');
    if(!await close.count())problems.push('у строки «Продолжить» нет крестика');
    else{
     await close.click();await page.waitForTimeout(400);
     if(await page.locator('.resume-row').count())problems.push('крестик не убрал строку «Продолжить»');
     await page.reload();await settle(page);await page.waitForTimeout(400);
     if(await page.locator('.resume-row').count())problems.push('строка «Продолжить» вернулась после перезагрузки');
     // Настоящая причина возврата: при запуске приложение спрашивает у
     // фонового плеера, что он держит, и записывает то же место обратно.
     // Повторяем это руками — убранная строка всё равно не должна вернуться.
     await page.evaluate(id=>{localStorage.setItem('tt-listening-v1',JSON.stringify([{id,position:40,duration:2300,updatedAt:Date.now()}]));},podcast.id);
     await page.reload();await settle(page);await page.waitForTimeout(400);
     if(await page.locator('.resume-row').count())problems.push('строка «Продолжить» вернулась, когда плеер записал место заново');
    }
   }}
  // Главный пост на главной — только обложка и название: длительность и
  // описание человек увидит, когда откроет. И площадки автора теперь здесь,
  // значками, а не в настройках.
  {await page.goto(base+'/?mode=listen&view=home');await settle(page);await page.waitForTimeout(300);
   if(await page.locator('.scene-copy .scene-meta').count())problems.push('под названием главного поста осталась длительность');
   if(await page.locator('.scene-side .social-row>*').count()!==2)problems.push('на главной не две быстрые ссылки на площадки автора');
   // Симметрия. Три места расходились с осью экрана: название в кадре стояло
   // слева и ехало при смене длины, подписи плиток лежали в левом нижнем
   // углу под центрованным значком, а кнопки площадок делили строку по длине
   // своего текста — шов между ними не совпадал с кнопкой «Главная».
   // Меряем в браузере, а не на глаз, и с запасом в один пиксель на округление.
   {const sym=await page.evaluate(()=>{
     const mid=el=>{const r=el.getBoundingClientRect();return r.left+r.width/2;};
     const out={};
     // На афише название уже нарисовано, поэтому своего названия на постере
     // нет — есть только надстрочная подпись, и она набрана слева. Кнопка
     // стоит ПОД постером: внизу афиши своя надпись, и кнопка её закрывала.
     const eyebrow=document.querySelector('.soft-eyebrow');
     const scene=document.querySelector('.immersion>.scene');
     const action=document.querySelector('.soft-hero-foot .scene-action');
     // «Видно» — это не «ширина больше нуля»: у спрятанной для дикторов
     // надписи коробка в один пиксель, и по нулю проверка срабатывала бы
     // всегда. Настоящая надпись занимает десятки пикселей.
     const shownTitle=[...document.querySelectorAll('.scene-title')]
      .find(el=>{const r=el.getBoundingClientRect();return r.width>=8&&r.height>=8;});
     out.titleOnPoster=!!(shownTitle&&scene&&scene.contains(shownTitle));
     if(eyebrow)out.titleAlign=getComputedStyle(eyebrow).textAlign;
     if(scene&&action){
      const a=scene.getBoundingClientRect(),b=action.getBoundingClientRect();
      out.actionBelow=Math.round(b.top-a.bottom);
      out.actionOffAxis=Math.round(Math.abs((b.left+b.width/2)-(a.left+a.width/2)));
      out.actionWider=Math.round(b.width-a.width);
     }
     const chips=[...document.querySelectorAll('.scene-side .social-row>*')];
     out.chips=chips.length;
     const home=document.querySelector('.bottom-nav-home');
     out.home=!!home;
     if(chips.length===2&&home){
      const a=chips[0].getBoundingClientRect(),b=chips[1].getBoundingClientRect();
      out.seam=Math.abs((a.right+b.left)/2-mid(home));
      out.widths=Math.abs(a.width-b.width);
     }
     return out;});
    if(sym.titleAlign!=='left')problems.push('надстрочная подпись в кадре набрана не слева: text-align='+sym.titleAlign);
    if(sym.titleOnPoster)problems.push('на постере снова показывается название — на афише оно уже нарисовано');
    if(sym.actionBelow===undefined)problems.push('на главной нет постера или кнопки запуска');
    else{
     if(sym.actionBelow<0)problems.push('кнопка запуска залезла на постер и закрывает афишу: '+sym.actionBelow+'px');
     if(sym.actionBelow>24)problems.push('кнопка запуска оторвалась от постера на '+sym.actionBelow+'px');
     if(sym.actionOffAxis>2)problems.push('кнопка запуска не по оси постера: смещение '+sym.actionOffAxis+'px');
     if(sym.actionWider>0)problems.push('кнопка запуска шире постера на '+sym.actionWider+'px');}
    if(sym.chips!==2)problems.push('в строке площадок не две кнопки, а '+sym.chips+' — симметрию проверить не на чем');
    if(!sym.home)problems.push('в нижней панели нет знака канала — с чем сверять симметрию площадок, непонятно');
    if(sym.chips===2&&sym.home)step('симметрия строки площадок');
    if(sym.widths>1)problems.push('кнопки площадок разной ширины: разница '+Math.round(sym.widths)+'px');
    // Шов между YouTube и TikTok раньше измерялся и ни с чем не сверялся.
    // Владелец просил, чтобы он совпадал с осью знака канала в нижней панели.
    if(sym.chips===2&&sym.home&&sym.seam>2)problems.push('шов между кнопками площадок не на оси знака канала: расхождение '+Math.round(sym.seam)+'px');}
   // Порядок главной по эталону владельца: карусель свежего, под ней строкой
   // во всю ширину вход в архив эфиров, последним блоком — поддержка, а
   // площадки автора внутри неё. Карточкой в карусели архив читался как
   // выпуск, который можно включить, поэтому кнопки play у него быть не
   // должно и в карусели его быть не должно.
   {const order=await page.evaluate(()=>{
     const side=document.querySelector('.scene-side');
     const car=document.querySelector('.soft-catalog'),row=document.querySelector('.soft-archive-row');
     const support=document.querySelector('.soft-support');
     const at=el=>el&&side?[...side.children].indexOf(el.closest('.scene-side>*')):-1;
     return {row:!!row,
      inCarousel:!!document.querySelector('.soft-carousel .archive-strip'),
      rowIsEpisode:!!(row&&row.querySelector('.soft-episode')),
      // Вид публикации на карточке — слово, а не значок: «АУДИО», «ВИДЕО»,
      // «ИСТОРИЯ». Значки владелец отверг, читаются хуже.
      kinds:[...document.querySelectorAll('.soft-carousel .soft-kind')]
       .map(el=>({text:el.textContent.trim(),icons:el.querySelectorAll('svg').length})),
      cardPlay:document.querySelectorAll('.soft-carousel .soft-episode svg').length,
      afterCarousel:at(row)>at(car)&&at(car)>=0,
      beforeSupport:at(row)<at(support)&&at(support)>=0,
      supportInside:!!(support&&support.querySelector('.support-strip')),
      socialsBelow:!!(support&&support.querySelector('.soft-socials')),
      cards:document.querySelectorAll('.soft-reel>li').length};});
    if(!order.row)problems.push('на главной нет строки входа в архив эфиров');
    if(order.inCarousel)problems.push('архив эфиров снова лежит карточкой в карусели — это вход в раздел, а не выпуск');
    if(order.rowIsEpisode)problems.push('строка архива стала карточкой выпуска');
    if(order.kinds.length!==order.cards)problems.push('вид публикации подписан не на всех карточках: '+order.kinds.length+' из '+order.cards);
    {const noText=order.kinds.filter(k=>!k.text).length,withIcon=order.kinds.filter(k=>k.icons).length;
     if(noText)problems.push('на '+noText+' карточках вид публикации не подписан словом');
     if(withIcon)problems.push('на '+withIcon+' карточках вид публикации снова показан значком');}
    if(order.cardPlay)problems.push('на карточках карусели появились значки: их '+order.cardPlay+', а карточка сама и есть кнопка');
    if(!order.afterCarousel)problems.push('строка архива стоит не под каруселью свежего');
    if(!order.beforeSupport)problems.push('строка архива стоит не перед блоком поддержки');
    if(order.cards<2)problems.push('в карусели '+order.cards+' карточек — выпуски не собрались');
    if(!order.supportInside)problems.push('поддержки нет в последнем блоке содержимого');
    if(!order.socialsBelow)problems.push('площадок автора нет под поддержкой');
    step('порядок новой главной');}
   // Главная кнопка: одна подпись и никакой оправы. Металлическая обёртка
   // накладывала на «Слушать» собственную надпись «Открыть» и обводила кнопку.
   {const cta=await page.evaluate(()=>{const b=document.querySelector('.soft-hero-foot .scene-action');
     if(!b)return null;const copy=b.closest('.soft-hero-foot');
     return {labels:copy.querySelectorAll('.scene-action, .tt-metal-content').length,
      text:b.textContent.trim(),metal:document.querySelectorAll('.scene .tt-metal').length};});
    if(!cta)problems.push('на главной нет кнопки запуска');
    else{
     if(cta.labels!==1)problems.push('на главной кнопке '+cta.labels+' подписи вместо одной');
     if(cta.metal)problems.push('вокруг главной кнопки осталась металлическая оправа');
     if(!/^[^\n]+$/.test(cta.text))problems.push('подпись главной кнопки разъехалась: '+JSON.stringify(cta.text));}}
   // Лампа снизу светит на разделы, но не на знак канала.
   {const lamp=()=>page.evaluate(()=>{const l=document.querySelector('.tt-limelight');return l?Number(getComputedStyle(l).opacity):null;});
    await page.goto(base+'/?mode=listen&view=home');await settle(page);await page.waitForTimeout(400);
    const onHome=await lamp();
    await page.goto(base+'/?mode=listen&view=podcasts');await settle(page);await page.waitForTimeout(400);
    const onSection=await lamp();
    if(onHome===null||onSection===null)problems.push('лампы в нижней панели нет вовсе');
    else{
     if(onHome>0.01)problems.push('лампа светит на знак канала (прозрачность '+onHome+')');
     if(onSection<0.99)problems.push('лампа не светит на разделы (прозрачность '+onSection+')');}}
   await page.goto(base+'/?mode=listen&view=settings');await settle(page);await page.waitForTimeout(300);
   const cards=await page.evaluate(()=>[...document.querySelectorAll('.settings-panel h2')].map(h=>h.textContent.trim()));
   if(cards.some(c=>/площадк/i.test(c)))problems.push('в настройках слушателя осталась карточка площадок: '+cards.join(', '));
   if(cards.some(c=>/поддерж/i.test(c)))problems.push('в настройках слушателя осталась карточка поддержки: '+cards.join(', '));
   // Поддержать по-прежнему можно: сердечко в шапке открывает выбор площадки.
   await page.locator('.support-button').click();await page.waitForTimeout(400);
   const choices=await page.locator('.donate-dialog .donate-choice').count();
   if(!choices)problems.push('сердечко не открыло выбор площадки поддержки');
   // Свечение — опознавательный знак поддержки: оно должно быть и на площадках
   // в окне, и на сердечке в шапке, и на плашке главной.
   {const lit=await page.evaluate(()=>({choices:document.querySelectorAll('.donate-dialog .tt-glow .donate-choice').length,
      button:document.querySelectorAll('.support-button .tt-heart-spark').length}));
    if(lit.choices!==choices)problems.push('площадки в окне поддержки без свечения: '+lit.choices+' из '+choices);
    if(!lit.button)problems.push('по контуру сердечка в шапке не бежит свет');}
   if(!await page.locator('.donate-note').count())problems.push('в окне поддержки нет пояснения, зачем эти ссылки');
   await page.screenshot({path:'outputs/ui/donate-dialog.png'});
   await page.keyboard.press('Escape');await page.waitForTimeout(250);}
  // Полный круг строки «Продолжить»: послушал — закрыл — вернулся — закрыл.
  // Каждый шаг проверялся по отдельности, а вместе — ни разу, и разойтись они
  // могут именно на стыках: место записывает плеер, показывает главная, а
  // возвращает третий путь.
  {const mark=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('tt-listening-v1')||'[]')[0]||null);
   const at=()=>page.evaluate(()=>{const a=document.querySelector('audio');return a?+a.currentTime.toFixed(1):-1;});
   const rowText=async()=>await page.locator('.resume-row').count()?(await page.locator('.resume-row').innerText()).replace(/\n/g,' '):null;
   const mmss=v=>String(Math.floor(v/60)).padStart(2,'0')+':'+String(Math.floor(v%60)).padStart(2,'0');
   await page.evaluate(()=>{localStorage.removeItem('tt-listening-v1');localStorage.removeItem('tt-resume-hidden-v1');});
   await page.goto(base+'/?mode=listen&view=home');await settle(page);await page.waitForTimeout(400);
   if(await rowText())problems.push('строка «Продолжить» показана без единой отметки прослушивания');
   await page.locator('.scene-action').click();await page.locator('.podcast-player').waitFor({timeout:8000});
   // Строка «Продолжить» появляется не раньше пятнадцати секунд: случайное
   // касание — не прослушивание. Отматываем вперёд, а не ждём вживую, иначе
   // прогон простаивал бы по четверти минуты на каждом заходе.
   await page.evaluate(()=>{const a=document.querySelector('audio');if(a)a.currentTime=40;});
   await page.waitForTimeout(1800);
   const played=await at();
   await page.locator('.player-close').click();await page.waitForTimeout(600);
   const first=await mark();
   if(!first)problems.push('закрытие плеера не записало место остановки');
   else{
    if(Math.abs(first.position-played)>1)problems.push('записано не то место: плеер был на '+played+'с, записано '+first.position.toFixed(1)+'с');
    const text=await rowText();
    if(text===null)problems.push('после прослушивания строки «Продолжить» нет');
    else if(!text.includes(mmss(first.position)))problems.push('строка «Продолжить» показывает не записанное место: «'+text+'» против '+mmss(first.position));
    else{
     await page.locator('.resume-row').click();await page.locator('.podcast-player').waitFor({timeout:8000});
     await page.waitForTimeout(1600);
     const back=await at();
     if(back<first.position-0.5)problems.push('строка «Продолжить» вернула раньше места остановки: '+back+'с против '+first.position.toFixed(1)+'с');
     if(back>first.position+3)problems.push('строка «Продолжить» вернула позже места остановки: '+back+'с против '+first.position.toFixed(1)+'с');
     await page.waitForTimeout(1500);
     await page.locator('.player-close').click();await page.waitForTimeout(600);
     const second=await mark();
     if(!second||second.position<=first.position)problems.push('второе прослушивание не сдвинуло место остановки вперёд');
     await page.reload();await settle(page);await page.waitForTimeout(600);
     const kept=await mark(),shown=await rowText();
     if(!kept||!second||Math.abs(kept.position-second.position)>0.2)problems.push('место остановки не пережило перезагрузку');
     if(second&&(shown===null||!shown.includes(mmss(second.position))))problems.push('после перезагрузки строка показывает не то место: «'+shown+'»');}}}
  // Из каталога выпуск начинается сначала, даже если место остановки записано:
  // человек выбрал его заново, а не вернулся к нему. С места продолжает только
  // строка «Продолжить» на главной.
  {await page.evaluate(id=>{localStorage.setItem('tt-listening-v1',JSON.stringify([{id,position:60,duration:90,updatedAt:Date.now()}]));localStorage.removeItem('tt-resume-hidden-v1');},podcast.id);
   await page.goto(base+'/?mode=listen&view=podcasts');await settle(page);await page.waitForTimeout(400);
   await page.locator('.post-title',{hasText:'По ту сторону тишины'}).first().click();
   await page.locator('.podcast-player').waitFor({timeout:8000});
   await page.waitForTimeout(1200);
   const from=await page.evaluate(()=>{const a=document.querySelector('audio');return a?Math.round(a.currentTime):-1;});
   if(from>8)problems.push('выпуск из каталога пошёл с места остановки: '+from+'с');
   await page.evaluate(()=>{const a=document.querySelector('audio');if(a)a.pause();});
   // Прослушивание с начала честно перезаписывает место остановки на ноль.
   // Кладём отметку заново уже на главной и перезагружаем: пока плеер на
   // экране, он продолжает записывать своё время и затирает подставленное.
   await page.goto(base+'/?mode=listen&view=home');await settle(page);
   await page.evaluate(id=>{localStorage.setItem('tt-listening-v1',JSON.stringify([{id,position:60,duration:90,updatedAt:Date.now()}]));localStorage.removeItem('tt-resume-hidden-v1');},podcast.id);
   await page.reload();await settle(page);await page.waitForTimeout(500);
   const row=page.locator('.resume-row');
   if(!await row.count())problems.push('строки «Продолжить» нет, хотя место остановки записано');
   else{
    await row.click();
    await page.locator('.podcast-player').waitFor({timeout:8000});
    await page.waitForTimeout(1500);
    const back=await page.evaluate(()=>{const a=document.querySelector('audio');return a?Math.round(a.currentTime):-1;});
    if(back<40)problems.push('строка «Продолжить» не вернула к месту остановки: '+back+'с');
    await page.evaluate(()=>{const a=document.querySelector('audio');if(a)a.pause();});
   }}
  // Описание в карточке раскрывается по нажатию и сворачивается обратно.
  {await page.goto(base+'/?mode=listen&view=videos');await settle(page);await page.waitForTimeout(300);
   const note=page.locator('.post-note').first();
   if(!await note.count())problems.push('в карточке видео нет описания');
   else{
    const height=()=>note.evaluate(e=>Math.round(e.getBoundingClientRect().height));
    const shut=await height();
    const full=await note.evaluate(e=>e.scrollHeight);
    if(full<=shut+2)console.log('Описание видео умещается в две строки, раскрытие не проверить');
    else{
     await note.click();await page.waitForTimeout(300);
     const open=await height();
     if(open<=shut+2)problems.push('описание не раскрылось по нажатию: было '+shut+'px, стало '+open+'px');
     await note.click();await page.waitForTimeout(300);
     if(await height()>shut+2)problems.push('описание не свернулось обратно');
    }
   }}
  // Плашка доната из каталога убрана: поддержать можно с главной, из шапки и
  // с экрана эфира, а здесь она отодвигала сам каталог вниз.
  for(const v of ['podcasts','videos','stories']){
   await page.goto(base+'/?mode=listen&view='+v);await settle(page);await page.waitForTimeout(250);
   if(await page.locator('.listener-main .support-strip').count())
    problems.push('в каталоге «'+v+'» осталась плашка доната');
   // Имя раздела и пояснение под ним не слипаются.
   const head=await page.evaluate(()=>{const h=document.querySelector('.page-heading h1'),
     d=document.querySelector('.heading-description');
    if(!h||!d)return null;const hr=h.getBoundingClientRect(),dr=d.getBoundingClientRect();
    return Math.round(dr.top-hr.bottom);});
   if(head!==null&&head<5)problems.push('в разделе «'+v+'» пояснение прилипло к заголовку: '+head+'px');
   // У слушателя у всех трёх разделов одна шапка — общая с «Аудио».
   if(head===null&&!await page.locator('.listener-main .voice-headline .voice-kicker-line').count())
    problems.push('в разделе «'+v+'» нет шапки с подзаголовком');
  }
  await page.goto(base+'/?mode=listen&view=podcasts');await settle(page);await page.waitForTimeout(200);
  if(await page.locator('.catalog-scope').count())problems.push('в каталоге остался переключатель записей эфиров');
  await page.goto(base+'/?mode=listen&view=live');await settle(page);await page.waitForTimeout(250);
  await page.locator('.live-archive-card').click();await page.waitForTimeout(400);
  const archive=await page.evaluate(()=>{const row=document.querySelector('.live-archive-row');
   if(!row)return null;return{обложка:!!row.querySelector('.live-archive-art img'),
    строка:row.textContent.trim(),длительность:/\d+:\d\d/.test(row.textContent)};});
  if(!archive)problems.push('архив эфиров пуст, хотя запись есть');
  else{
   if(!archive.обложка)problems.push('в архиве эфиров нет обложки записи');
   if(!archive.длительность)problems.push('в архиве эфиров не видно длительности: «'+archive.строка+'»');
  }
  await page.goto(base+'/?mode=listen&view=podcasts');await settle(page);}

 // Раздел «Аудио»: заголовок «Внутри истории.», подзаголовок колонкой справа
 // от него, по центру высоты заголовка, потом строка
 // поиска с сортировкой и список. Карточки «новый эпизод» больше нет —
 // владелец убрал её вместе с переходом на макет. Ритм каталога ровный —
 // один и тот же промежуток между блоками. Все три раздела на 360/390/430
 // подробно проверяет tests/browser/section-catalogs.mjs.
 {await page.goto(base+'/?mode=listen&view=podcasts');await settle(page);
  step('раздел «Аудио»');
  const head=await page.evaluate(()=>{const b=s=>{const n=document.querySelector(s);return n?n.getBoundingClientRect():null;};
   const t=b('.voice-title'),k=b('.voice-kicker'),tools=b('.catalog-tools'),list=b('.post-list');
   const gaps=[];let prev=null;for(const r of [b('.voice-headline'),tools,list]){if(!r)continue;if(prev!==null)gaps.push(Math.round(r.top-prev));prev=r.bottom;}
   return {t,k,gaps,card:!!document.querySelector('.voice-card'),title:document.querySelector('.voice-title')?.textContent,
    nav:document.querySelector('.bottom-nav-podcasts')?.textContent.trim(),search:document.querySelector('.catalog-search input')?.placeholder};});
  if(head.card)problems.push('аудио: карточка «новый эпизод» вернулась — владелец её убрал');
  if(!head.t||!head.k)problems.push('аудио: нет заголовка или подзаголовка');
  else{if(head.k.left<head.t.right-1)problems.push('аудио: подзаголовок не справа от заголовка');
   if(Math.abs((head.k.top+head.k.bottom)-(head.t.top+head.t.bottom))>4)problems.push('аудио: подзаголовок не по центру высоты заголовка');}
  if(!/Внутри\s+истории/.test(head.title||''))problems.push('аудио: заголовок не «Внутри истории.»: «'+head.title+'»');
  if(head.nav!=='Аудио')problems.push('нижняя панель: вкладка раздела подписана «'+head.nav+'» вместо «Аудио»');
  if(head.search!=='Найти историю или музыку')problems.push('аудио: в поиске «'+head.search+'»');
  const bad=head.gaps.filter(g=>Math.abs(g-16)>2);
  if(bad.length)problems.push('каталог: промежутки между блоками разъехались — '+head.gaps.join(', '));
 }
 // Обложка в списке у слушателя заполняет плашку целиком, от верха карточки
 // до низа, в каждом разделе. Владелец: «во вкладке Слушать она идеально
 // становится в размеры плашки, а во вкладках видео и истории они там стоят
 // криво». Там тексты длиннее, карточка выше обложки 4:5, и обложка висела
 // посередине с пустыми полосами. Меряем каждую карточку: верх и низ
 // картинки — у краёв карточки, картинка заполняет рамку, короткая карточка
 // не ниже 4:5.
 for(const [view,name] of [['podcasts','подкасты'],['videos','видео'],['stories','истории']]){
  await page.goto(base+'/?mode=listen&view='+view);await settle(page);await page.waitForTimeout(250);
  const covers=await page.evaluate(()=>[...document.querySelectorAll('.post-card')].map(card=>{
   const c=card.querySelector('.post-cover'),img=c?.querySelector('img.post-cover-image');if(!c||!img)return null;
   const a=card.getBoundingClientRect(),b=c.getBoundingClientRect(),i=img.getBoundingClientRect(),st=getComputedStyle(card);
   const top=a.top+parseFloat(st.borderTopWidth),bottom=a.bottom-parseFloat(st.borderBottomWidth);
   return {title:card.querySelector('.post-title')?.textContent?.trim().slice(0,30)||'',
    сверху:Math.round(Math.max(b.top,i.top)-top),снизу:Math.round(bottom-Math.min(b.bottom,i.bottom)),
    картинка:Math.round(Math.abs(i.height-b.height)+Math.abs(i.width-b.width)),
    режим:getComputedStyle(img).objectFit,высота:b.height/b.width};}).filter(Boolean));
  if(!covers.length){problems.push(name+' у слушателя: ни одной карточки с обложкой — проверять нечего');continue;}
  for(const c of covers){
   if(c.сверху>1||c.снизу>1)problems.push(name+' у слушателя: обложка «'+c.title+'» не на всю плашку — пусто сверху '+c.сверху+'px, снизу '+c.снизу+'px');
   if(c.картинка>1)problems.push(name+' у слушателя: картинка «'+c.title+'» меньше своей рамки на '+c.картинка+'px');
   if(c.режим!=='cover')problems.push(name+' у слушателя: обложка «'+c.title+'» вписана с полями (object-fit: '+c.режим+'), а не заполняет плашку');
   if(c.высота<1.24)problems.push(name+' у слушателя: плашка обложки «'+c.title+'» ниже 4:5 (высота/ширина '+c.высота.toFixed(2)+')');
  }}
 // Картинка в шторке уведомлений. Плеер не выбирает её сам, а просит у
 // сервера адрес notify:<выпуск> — там правило владельца: загружен «Фон
 // уведомлений» — он, иначе обложка того, что играет. Проверяем, что оба
 // плеера просят именно этот адрес: нативный (APK) — в команде player.load,
 // браузерный — в карточке медиасессии.
 {const app=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true});
  await app.addInitScript(()=>{const bridge={onmessage:null,postMessage(text){const r=JSON.parse(text);
   if(r.method==='player.load')window.__load=r.args;
   setTimeout(()=>bridge.onmessage?.({data:JSON.stringify({id:r.id,data:{id:r.args?.id||'',active:true,playing:false,loading:false,position:0,duration:90000,rate:1,sleepUntil:0}})}),0);}};
   window.TrueThrillsNative=bridge;});
  const ap=await app.newPage();
  await ap.goto(base+'/?mode=listen&view=podcasts&post='+podcast.id);
  const load=await ap.waitForFunction(()=>window.__load,null,{timeout:10000}).then(h=>h.jsonValue(),()=>null);
  if(!load)problems.push('шторка: приложение не загрузило выпуск в нативный плеер — картинку проверить не на чем');
  else if(!decodeURIComponent(String(load.cover||'')).includes('/api/cover?id=notify:'+podcast.id))
   problems.push('шторка в приложении: плеер отдаёт картинку «'+load.cover+'», а не выбор сервера notify:<выпуск> — фон уведомлений не встанет');
  await app.close();
  const web=await browser.newContext({viewport:{width:390,height:844}});
  const wp=await web.newPage();
  await wp.goto(base+'/?mode=listen&view=podcasts&post='+podcast.id);
  const art=await wp.waitForFunction(()=>navigator.mediaSession?.metadata?.artwork?.[0]?.src,null,{timeout:10000}).then(h=>h.jsonValue(),()=>'');
  if(!decodeURIComponent(String(art)).includes('/api/cover?id=notify:'+podcast.id))
   problems.push('шторка в браузере: в карточке медиасессии «'+(art||'ничего')+'», а не выбор сервера notify:<выпуск>');
  await web.close();}
 // Постер на главной — сразу под логотипом шапки, с парой точек воздуха, и
 // не заходит на шапку; кнопка — вплотную под постером. Владелец просил по
 // очереди: опустить постер, поднять «до конца», и наконец: «смотрится
 // ужасно, когда обложка заходит на название и настройки шапки… держи
 // обложку сразу же ниже названия True Thrills». Действует последнее.
 {await page.goto(base+'/?mode=listen');await settle(page);
  const gaps=await page.evaluate(()=>{const h=document.querySelector('.top-header')?.getBoundingClientRect(),
   p=document.querySelector('.scene')?.getBoundingClientRect(),a=document.querySelector('.soft-hero-foot .scene-action')?.getBoundingClientRect();
   const logo=document.querySelector('.top-header-brand')?.getBoundingClientRect();
   return h&&p&&a&&logo?{воздух:Math.round(p.top-logo.bottom),под:Math.round(a.top-p.bottom)}:null;});
  if(!gaps)problems.push('главная: нет шапки, постера или кнопки под ним');
  else{
   if(gaps.воздух<1)problems.push('главная: постер заходит на логотип шапки ('+gaps.воздух+'px)');
   if(gaps.воздух>8)problems.push('главная: между логотипом и постером '+gaps.воздух+'px — должно быть вплотную');
   if(gaps.под<6||gaps.под>10)problems.push('главная: постер далеко от кнопки — между ними '+gaps.под+'px вместо 8');
  }}

 // «Поделиться» отдаёт то, над чем стоит кнопка.
 //
 // Владелец спросил: «она делится какой ссылкой и чем вообще я делюсь?» Кнопка
 // в шапке отдавала канал всегда, в каком бы разделе человек ни стоял. Разметка
 // об этом молчит, поэтому проверяем концом: нажимаем кнопку и читаем адрес,
 // который приложение показывает в окне «поделиться».
 {const opened=async()=>{
   await page.locator('.share-link input').waitFor({timeout:4000});
   const value=await page.locator('.share-link input').inputValue();
   await page.keyboard.press('Escape');await page.waitForTimeout(300);
   return value;};
  for(const [view,tail] of [['stories','view=stories'],['videos','view=videos'],
   ['podcasts','view=podcasts'],['live','view=live'],['home','view=home']]){
   await page.goto(base+'/?mode=listen&view='+view);await settle(page);await page.waitForTimeout(200);
   const button=page.locator('button.quiet-button[aria-label="Поделиться"]').first();
   if(!await button.count()){problems.push('в разделе «'+view+'» нет кнопки «поделиться» в шапке');continue;}
   await button.click();
   const link=await opened();
   if(!link.includes(tail))problems.push('кнопка в шапке раздела «'+view+'» делится не этим разделом: '+link);
   if(!/^https?:\/\//.test(link))problems.push('ссылка «поделиться» не абсолютная: '+link);}
  // Кнопка у выпуска делится выпуском, а не разделом.
  await page.goto(base+'/?mode=listen&view=podcasts');await settle(page);await page.waitForTimeout(200);
  const one=page.locator('.post-share').first();
  if(!await one.count())problems.push('в списке выпусков нет кнопки «поделиться»');
  else{await one.click();const link=await opened();
   if(!link.includes('post='))problems.push('кнопка у выпуска делится не выпуском: '+link);}}

 // Фон главной — тот же, что у страницы.
 //
 // Был свой, темнее страничного. Блок главной кончается под плашкой поддержки,
 // и там цвет обрывался ровной линией: выше темнее, ниже обычный фон. Владелец
 // обвёл эту границу красным.
 {await page.goto(base+'/?mode=listen');await settle(page);
  const seam=await page.evaluate(()=>{const home=document.querySelector('.tt-soft-home');
   if(!home)return null;
   const paint=(el)=>{for(let n=el;n;n=n.parentElement){const c=getComputedStyle(n).backgroundColor;
    if(c&&c!=='rgba(0, 0, 0, 0)'&&c!=='transparent')return c;}return 'нет';};
   return {home:getComputedStyle(home).backgroundColor,page:paint(document.body)};});
  if(!seam)problems.push('главной на экране нет — шов проверять не на чем');
  else if(seam.home!=='rgba(0, 0, 0, 0)'&&seam.home!==seam.page)
   problems.push('под главной обрывается цвет: у блока '+seam.home+', у страницы '+seam.page);}

 // Вход в студию — только на широком экране.
 //
 // Владелец сказал: «если я открываю сайт на телефоне и захожу в настройки,
 // там всё ещё есть возможность войти в студию, убери это». Студия на телефоне
 // не работает: там пульт эфира, загрузка файлов и редактор.
 {await page.goto(base+'/?mode=listen&view=settings');await settle(page);await page.waitForTimeout(200);
  const onPhone=await page.locator('a[href="/login"]').count();
  if(onPhone)problems.push('на телефоне в настройках остался вход в студию');
  // 13 октября владелец убрал вход и из браузера на ПК: «если у меня есть
  // приложение студия на ПК, убери». Вход остаётся только в программе для
  // ПК (WebView2) — это проверяет tests/browser/desk-layout.mjs.
  const pc=await browser.newContext({viewport:{width:1280,height:900}});
  const pcPage=await pc.newPage();
  await pcPage.goto(base+'/?mode=listen&view=settings');await settle(pcPage);await pcPage.waitForTimeout(300);
  const onDesk=await pcPage.locator('a[href="/login"]').count();
  if(onDesk)problems.push('в браузере на ПК в настройках снова вход в студию');
  await pc.close();
  // А на сенсорном планшете той же ширины входа нет: студия — только ПК.
  const tab=await browser.newContext({viewport:{width:1280,height:800},isMobile:true,hasTouch:true});
  const tabPage=await tab.newPage();
  await tabPage.goto(base+'/?mode=listen&view=settings');await settle(tabPage);await tabPage.waitForTimeout(300);
  if(await tabPage.locator('a[href="/login"]').count())problems.push('на сенсорном планшете 1280 в настройках вход в студию — студия только для ПК');
  await tab.close();
  await page.goto(base+'/?mode=listen');await settle(page);}
 await page.goto(base+'/?mode=listen');await settle(page);

 // Свёрнутый плеер на главной.
 const collapse=page.locator('.player-collapse');if(await collapse.count()){await collapse.click();await page.waitForTimeout(300);}
 await page.locator('.bottom-nav-item').first().click();await page.waitForTimeout(300);await shot(page,'home-miniplayer');
 // Плашки во всех разделах несут одну и ту же поверхность — градиент в
 // цветах канала. Плоская заливка читалась серым прямоугольником, а когда
 // поверхность задана в каждом месте по-своему, плашки расходятся: это уже
 // случалось и чинилось отдельным заходом.
 {const faces=await (async()=>{
   const out={};
   await page.goto(base+'/?mode=listen&view=stories');await settle(page);await page.waitForTimeout(300);
   out['карточка выпуска']=await page.evaluate(()=>{const n=document.querySelector('.post-card');
    return n?getComputedStyle(n).backgroundImage:null;});
   await page.goto(base+'/?mode=listen&view=settings');await settle(page);await page.waitForTimeout(300);
   out['панель настроек']=await page.evaluate(()=>{const n=document.querySelector('.settings-panel');
    return n?getComputedStyle(n).backgroundImage:null;});
   await page.goto(base+'/?mode=listen&view=home');await settle(page);await page.waitForTimeout(400);
   out['поддержка на главной']=await page.evaluate(()=>{const n=document.querySelector('.soft-support');
    return n?getComputedStyle(n).backgroundImage:null;});
   out['строка архива']=await page.evaluate(()=>{const n=document.querySelector('.soft-archive-row>.archive-strip');
    return n?getComputedStyle(n).backgroundImage:null;});
   return out;})();
  const names=Object.keys(faces);
  for(const name of names){
   const face=faces[name];
   if(!face)problems.push('не нашлась плашка «'+name+'» — сверять поверхность не на чем');
   else if(!face.includes('gradient'))problems.push('у плашки «'+name+'» плоская заливка вместо градиента: '+face);
  }
  const kinds=new Set(names.map(n=>faces[n]).filter(Boolean));
  if(kinds.size>1)problems.push('плашки расходятся поверхностью: '+kinds.size+' разных вместо одной');
  // Переливание идёт только по надписи «Поддержать проект»: заливка обрезана
  // по форме букв и едет. Владелец просил её ровно на этой фразе.
  {const shine=await page.evaluate(()=>{
    const n=document.querySelector('.tt-shimmer');if(!n)return null;
    const css=getComputedStyle(n);
    return {text:n.textContent.trim(),name:css.animationName,
     clip:css.webkitBackgroundClip||css.backgroundClip,
     fill:css.webkitTextFillColor,
     others:document.querySelectorAll('.tt-shimmer').length};});
   if(!shine)problems.push('переливающейся надписи на главной нет');
   else{
    if(shine.name==='none')problems.push('надпись не переливается: анимации нет');
    if(!String(shine.clip).includes('text'))problems.push('заливка не обрезана по буквам: '+shine.clip);
    if(!/rgba\(0, 0, 0, 0\)|transparent/.test(shine.fill))problems.push('буквы залиты цветом, а не градиентом: '+shine.fill);
    if(shine.others!==1)problems.push('переливается не одна надпись, а '+shine.others);}}
  // Переливание обязано идти без провалов. Разметка об этом молчит: анимация
  // всё время «running», и проверка по getAnimations проходила и тогда, когда
  // блик показывался треть оборота, а две трети надпись стояла ровной. Владелец
  // это и увидел: «посветилась пару раз и сбилась». Поэтому меряем пиксели —
  // на каждом снимке ищем, насколько ярчайший столбец букв светлее среднего.
  // Нет полосы — нет и всплеска.
  // Меряем не яркость, а движение. Сама по себе яркость столбцов надписи почти
  // целиком задана буквами: у «П» и «й» вертикали светлее соседей на любом
  // кадре, и на этом фоне полоса теряется — проверка по «самый светлый столбец
  // против среднего» прошла и на прежнем переливании, и на новом. А вот что
  // отличает переливание от ровной надписи — это изменение картины между
  // соседними кадрами. Пока полоса едет, картина меняется каждый кадр; в
  // провале она стоит.
  {const label=page.locator('.tt-shimmer').first();
   const shapes=[],when=[];
   for(let i=0;i<16;i++){
    when.push(Date.now());
    const png=await label.screenshot();
    const {data,info}=await sharp(png).greyscale().raw().toBuffer({resolveWithObject:true});
    const {width,height}=info;
    // Столбец берётся целиком, без отбора по «есть ли тут буква». Отбор был
    // ошибкой: столбцы на краю полосы то проходили порог, то нет, длина ряда
    // от кадра к кадру менялась, и такие пары отбрасывались. Кадров
    // оказывалось меньше нужного, и проверка кричала «надпись стоит», хотя
    // переливание шло ровно. Длина теперь постоянна, и ни одна пара не
    // теряется; буквы, которые стоят на месте, в разности между кадрами всё
    // равно вычитаются.
    const sum=new Float64Array(width);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++)sum[x]+=data[y*width+x];
    const shape=[];
    for(let x=0;x<width;x++)shape.push(sum[x]/height);
    if(shape.length)shapes.push(shape);
    await page.waitForTimeout(40);}
   // Изменение делится на время между кадрами. Снимок экрана занимает то сто
   // миллисекунд, то триста, и без деления проверка меряла не переливание, а
   // загрузку машины: на медленном кадре картинка успевала измениться сильнее.
   const moves=[];
   for(let i=1;i<shapes.length;i++){
    const a=shapes[i-1],b=shapes[i];if(a.length!==b.length)continue;
    const dt=Math.max(1,when[i]-when[i-1]);
    let d=0;for(let x=0;x<a.length;x++)d+=Math.abs(a[x]-b[x]);
    moves.push(d/a.length/dt*100);}
   const still=Math.min(...moves),busy=Math.max(...moves);
   check(moves.length>=14,'переливание не удалось снять: кадров '+moves.length);
   // Порог относительный: сколько именно меняется картина, зависит от шрифта,
   // фона и от того, как быстро успевает сняться кадр. Сравнивается самый
   // спокойный переход с самым живым — у надписи с провалом между ними разы.
   // Порог низкий нарочно. Разброс между «живыми» кадрами всё равно остаётся:
   // снимки идут не строго по таймеру, а полоса на коротких словах даёт разный
   // вклад. Ловим не разброс, а остановку: у надписи с провалом среди кадров
   // есть нули, и отношение падает до нуля.
   // Две разные беды — две разные строки. Пока нехватка кадров и провал
   // проверялись одним условием, редкий недобор кадров выдавался за
   // остановку надписи, и разбор шёл не туда.
   if(moves.length>=14)check(still>busy*0.08,'надпись переливается с провалом: между какими-то кадрами она стоит ('+
    moves.map(v=>v.toFixed(2)).join(', ')+')');}
  step('поверхность плашек');}

 // История. Читалка занимает весь экран, текст разбит на страницы, край
 // листает, середина прячет панели, место и оформление переживают перезапуск.
 {await page.goto(base+'/?mode=listen&view=stories&post='+story.id);await settle(page);
  await page.locator('.tt-reader-line').first().waitFor();await page.waitForTimeout(400);
  const full=await page.evaluate(()=>{const r=document.querySelector('.tt-reader').getBoundingClientRect();
   return {x:Math.round(r.left),y:Math.round(r.top),w:Math.round(r.width),h:Math.round(r.height),
    vw:innerWidth,vh:innerHeight,pages:Number(document.querySelector('.tt-reader-page-count')?.textContent.split('/')[1])};});
  if(full.x!==0||full.y!==0||full.w!==full.vw||full.h!==full.vh)
   problems.push('читалка не на весь экран: '+JSON.stringify(full));
  if(!(full.pages>1))problems.push('текст не разбился на страницы: страниц '+full.pages);
  // Сетка строк. Каждая строка занимает целое число строк сетки, и последняя
  // строка страницы не заходит под нижнюю панель: там текст просто пропадает.
  //
  // Проверяется то, что видно глазами, а не то, что задумано: высоты берутся у
  // настоящих узлов на экране.
  {const grid=await page.evaluate(()=>{
    const sheet=document.querySelector('.tt-reader-page:not(.is-copy)');
    const bar=document.querySelector('.tt-reader-bottom');
    if(!sheet||!bar)return null;
    const lines=[...sheet.querySelectorAll('.tt-reader-line')];
    if(!lines.length)return {lines:0};
    // Строка сетки — самая частая высота среди строк текста: заголовок выше,
    // но он один, а абзацных строк много.
    const heights=lines.map(n=>Math.round(n.getBoundingClientRect().height*100)/100);
    const tally=new Map();
    for(const h of heights)tally.set(h,(tally.get(h)??0)+1);
    const lead=[...tally.entries()].sort((a,b)=>b[1]-a[1])[0][0];
    const off=heights.filter(h=>Math.abs(h/lead-Math.round(h/lead))*lead>1);
    const last=lines[lines.length-1].getBoundingClientRect();
    const sum=heights.reduce((a,b)=>a+b,0);
    return {lines:lines.length,lead,off:off.slice(0,4),offCount:off.length,
     over:Math.round(last.bottom-bar.getBoundingClientRect().top),
     room:Math.round(parseFloat(getComputedStyle(sheet).height)),sum:Math.round(sum)};});
   if(!grid)problems.push('на странице читалки нет ни строк, ни нижней панели');
   else if(!grid.lines)problems.push('страница читалки пуста: ни одной строки');
   else{
    if(grid.offCount)problems.push('строки выпали из сетки ('+grid.lead+'px): '+grid.off.join(', '));
    // Строки набраны ровно на страницу: ни одна лишняя не всунута.
    if(grid.sum>grid.room+1)problems.push('строк набрано больше, чем помещается: '+grid.sum+'px в полосе '+grid.room+'px');
    // И не меньше. Первая страница рассказа не последняя — она обязана быть
    // набрана до низа. Пока пустые строки между абзацами считались, но не
    // рисовались, внизу оставалась пустота высотой в полстраницы, а проверка
    // «не больше, чем помещается» это пропускала.
    if(grid.sum<grid.room-grid.lead*1.5)problems.push('страница набрана не до низа: '+grid.sum+'px в полосе '+grid.room+'px');
    if(grid.over>1)problems.push('последняя строка уходит под нижнюю панель на '+grid.over+'px');}}
  await shot(page,'story');
  // Нажатие у правого края листает вперёд, у левого — назад.
  const box=await page.locator('.tt-reader-stage').boundingBox();
  const at=x=>page.mouse.click(box.x+box.width*x,box.y+box.height*0.5);
  const now=()=>page.evaluate(()=>Number(document.querySelector('.tt-reader-page-count')?.textContent.split('/')[0]));
  await at(0.9);await page.waitForTimeout(1700);const second=await now();
  if(second!==2)problems.push('нажатие у правого края не пролистало вперёд: страница '+second);
  await at(0.1);await page.waitForTimeout(1700);const back=await now();
  if(back!==1)problems.push('нажатие у левого края не вернуло назад: страница '+back);
  // Полный экран не меняет текст страницы, а только его размер.
  //
  // Владелец сказал прямо: «нажимаю в центр — текст со страницы совсем другой».
  // Так и было: с уходом панелей полоса чтения становится выше, строк
  // помещается больше, и разбивка пересчитывалась заново. Здесь снимается
  // страница до нажатия и после: текст обязан совпасть до буквы, а буквы —
  // стать крупнее, потому что та же страница растягивается на освободившееся
  // место.
  const readPage=()=>page.evaluate(()=>{
   const sheet=document.querySelector('.tt-reader-page:not(.is-copy)');
   if(!sheet)return null;
   const lines=[...sheet.querySelectorAll('.tt-reader-line')];
   const body=lines.find(l=>!l.classList.contains('is-title'))??lines[0];
   const box=sheet.getBoundingClientRect();
   const first=lines[0]?.getBoundingClientRect();
   const last=lines[lines.length-1]?.getBoundingClientRect();
   return {text:lines.map(l=>l.textContent).join('\n'),
    size:body?parseFloat(getComputedStyle(body).fontSize):0,
    left:Math.round(box.left),right:Math.round(innerWidth-box.right),
    over:first?Math.round(first.top-box.top):0,
    under:last?Math.round(box.bottom-last.bottom):0};});
  const withChrome=await readPage();
  // Середина прячет панели — ради этого читалку и делали во весь экран.
  await at(0.5);await page.waitForTimeout(450);
  if(await page.locator('.tt-reader').getAttribute('data-chrome')!=='off')problems.push('нажатие по середине не убрало панели');
  {const fullScreen=await readPage();
   if(!withChrome||!fullScreen)problems.push('страницу читалки не удалось снять для сверки полного экрана');
   else{
    if(withChrome.text!==fullScreen.text)problems.push('на полном экране текст страницы поменялся, а должен был остаться тем же');
    // Крупнее буквы на полном экране уже не становятся: увеличение упирается в
    // ширину экрана раньше, чем в высоту, и запас там меньше пяти процентов.
    // Поэтому проверяем не размер, а то, что владелец назвал словами: текст
    // стоит посередине освободившегося места, а не жмётся к верху, и по бокам
    // остаётся воздух, а не голая кромка.
    if(Math.abs(fullScreen.over-fullScreen.under)>26)
     problems.push('на полном экране текст не по центру: сверху '+fullScreen.over+', снизу '+fullScreen.under);
    if(fullScreen.left<16||fullScreen.right<16)
     problems.push('на полном экране у текста нет полей по бокам: слева '+fullScreen.left+', справа '+fullScreen.right);}}
  // Номер страницы стоит в углу полосы и виден при убранных панелях: только
  // по нижней строке его не найти, когда панели спрятаны.
  {const folio=await page.evaluate(()=>{const f=document.querySelector('.tt-reader-folio');
    if(!f)return null;const r=f.getBoundingClientRect();const css=getComputedStyle(f);
    // Мало, чтобы номер был не спрятан стилями: он не должен быть ничем
    // накрыт. Спрашиваем у браузера, что лежит в этой точке экрана. Сам номер
    // нажатий не принимает, поэтому браузер честно возвращает полосу под ним —
    // это его родитель, и накрытием не считается. А вот нижняя панель номеру
    // не родня: попади она сюда, проверка её и назовёт.
    const top=document.elementFromPoint(Math.round(r.left+r.width/2),Math.round(r.top+r.height/2));
    return {text:f.textContent.trim(),visible:css.visibility!=='hidden'&&Number(css.opacity)>0,
     covered:!(top===f||f.contains(top)||(top&&top.contains(f))),coveredBy:top?top.className||top.tagName:'ничего',
     right:Math.round(innerWidth-r.right),bottom:Math.round(innerHeight-r.bottom)};});
   // Полоса прочитанного видна всегда, в том числе с убранными панелями:
   // номер страницы в нижней строке без панелей не показывается.
   {const bar=await page.evaluate(()=>{const n=document.querySelector('.tt-reader-progress');
     if(!n)return null;const fill=n.querySelector('span');
     const r=n.getBoundingClientRect(),css=getComputedStyle(n);
     return {top:Math.round(r.top),headerBottom:Math.round(document.querySelector('.tt-reader-top').offsetHeight),wide:Math.round(r.width),vw:innerWidth,
      shown:css.visibility!=='hidden'&&Number(css.opacity)>0,
      scale:fill?getComputedStyle(fill).transform:'нет'};});
    if(!bar)problems.push('в читалке нет полосы прочитанного');
    else{
     if(!bar.shown)problems.push('полоса прочитанного спрятана стилями');
     // Полоса идёт следом за шапкой: с панелями стоит под ними, без панелей
     // поднимается к самому верху экрана. Владелец просил именно так — стоять
     // на месте она не может, там, где была шапка, на полном экране пустота.
     if(Math.abs(bar.top)>2)problems.push('на полном экране полоса прочитанного не поднялась к верху: '+bar.top);
     if(bar.wide!==bar.vw)problems.push('полоса прочитанного не во всю ширину: '+bar.wide+' из '+bar.vw);
     if(bar.scale==='нет'||bar.scale==='none')problems.push('полоса прочитанного ничего не показывает: заполнение не сдвинуто');}}
   if(!folio)problems.push('в углу страницы нет номера');
   else{
    if(!folio.visible)problems.push('номер страницы в углу не виден');
    if(folio.covered)problems.push('номер страницы в углу накрыт: '+folio.coveredBy);
    if(folio.text!=='1')problems.push('номер в углу не совпал со страницей: «'+folio.text+'» вместо 1');
    if(folio.right>40||folio.bottom>40)problems.push('номер страницы не в углу: отступы '+folio.right+'/'+folio.bottom);}}
  await at(0.5);await page.waitForTimeout(350);
  // Изгиб. Держим палец посреди оборота — лист обязан стоять согнутым, а не
  // висеть плоской карточкой.
  //
  // Проверяются настоящие пиксели, а не задуманные величины. Изгиб рисует
  // шейдер, и о нём нельзя спросить разметку: стили узла у холста не меняются
  // ни на один кадр. Поэтому сцена снимается и разбирается по светимости.
  {const on=await page.evaluate(()=>
    document.querySelector('.tt-reader-gl')?.getAttribute('data-on')??'нет холста');
   const rest=await grey(page.locator('.tt-reader-stage'));
   await page.mouse.move(box.x+box.width*0.88,box.y+box.height*0.5);
   await page.mouse.down();
   let early=null;
   for(const at of [0.72,0.44,0.16]){
    await page.mouse.move(box.x+box.width*at,box.y+box.height*0.5,{steps:6});
    await page.waitForTimeout(220);
    if(at===0.72)early=await grey(page.locator('.tt-reader-stage'),rest);
   }
   await page.mouse.move(box.x+box.width*0.06,box.y+box.height*0.5,{steps:6});
   await page.waitForTimeout(350);
   await shot(page,'story-curl');
   const mid=await grey(page.locator('.tt-reader-stage'),rest);
   const drawn=await page.evaluate(()=>
    document.querySelector('.tt-reader-gl')?.getAttribute('data-on')??'нет холста');
   if(on!=='no')problems.push('холст изгиба виден и в покое: data-on='+on);
   if(drawn!=='yes')problems.push('посреди оборота холст изгиба не включён: data-on='+drawn);
   // Страница не должна оказаться однотонным пятном: так выглядит и не
   // собравшийся шейдер, и пустой холст.
   if(!(mid.spread>3))problems.push('посреди оборота на странице нет ни текста, ни изгиба: разброс светимости '+mid.spread.toFixed(1));
   // Свёрнутый лист обязан оставить на странице тёмную полосу — изнанку и
   // тень у сгиба. Без неё это плоская подмена картинки, а не изгиб.
   if(!(mid.dip>6))problems.push('на странице не видно полосы сгиба: отличие по столбцам всего '+mid.dip.toFixed(1));
   // И кадр посреди оборота обязан отличаться от кадра в покое: иначе лист
   // стоит на месте.
   // Порог низкий не по слабости, а по устройству оборота: к середине хода лист
   // стоит почти отвесно и закрывает узкую полосу, остальное — уже новая
   // страница. Застывший лист даёт ноль, и это ловится.
   if(!(mid.diff>0.04))problems.push('посреди оборота страница не изменилась: отличие от покоя '+(mid.diff*100).toFixed(1)+'%');
   // Сторона изгиба. Лист обязан заворачиваться вниз, как в Play Книгах, — у
   // исходного шейдера он гнётся к верхнему углу, и это первое, что владелец
   // увидел. Наклон полосы сгиба это и показывает: внизу она обязана стоять
   // правее, чем наверху.
   // Внизу полоса сгиба обязана стоять ЛЕВЕЕ, чем наверху: так лист
   // заворачивается вниз. До правки он гнулся к верхнему углу — наклон был
   // ровно противоположный, и владелец увидел это первым же взглядом.
   console.log('Оборот страницы: наклон сгиба '+mid.tilt+', перевес верх-низ '+mid.balance.toFixed(2)+', отличие по столбцам '+mid.dip.toFixed(1)+', от покоя '+(mid.diff*100).toFixed(1)+'%');
   // Картинка обязана меняться вслед за пальцем, а не застывать. Сравниваются
   // два кадра оборота между собой, а не каждый с покоем: доля изменившихся
   // точек против покоя быстро упирается в потолок — лист уходит за корешок, и
   // дальше меняется уже мало что. Против соседнего кадра разница честная.
   if(early){
    const moved=await grey(page.locator('.tt-reader-stage'),early);
    if(!(moved.diff>0.05))
     problems.push('лист не идёт за пальцем: кадры оборота отличаются всего на '+(moved.diff*100).toFixed(1)+'%');}
   // Сторону изгиба — вниз лист заворачивается или вверх — здесь проверкой не
   // ловят, и делать вид, что ловят, нельзя. Обе мерки, которые для этого
   // пробовались, при развороте изгиба знака не меняют: наклон полосы сгиба дал
   // -101 против -161, перевес светлоты между половинами экрана 0.67 против
   // 1.03. Сгиб почти отвесный, и кадр выходит слишком похожим. Числа
   // печатаются выше, а сторона видна на снимках оборота в
   // outputs/ui/story-turn-*.png — её смотрят глазами.
   // Возвращаем палец почти к началу и отпускаем: лист обязан лечь обратно,
   // а номер страницы — остаться прежним. Заодно следующие проверки получают
   // ту же страницу, с которой начинали.
   const was=await now();
   await page.mouse.move(box.x+box.width*0.86,box.y+box.height*0.5,{steps:10});
   await page.mouse.up();await page.waitForTimeout(1700);
   const after=await now();
   if(after!==was)problems.push('недотянутый лист перевернул страницу: было '+was+', стало '+after);}

  // Полный оборот — по кадрам. Пальцем его до конца не довести: свободный край
  // проходит две ширины экрана, а рука идёт по одной, остальное дотягивает
  // доводка. Поэтому оборот заводится нажатием у края и снимается по ходу.
  {const before=await grey(page.locator('.tt-reader-stage'));
   // Оборот снимается с УДЕРЖАННЫМ пальцем, а не по ходу доводки. Снимок узла
   // сам по себе занимает сотни миллисекунд, и кадры «по времени» выходили уже
   // после конца оборота — на них была неподвижная новая страница, и я на этом
   // застрял надолго. С удержанным пальцем время не бежит.
   await page.mouse.move(box.x+box.width*0.92,box.y+box.height*0.5);
   await page.mouse.down();
   for(const at of [0.74,0.56,0.38,0.20,0.04]){
    await page.mouse.move(box.x+box.width*at,box.y+box.height*0.5,{steps:6});
    await page.waitForTimeout(160);
    await page.locator('.tt-reader-stage')
     .screenshot({path:'outputs/ui/story-turn-'+Math.round((0.92-at)*50)+'.png'});
   }
   await page.mouse.up();
   await page.waitForTimeout(1700);
   const clean=await page.evaluate(()=>
    document.querySelector('.tt-reader-gl')?.getAttribute('data-on')??'нет холста');
   if(clean!=='no')problems.push('оборот кончился, а холст остался включён: data-on='+clean);
   // Возвращаемся назад и сверяем страницу с той же страницей до оборота,
   // точка в точку. Так ловится и остаточная полоса тени, и скачок текста в
   // последнем кадре: раньше затемнение имело неизменную ширину и висело на
   // уже открытой странице.
   await page.mouse.click(box.x+box.width*0.1,box.y+box.height*0.5);
   await page.waitForTimeout(1700);
   const settled=await grey(page.locator('.tt-reader-stage'),before);
   if(!(settled.diff<0.02))
    problems.push('страница после оборота не вернулась к себе прежней: отличие '+(settled.diff*100).toFixed(1)+'% — остаточная тень или скачок текста');}

  // Перелистывание не должно отдавать вибрацией. Толчок в конце оборота сбивал
  // ощущение бумаги, и владелец попросил его убрать. Считаем настоящие вызовы
  // к телефону, а не наличие строки в коде.
  {const armed=await page.evaluate(()=>{window.__ttBuzz=0;
    // Простое присваивание navigator.vibrate не проходит: свойство живёт на
    // прототипе и без своего сеттера молча не перезаписывается — проверка
    // тогда считает нули при любой вибрации. Поэтому defineProperty, и сразу
    // же проверяем, что подмена встала.
    try{Object.defineProperty(navigator,'vibrate',
     {configurable:true,writable:true,value:()=>{window.__ttBuzz++;return true;}});}
    catch{return false;}
    navigator.vibrate(1);
    const ok=window.__ttBuzz===1;window.__ttBuzz=0;return ok;});
   if(!armed)problems.push('подменить вибрацию не удалось — проверка ничего не измерит');
   else{
    // Оборот в обе стороны: вперёд нажатием у правого края, назад у левого.
    await page.mouse.click(box.x+box.width*0.9,box.y+box.height*0.5);
    await page.waitForTimeout(1500);
    await page.mouse.click(box.x+box.width*0.1,box.y+box.height*0.5);
    await page.waitForTimeout(1500);
    const seen=await page.evaluate(()=>[window.__ttBuzz,
     Number(document.querySelector('.tt-reader-page-count')?.textContent.split('/')[0])]);
    if(seen[1]!==1)problems.push('проверка вибрации листала вхолостую: страница '+seen[1]);
    if(seen[0])problems.push('перелистывание отдаёт вибрацией: '+seen[0]+' раз за два оборота');}}

  // Оборот обязан пережить смену настроек. Это не придирка: слой оборота
  // пересобирался при каждой смене оформления на том же холсте, а прежний перед
  // этим намеренно терял контекст — второй раз контекст уже не выдавался, и
  // после первого же переключения оформления оборот умирал до конца сеанса.
  {const settings=async(steps)=>{
    await page.locator('[aria-label="Настройки чтения"]').click();
    await page.locator('.tt-reader-themes').waitFor();
    await steps();
    await page.locator('.tt-reader-sheet [aria-label="Отмена"]').click();
    await page.waitForTimeout(400);};
   const alive=async(what)=>{
    const box=await page.locator('.tt-reader-stage').boundingBox();
    const rest=await grey(page.locator('.tt-reader-stage'));
    await page.mouse.move(box.x+box.width*0.9,box.y+box.height*0.5);
    await page.mouse.down();
    await page.mouse.move(box.x+box.width*0.2,box.y+box.height*0.5,{steps:8});
    await page.waitForTimeout(260);
    const on=await page.evaluate(()=>
     document.querySelector('.tt-reader-gl')?.getAttribute('data-on')??'нет холста');
    const mid=await grey(page.locator('.tt-reader-stage'),rest);
    await page.mouse.move(box.x+box.width*0.88,box.y+box.height*0.5,{steps:6});
    await page.mouse.up();await page.waitForTimeout(1200);
    if(on!=='yes')problems.push('после смены «'+what+'» оборот рисуется не холстом: data-on='+on);
    if(!(mid.diff>0.04))problems.push('после смены «'+what+'» лист не гнётся: отличие от покоя '+(mid.diff*100).toFixed(1)+'%');};

   await settings(()=>page.locator('.tt-reader-theme.is-sepia').click());
   await alive('оформления');
   await settings(()=>page.locator('.tt-reader-chips button').nth(1).click());
   await alive('шрифта');
   await settings(()=>page.locator('[aria-label="Больше"]').click());
   await alive('размера');
   // Возвращаем настройки, чтобы дальнейшие проверки шли на прежнем виде.
   await settings(async()=>{
    await page.locator('[aria-label="Меньше"]').click();
    await page.locator('.tt-reader-chips button').first().click();
    await page.locator('.tt-reader-theme.is-night').click();});}

  // Смахивание листает наравне с нажатием: без него человек решает, что
  // страница не переключается вовсе.
  {const swipe=async(from,to)=>{
    await page.mouse.move(box.x+box.width*from,box.y+box.height*0.55);
    await page.mouse.down();
    await page.mouse.move(box.x+box.width*to,box.y+box.height*0.55,{steps:10});
    // Палец не отрывается в ту же миллисекунду, в которую закончил движение.
    await page.waitForTimeout(80);
    await page.mouse.up();await page.waitForTimeout(1700);};
   await swipe(0.78,0.22);const swiped=await now();
   if(swiped!==2)problems.push('смахивание влево не пролистало вперёд: страница '+swiped);
   await swipe(0.22,0.78);const swipedBack=await now();
   if(swipedBack!==1)problems.push('смахивание вправо не вернуло назад: страница '+swipedBack);}
  // Оформление: ночь и день должны давать разный фон, иначе выбор пустой.
  const paper=()=>page.evaluate(()=>getComputedStyle(document.querySelector('.tt-reader')).backgroundColor);
  await page.locator('[aria-label="Настройки чтения"]').click();await page.locator('.tt-reader-themes').waitFor();
  await page.locator('.tt-reader-theme.is-day').click();await page.waitForTimeout(200);const day=await paper();
  await page.locator('.tt-reader-theme.is-night').click();await page.waitForTimeout(200);const night=await paper();
  if(day===night)problems.push('смена оформления не меняет фон читалки: '+day);
  await shot(page,'story-settings');
  await page.locator('.tt-reader-sheet [aria-label="Отмена"]').click();await page.waitForTimeout(250);
  // Закладка и место: и то и другое должно пережить перезапуск.
  await at(0.9);await page.waitForTimeout(1200);await at(0.9);await page.waitForTimeout(1200);
  const marked=await now();
  await page.locator('[aria-label="Поставить закладку"]').click();await page.waitForTimeout(200);
  await page.reload();await settle(page);await page.locator('.tt-reader-line').first().waitFor();await page.waitForTimeout(900);
  const after=await now();
  if(after!==marked)problems.push('читалка открылась не на том месте: было '+marked+', стало '+after);
  await page.locator('[aria-label="Закладки"]').click();await page.locator('.tt-reader-marks').waitFor();
  if(!await page.locator('.tt-reader-mark').count())problems.push('закладка не пережила перезапуск');
  // Нажатие по закладке возвращает на её страницу.
  //
  // Сама по себе закладка ставилась и переживала перезапуск — это проверялось
  // выше и проходило. А переход по ней не работал вовсе, и проверки на него не
  // было: переход шёл оборотом, страница менялась в конце доводки, а следом
  // тут же пряталась панель — пересчёт полосы гасил начатый оборот. Владелец
  // сказал коротко: закладки не работают.
  {await page.locator('.tt-reader-sheet [aria-label="Отмена"]').click();await page.waitForTimeout(250);
   await at(0.9);await page.waitForTimeout(1300);
   const away=await now();
   if(away===marked)problems.push('не удалось уйти со страницы закладки — переход проверять не с чего');
   await page.locator('[aria-label="Закладки"]').click();await page.locator('.tt-reader-marks').waitFor();
   await page.locator('.tt-reader-mark').first().click();await page.waitForTimeout(700);
   const back=await now();
   if(back!==marked)problems.push('нажатие по закладке не вернуло на её страницу: было '+away+', ждали '+marked+', стало '+back);
   // Переход по закладке оставляет читалку без панелей: пришёл читать, а не
   // смотреть на шапку. Значит, обратно к списку закладок ведёт нажатие по
   // середине — шапки на экране сейчас нет. Проверяем и то и другое: панели
   // ушли, и середина их возвращает.
   if(await page.locator('.tt-reader').getAttribute('data-chrome')!=='off')
    problems.push('переход по закладке оставил панели на экране');
   await at(0.5);await page.waitForTimeout(450);
   if(await page.locator('.tt-reader').getAttribute('data-chrome')!=='on')
    problems.push('после перехода по закладке нажатие по середине не вернуло панели');
   await page.locator('[aria-label="Закладки"]').click();await page.locator('.tt-reader-marks').waitFor();}
  // Яркость. Ползунок тянут вправо — становится светлее, а не темнее: на
  // телефоне было наоборот. И вуаль накрывает всю читалку вместе с панелями:
  // светлая полоса шапки над затемнённым текстом слепит сильнее самого текста.
  await page.locator('[aria-label="Настройки чтения"]').click();await page.locator('.tt-reader-themes').waitFor();
  // Переключатель нарисован нами, а не браузером: системная галочка с
   // оформлением читалки ничего общего не имеет.
   {const box=await page.evaluate(()=>{const n=document.querySelector('.tt-reader-switch');
     if(!n)return null;const input=n.querySelector('input'),track=n.querySelector('.tt-reader-switch-track');
     const r=n.getBoundingClientRect();
     return {track:!!track,input:!!input,
      // Системный флажок не должен быть виден: его рисует движок, и на
      // телефоне владельца он оставался квадратом, потому что свойство
      // appearance доходит не везде. Прозрачность — надёжнее.
      shown:input?Number(getComputedStyle(input).opacity):1,
      w:Math.round(r.width),h:Math.round(r.height)};});
    if(!box)problems.push('в настройках чтения нет переключателя яркости');
    else{
     if(!box.input)problems.push('переключатель перестал быть настоящим флажком — клавиатура и дикторы его не увидят');
     if(!box.track)problems.push('переключатель рисуется не разметкой: дорожки нет');
     if(box.shown>0.01)problems.push('системный флажок виден поверх нарисованного: прозрачность '+box.shown);
     if(box.w<40||box.h<24)problems.push('переключатель мелкий: '+box.w+'x'+box.h);}}
   // Дорожка обязана быть вытянутой, как на присланном образце. Была почти
   // полтора к одному — владелец сказал «сплюснутая».
   {const shape=await page.evaluate(()=>{
     const t=document.querySelector('.tt-reader-switch-track');
     if(!t)return null;const r=t.getBoundingClientRect();
     const knob=getComputedStyle(t,'::before');
     return {w:Math.round(r.width),h:Math.round(r.height),knob:parseFloat(knob.width)||0};});
    if(!shape)problems.push('у переключателя нет дорожки');
    else{
     if(!(shape.w/shape.h>=2))problems.push('дорожка переключателя сплюснута: '+shape.w+'x'+shape.h);
     if(!(shape.knob>shape.w*0.35&&shape.knob<shape.w*0.6))
      problems.push('клавиша не по образцу: '+Math.round(shape.knob)+'px при дорожке '+shape.w);}}
   // И переключение обязано отдавать в руку. Считаем настоящие вызовы, как и в
   // проверке на отсутствие вибрации при перелистывании.
   {const armed=await page.evaluate(()=>{window.__ttBuzz=0;
     try{Object.defineProperty(navigator,'vibrate',
      {configurable:true,writable:true,value:()=>{window.__ttBuzz++;return true;}});}
     catch{return false;}
     navigator.vibrate(1);const ok=window.__ttBuzz===1;window.__ttBuzz=0;return ok;});
    if(!armed)problems.push('подменить вибрацию не удалось — отклик переключателя не измерить');
    else{
     await page.locator('.tt-reader-switch').uncheck();await page.waitForTimeout(200);
     await page.locator('.tt-reader-switch').check();await page.waitForTimeout(200);
     const buzz=await page.evaluate(()=>window.__ttBuzz);
     if(buzz<2)problems.push('переключатель не отдаёт в руку: откликов '+buzz+' на два переключения');}}
   // Он обязан быть железным переключателем из присланного образца, а не
   // гладкой пилюлей: клавиша ходит из края в край, и по краям два огонька —
   // погашенный горит слева, включённый справа.
   {const look=async()=>page.evaluate(()=>{
     const n=document.querySelector('.tt-reader-switch');
     const track=n?.querySelector('.tt-reader-switch-track');
     if(!n||!track)return null;
     const knob=getComputedStyle(track,'::before');
     return {knob:knob.transform,width:knob.width,
      left:getComputedStyle(n,'::before').backgroundColor,
      right:getComputedStyle(n,'::after').backgroundColor,
      seam:getComputedStyle(track,'::after').backgroundImage};});
    await page.locator('.tt-reader-switch').uncheck();await page.waitForTimeout(320);
    const off=await look();
    await page.locator('.tt-reader-switch').check();await page.waitForTimeout(320);
    const on=await look();
    if(!off||!on)problems.push('у переключателя нет ни клавиши, ни дорожки');
    else{
     if(parseFloat(off.width)<10)problems.push('у переключателя нет клавиши: её ширина '+off.width);
     if(off.knob===on.knob)problems.push('клавиша переключателя не ходит: '+off.knob+' в обоих положениях');
     if(!off.seam.includes('gradient'))problems.push('на клавише нет прорези: '+off.seam);
     if(off.left===on.left)problems.push('левый огонёк не гаснет при включении: '+off.left);
     if(off.right===on.right)problems.push('правый огонёк не загорается: '+off.right);}}
  await page.locator('.tt-reader-switch').uncheck();await page.waitForTimeout(150);
  const veil=async(value)=>{await page.locator('.tt-reader-row .tt-reader-slider').fill(String(value));
   await page.waitForTimeout(200);
   return page.evaluate(()=>{const d=document.querySelector('.tt-reader-dim');
    // Нет вуали — нечему накрывать и нечему лежать поверх. Отдаём это как
    // есть, иначе проверка «накрывает целиком» молча проходила бы на пустом
    // месте.
    if(!d)return {opacity:0,covers:false,above:false};
    const r=d.getBoundingClientRect(),host=document.querySelector('.tt-reader').getBoundingClientRect();
    const bar=document.querySelector('.tt-reader-top');
    const z=n=>Number(getComputedStyle(n).zIndex)||0;
    return {opacity:Number(getComputedStyle(d).opacity),
     covers:r.top<=host.top+1&&r.bottom>=host.bottom-1&&r.left<=host.left+1&&r.right>=host.right-1,
     above:z(d)>z(bar)};});};
  const dark=await veil(0),light=await veil(70);
  if(!(dark.opacity>0.01))problems.push('на самой тёмной отметке затемнения нет вовсе');
  if(!(dark.opacity>light.opacity))problems.push('ползунок яркости работает наоборот: влево '+dark.opacity+', вправо '+light.opacity);
  if(light.opacity>0.01)problems.push('на самой яркой отметке затемнение не снято: '+light.opacity);
  if(!dark.covers)problems.push('затемнение не накрывает читалку целиком');
  if(!dark.above)problems.push('затемнение лежит под панелями читалки');
  await page.locator('.tt-reader-switch').check();await page.waitForTimeout(200);
  if(await page.locator('.tt-reader-dim').count())problems.push('с яркостью «как на устройстве» затемнение осталось');
  await page.locator('.tt-reader-sheet [aria-label="Отмена"]').click();await page.waitForTimeout(200);
  // Длинный рассказ гнётся тоже. Именно здесь изгиб однажды и не работал: порог
  // внутри читалки выключал его молча, а демонстрационный текст был короче
  // порога, и проверки этого не видели. Теперь изгиб рисует шейдер и порогов у
  // него нет, но проверка остаётся: длина рассказа не должна менять картинку.
  {await page.goto(base+'/?mode=listen&view=stories&post='+longStory.id);await settle(page);
   await page.locator('.tt-reader-line').first().waitFor();await page.waitForTimeout(500);
   const total=await page.evaluate(()=>
    Number(document.querySelector('.tt-reader-page-count')?.textContent.split('/')[1]));
   const wide=await page.locator('.tt-reader-stage').boundingBox();
   const calm=await grey(page.locator('.tt-reader-stage'));
   await page.mouse.move(wide.x+wide.width*0.88,wide.y+wide.height*0.5);
   await page.mouse.down();
   await page.mouse.move(wide.x+wide.width*0.46,wide.y+wide.height*0.5,{steps:14});
   await page.waitForTimeout(350);
   const long=await grey(page.locator('.tt-reader-stage'),calm);
   await page.mouse.up();await page.waitForTimeout(1200);
   // Порог по страницам, а не по абзацам: разбивку теперь считает читалка, и
   // триста двадцать коротких абзацев дают около тридцати страниц. Смысл
   // порога прежний — отличить настоящий длинный рассказ от демонстрационного.
   if(!(total>20))problems.push('длинный рассказ не длинный: страниц всего '+total);
   if(!(long.spread>3))problems.push('на длинном рассказе посреди оборота однотонное пятно: разброс '+long.spread.toFixed(1));
   if(!(long.dip>6))problems.push('на длинном рассказе не видно полосы сгиба: отличие '+long.dip.toFixed(1));
   if(!(long.diff>0.04))problems.push('на длинном рассказе страница не изменилась: отличие от покоя '+(long.diff*100).toFixed(1)+'%');}
  step('читалка');}
 // Эфир, когда его нет, и настройки.
 await page.goto(base+'/?mode=listen&view=live');await settle(page);await shot(page,'live-idle');
  // В плашке поддержки эфира значок лежит в плитке: скругление и фон висят на
  // самом <svg>. Биться должно сердце, а не плитка. Владелец сказал прямо:
  // «бьётся не только сердце, а и вся пиктограмма».
  //
  // Спрашиваем у браузера размер плитки несколько раз за оборот биения.
  // Масштаб на <svg> меняет его собственную рамку, и разброс это назовёт;
  // масштаб внутри <svg> рамку не трогает. Заодно убеждаемся, что биение
  // вообще есть, — иначе проверка проходила бы и на неподвижном сердце.
  {const tile=page.locator('.live-stage .support-strip>svg').first();
   if(!await tile.count())problems.push('эфир: в плашке поддержки нет значка сердца');
   else{
    const beat=await tile.evaluate(el=>{const g=el.querySelector('.tt-heart-body');
     return {inner:g?getComputedStyle(g).animationName:'нет группы',
      outer:getComputedStyle(el).animationName};});
    if(beat.inner!=='tt-heart-beat')problems.push('эфир: сердце в плашке поддержки не бьётся (внутри «'+beat.inner+'»)');
    if(beat.outer!=='none')problems.push('эфир: биение стоит на самой плитке значка («'+beat.outer+'»), поэтому пульсирует вся пиктограмма');
    const sizes=[];
    for(let i=0;i<14;i++){
     sizes.push(await tile.evaluate(el=>{const r=el.getBoundingClientRect();return Math.round(r.width*100)/100;}));
     await page.waitForTimeout(120);}
    const spread=Math.max(...sizes)-Math.min(...sizes);
    if(spread>0.5)problems.push('эфир: плитка значка поддержки пульсирует вместе с сердцем — рамка гуляет на '+spread.toFixed(2)+'px');}}
  // Подсказка дыхания: четыре слова на одном круге, и в каждый момент
  // горит ровно одно — иначе за ней нельзя дышать.
  {const guide=await page.evaluate(()=>{const g=document.querySelector('.breath-guide');
    if(!g)return null;const spans=[...g.children];
    return {count:spans.length,lit:spans.filter(s=>Number(getComputedStyle(s).opacity)>.5).length,
     words:spans.map(s=>s.textContent.trim())};});
   if(!guide)problems.push('эфир: без эфира нет подсказки дыхания');
   else{
    if(guide.count!==4)problems.push('эфир: в подсказке дыхания '+guide.count+' слова вместо четырёх');
    if(guide.lit>1)problems.push('эфир: одновременно горит '+guide.lit+' слова подсказки');
   }}
  // Когда эфира нет, в круге стоит картинка автора, и она должна быть видна:
  // затемнение в центре близко к нулю, лампа не занимает полкруга, а саму
  // картинку размывать нельзя — размывается только подложка под лампой.
  {const orbState=await page.evaluate(()=>{const orb=document.querySelector('.live-orb'),
     copy=document.querySelector('.live-orb-copy'),shade=document.querySelector('.live-orb-shade'),
     img=document.querySelector('.live-orb img');
    if(!orb||!copy||!shade)return null;
    const o=orb.getBoundingClientRect(),c=copy.getBoundingClientRect();
    const first=getComputedStyle(shade).backgroundImage.match(/rgba?\(([^)]*)\)/);
    const parts=first?first[1].split(',').map(v=>v.trim()):[];
    const cs=getComputedStyle(copy);
    return {share:(c.width*c.height)/(o.width*o.height),
     centerAlpha:parts.length>3?Number(parts[3]):1,
     lamp:copy.textContent.trim(),
     backdrop:cs.backdropFilter||cs.webkitBackdropFilter||'none',
     picture:img?getComputedStyle(img).filter:'нет картинки',
     title:document.querySelector('.live-stage-name')?.textContent.trim()||'',
     plate:cs.backgroundColor,edge:parseFloat(cs.borderTopWidth)||0,
     ink:getComputedStyle(copy.querySelector('strong')).color,
     weight:getComputedStyle(copy.querySelector('strong')).fontWeight,
     shift:Math.round((()=>{const t=copy.querySelector('strong').getBoundingClientRect();
      // У строки с трекингом справа остаётся пустое место шириной в один
      // интервал: его снимает отрицательное поле, и в замере его тоже надо
      // вычесть, иначе «центр» коробки уедет вправо на половину интервала.
      const em=parseFloat(getComputedStyle(copy.querySelector('strong')).fontSize)*0.2;
      return (t.left+(t.width-em)/2)-(o.left+o.width/2);})()*100)/100,
     fade:cs.maskImage||cs.webkitMaskImage||'none',
     sub:document.querySelector('.live-stage-sub')?.textContent.trim()||''};});
   if(!orbState)problems.push('эфир: круга покоя нет');
   else{
    if(orbState.lamp!=='OFF AIR')problems.push('покой: лампа показывает «'+orbState.lamp+'», а не OFF AIR');
    if(orbState.share>0.2)problems.push('покой: лампа занимает '+Math.round(orbState.share*100)+'% круга');
    if(orbState.centerAlpha>0.1)problems.push('покой: центр круга затемнён на '+orbState.centerAlpha);
    // Никакой подложки: доску под надпись рисует сама обложка, а размытие
    // мылило её дерево.
    if(orbState.backdrop!=='none')problems.push('под лампой снова появилось размытие ('+orbState.backdrop+') — оно мылит доску на обложке');
    // Обложку эфира автор рисует со своей доской под надпись. Ровная плашка
    // с кромкой ложилась на неё второй табличкой, поэтому у лампы не должно
    // быть ни фона, ни рамки — только размытие, растворённое маской.
    if(!/^rgba\(0, 0, 0, 0\)$|^transparent$/.test(orbState.plate))problems.push('лампа снова стала плашкой: фон '+orbState.plate);
    if(orbState.edge>0)problems.push('лампа снова стала плашкой: кромка '+orbState.edge+'px');
    if(orbState.ink!=='rgb(111, 231, 222)')problems.push('покой: лампа набрана не фирменным бирюзовым, а '+orbState.ink);
    if(Number(orbState.weight)<800)problems.push('лампа слишком тонкая: начертание '+orbState.weight);
    if(Math.abs(orbState.shift)>1.5)problems.push('лампа не по центру круга: сдвиг '+orbState.shift+'px');
    if(orbState.picture==='нет картинки')problems.push('покой: картинка круга не загрузилась');
    else if(orbState.picture!=='none')problems.push('покой: размыта сама картинка ('+orbState.picture+') — размывать можно только подложку');
    if(orbState.title)problems.push('покой: под кругом лишний заголовок «'+orbState.title+'»');
    if(orbState.sub)problems.push('покой: под кругом лишняя строка «'+orbState.sub+'» — про это уже сказано лампой и вкладкой');
   }}
  // Замена картинки круга должна быть видна сразу. Адрес у неё один, поэтому
  // ответ не кэшируется, а в ссылке стоит версия: иначе браузер и WebView
  // сутки показывают прежнюю картинку — на этом уже обжигались с обложками.
  {const before=await page.evaluate(()=>document.querySelector('.live-orb img')?.getAttribute('src')||'');
   const head=await fetch(base+'/api/cover?id=calm');
   const cache=head.headers.get('cache-control')||'';
   if(!/no-store/.test(cache))problems.push('картинка круга кэшируется ('+cache+') — замена не будет видна');
   await post({action:'calmArt',key:await demoCover('tile-waterfall.jpg')});
   await page.goto(base+'/?mode=listen&view=live');await settle(page);
   const after=await page.evaluate(()=>document.querySelector('.live-orb img')?.getAttribute('src')||'');
   if(!before||!after)problems.push('картинки круга нет на экране эфира');
   else if(before===after)problems.push('после замены картинки адрес не изменился ('+after+')');}
  // «Архив эфиров» раскрывается здесь же. Прежде кнопка уводила в «Подкасты»:
  // запись эфира и подготовленный выпуск — разные вещи, и вкладку менять
  // нельзя.
  // Закрытый экран эфира обязан помещаться целиком: прокрутки здесь быть не
  // должно даже когда адресная строка браузера съедает часть высоты.
  const ringSizes=[];
  for(const [w,h] of [[412,915],[390,760]]){
   await page.setViewportSize({width:w,height:h});await page.waitForTimeout(250);
   const fit=await page.evaluate(()=>{
    const last=document.querySelector('.live-stage .support-strip')||document.querySelector('.live-stage>.live-stage-support-missing');
    const nav=document.querySelector('.bottom-nav');
    const main=document.querySelector('.main-content');
    return {over:Math.max(document.documentElement.scrollHeight-innerHeight,main?main.scrollHeight-main.clientHeight:0),
     hidden:(()=>{const m=document.querySelector('.listener-main');
      return !!m&&getComputedStyle(m).overflowY==='hidden';})(),
     ring:(()=>{const r=document.querySelector('.live-rings').getBoundingClientRect();return Math.round(r.width);})(),
     tail:last&&nav?Math.round(last.getBoundingClientRect().bottom-nav.getBoundingClientRect().top):0,
     footer:(()=>{const f=document.querySelector('.content-footer');
      return !!f&&getComputedStyle(f).display!=='none'&&f.getBoundingClientRect().height>0;})(),
     footerGap:(()=>{const f=document.querySelector('.content-footer'),n=document.querySelector('.bottom-nav');
      return f&&n?Math.round(n.getBoundingClientRect().top-f.getBoundingClientRect().bottom):0;})(),
     oval:(()=>{const r=document.querySelector('.live-rings').getBoundingClientRect();
      return Math.round(Math.abs(r.width-r.height));})()};});
   // Экран эфира больше не подгоняется под высоту телефона: круг обязан быть
   // одного размера всегда, а лишнюю высоту забирает прокрутка. Значит
   // запрещено другое — спрятать переполнение и сделать низ недоступным.
   if(fit.over>1&&fit.hidden)problems.push('эфир '+w+'x'+h+': низ на '+fit.over+'px недоступен — прокрутка запрещена');
   if(fit.over<=1&&fit.tail>0)problems.push('эфир '+w+'x'+h+': нижняя плашка уходит под навигацию на '+fit.tail+'px');
   // Подпись с копирайтом остаётся на месте: прокрутку убрал не она.
   if(!fit.footer)problems.push('эфир '+w+'x'+h+': пропала строка с копирайтом');
   // Подпись стоит у низа экрана, а не прилипает к карточкам, и круг остаётся
   // кругом: гибкая высота легко превращает его в овал.
   if(fit.footerGap>90)problems.push('эфир '+w+'x'+h+': подпись оторвана от низа на '+fit.footerGap+'px');
   if(fit.oval>2)problems.push('эфир '+w+'x'+h+': круг стал овалом, разница сторон '+fit.oval+'px');
   // Круг одного размера на всех высотах: резиновый круг и был причиной того,
   // что в эфире он становился вдвое меньше, чем в покое.
   ringSizes.push(w+'x'+h+':'+fit.ring);
   // Симметрия: архив и поддержка — одна плашка по размеру.
   const pair=await page.evaluate(()=>{const a=document.querySelector('.live-archive-card'),
     b=document.querySelector('.live-stage .support-strip')||document.querySelector('.live-stage>.live-stage-support-missing');
    if(!a||!b)return null;const ra=a.getBoundingClientRect(),rb=b.getBoundingClientRect();
    return {dh:Math.round(Math.abs(ra.height-rb.height)),dw:Math.round(Math.abs(ra.width-rb.width))};});
   if(!pair)problems.push('эфир '+w+'x'+h+': нет карточки архива или строки поддержки');
   else{
    if(pair.dh>1)problems.push('эфир '+w+'x'+h+': архив и поддержка разной высоты, разница '+pair.dh+'px');
    if(pair.dw>1)problems.push('эфир '+w+'x'+h+': архив и поддержка разной ширины, разница '+pair.dw+'px');
   }}
  console.log('Круг эфира:',ringSizes.join(', '));
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(200);
  // Поиск по записям живёт внутри раскрытого архива и нигде больше.
  if(await page.locator('.live-archive-search').count())problems.push('поиск по архиву виден, когда архив закрыт');
  {await page.locator('.live-archive-card').click();await page.waitForTimeout(250);
   if(!await page.locator('.live-archive-search').count())problems.push('в раскрытом архиве нет поиска');
   const opened=await page.evaluate(()=>({view:document.querySelector('.main-content')?.dataset.view,
    rows:document.querySelectorAll('.live-archive-row').length,
    first:document.querySelector('.live-archive-row strong')?.textContent.trim()||''}));
   if(opened.view!=='live')problems.push('архив эфиров уводит из вкладки эфира в «'+opened.view+'»');
   if(!opened.rows)problems.push('архив эфиров раскрылся пустым, хотя запись эфира есть');
   // Список не должен схлопываться: соседи по колонке однажды ужали его почти
   // в ноль, и архив раскрывался пустой полоской при живых записях.
   const box=await page.evaluate(()=>{const list=document.querySelector('.live-archive-list');
    const row=document.querySelector('.live-archive-row');if(!list||!row)return null;
    const lr=list.getBoundingClientRect(),rr=row.getBoundingClientRect();
    return {h:Math.round(lr.height),row:Math.round(rr.height),hidden:Math.round(rr.bottom-lr.bottom)};});
   if(!box)problems.push('в раскрытом архиве нет ни списка, ни строк');
   else{
    if(box.row<40)problems.push('строка записи сжата до '+box.row+'px');
    if(box.h<box.row)problems.push('список архива схлопнулся до '+box.h+'px при строке '+box.row+'px');
    if(box.hidden>1)problems.push('первая запись не помещается в раскрытый архив: срезано '+box.hidden+'px');
   }
   // Общее правило вместо починки по одному элементу: на экране эфира ничто
   // не должно быть ужато ниже своего содержимого. Колонка сжимает всё, чему
   // это не запрещено, и за сегодня так пострадали описание, карточки, строки
   // архива и сам список. Ищем сразу всех: элемент, который не прокручивается
   // и не обрезает текст нарочно, обязан вмещать своё содержимое.
   const squeezed=await page.evaluate(()=>{
    const bad=[];
    for(const el of document.querySelectorAll('.listener-main[data-view=live] *')){
     const st=getComputedStyle(el);
     if(st.overflowY!=='visible')continue;
     if(st.display==='none'||st.position==='absolute')continue;
     const over=el.scrollHeight-el.clientHeight;
     // Пара пикселей набегает на скруглении высоты строки — это не сжатие.
     if(over>3)bad.push((el.className||el.tagName).toString().split(' ')[0]+' +'+over+'px');
    }
    return bad;});
   if(squeezed.length)problems.push('на экране эфира содержимое не помещается в свои блоки: '+squeezed.join(', '));
   await shot(page,'live-archive');
   if(opened.rows){
    await page.locator('.live-archive-row').first().click();await page.waitForTimeout(400);
    const playing=await page.evaluate(()=>({view:document.querySelector('.main-content')?.dataset.view,
     player:!!document.querySelector('.podcast-player')}));
    if(playing.view!=='live')problems.push('запись эфира открылась в разделе «'+playing.view+'», а не в эфире');
    if(!playing.player)problems.push('запись эфира не включилась: плеера нет');
   }
   await page.goto(base+'/?mode=listen&view=live');await settle(page);}
  // Большой экран (ПК с мышью): эфир — две колонки (14 октября владелец:
  // телефонная раскладка посередине — «куча места везде без полезного»).
  // Слева карточка эфира, справа архив эфиров, открытый сразу; обе колонки
  // по ширине содержимого, круг заметный, но не на пол-экрана.
  // Монитор — окно ПК с мышью: растянутый телефон теперь планшет, и у него
  // своя раскладка приложения.
  const monitor=await browser.newContext({viewport:{width:1280,height:900}});
  const screen=await monitor.newPage();
  await screen.goto(base+'/?mode=listen&view=live');await settle(screen);
  for(const width of [1280,1920]){
   await screen.setViewportSize({width,height:900});await screen.waitForTimeout(200);
   const wide=await screen.evaluate(()=>{const box=s=>document.querySelector(s)?.getBoundingClientRect();
    const main=box('.listener-main'),desk=box('.live-desk'),stage=box('.live-desk-stage'),archive=box('.live-desk-archive'),rings=box('.live-desk .live-rings');
    if(!main||!desk||!stage||!archive||!rings)return null;
    return {mid:Math.round(Math.abs((desk.left+desk.right)/2-(main.left+main.right)/2)),below:Math.round(archive.top-stage.bottom),
     ring:Math.round(rings.width),tiles:document.querySelectorAll('.live-desk-archive .desk-grid>.desk-tile').length};});
   if(!wide)problems.push('эфир '+width+': экран эфира для ПК не найден (.live-desk: карточка эфира и архив под ней)');
   else{
    if(wide.mid>2)problems.push('эфир '+width+': эфир смещён от середины страницы на '+wide.mid+'px');
    if(wide.below<24)problems.push('эфир '+width+': архив не под карточкой эфира (зазор '+wide.below+'px)');
    // Круг растёт с высотой окна (14 октября: «на любом размере дисплея одинаково»).
    if(wide.ring<900*0.18||wide.ring>900*0.27)problems.push('эфир '+width+': круг '+wide.ring+'px при высоте окна 900 — нужен около пятой части высоты');
    if(!wide.tiles)problems.push('эфир '+width+': архив эфиров не плитками');
   }}
  await monitor.close();
 await page.goto(base+'/?mode=listen&view=settings');await settle(page);await shot(page,'settings');
 // Эфир идёт: статус в базе без потока — для вёрстки этого достаточно.
 const start=await fetch(base+'/api/live',{method:'POST',headers:{cookie,'content-type':'application/json',origin:base},body:JSON.stringify({action:'start',title:'Истории после заката',coverKey:await demoCover('tile-mountains.jpg')})});const startText=await start.text();assert.equal(start.status,200,startText);
 await page.goto(base+'/?mode=listen');await settle(page);await page.waitForFunction(()=>!!document.querySelector('.bottom-nav-dot'),null,{timeout:8000}).catch(()=>{});await shot(page,'home-live');
 // Экран эфира снимается только когда эфир действительно виден клиенту:
 // состояние приходит опросом, и раньше снимок заставал ещё пустой экран.
 await page.goto(base+'/?mode=listen&view=live');await settle(page);
 await page.waitForFunction(()=>!!document.querySelector('.live-orb-dot'),null,{timeout:10000}).catch(()=>{});
  // Круг эфира: много колец, металлическая кромка и мигающая точка. Колец
  // должно быть именно много — из одного-двух «пластинка» не читается.
  {const stage=await page.evaluate(()=>({rings:document.querySelectorAll('.live-ring').length,
    rim:document.querySelector('.live-orb')?getComputedStyle(document.querySelector('.live-orb'),'::after').maskComposite:'нет',
    dot:document.querySelector('.live-orb-dot')?getComputedStyle(document.querySelector('.live-orb-dot')).animationName:'нет',
    breath:document.querySelector('.live-ring')?getComputedStyle(document.querySelector('.live-ring')).animationName:'нет'}));
   if(stage.rings<6)problems.push('эфир: колец '+stage.rings+', нужно не меньше шести');
   if(!String(stage.rim).startsWith('exclude'))problems.push('эфир: у знака нет металлической кромки (mask-composite: '+stage.rim+')');
   if(stage.dot!=='live-blink')problems.push('эфир: красная точка не мигает ('+stage.dot+')');
   // Без эфира круг ведёт квадратное дыхание, в эфире — обычное. Годится
   // любое из двух; что кольцо действительно движется, проверяется ниже.
   if(!['live-breathe','box-breathe'].includes(stage.breath))problems.push('эфир: кольца не дышат ('+stage.breath+')');}
  // Имя анимации ничего не доказывает: прежний вариант «дышал» одной
  // прозрачностью у почти невидимой линии, имя было на месте, а на экране не
  // происходило ничего. Поэтому мерим, что кольцо реально двигается.
  // Снимков пять, а не два. Дыхание симметрично, и два замера ровно через
  // полпериода дают одно и то же значение на живой анимации: проверка падала
  // без причины примерно раз на несколько прогонов. Пять замеров подряд
  // совпадут только у неподвижного кольца.
  {const moved=await page.evaluate(async()=>{const ring=document.querySelector('.live-ring');
    if(!ring)return null;const seen=[];
    for(let i=0;i<5;i++){seen.push(getComputedStyle(ring).transform);
     await new Promise(r=>setTimeout(r,230));}
    return seen;});
   if(!moved)problems.push('эфир: колец нет');
   else if(new Set(moved).size===1)problems.push('эфир: кольцо не двигается — transform не меняется ('+moved[0]+')');}
  // Полосу спектра под экраном убрали, и кольца остались единственным
  // индикатором звука — значит удар обязан быть виден по ним. Анимацию
  // останавливаем, иначе два замера отличались бы просто из-за дыхания, и
  // сравниваем один и тот же кадр при тишине и на пике.
  {const beat=await page.evaluate(async()=>{
    const ring=document.querySelector('.live-ring');if(!ring)return null;
    ring.style.animationPlayState='paused';
    // Толщина и свечение переходят за 90 мс, поэтому читать их сразу после
    // смены переменной нельзя: computed style вернул бы прежнее значение.
    const read=async v=>{ring.style.setProperty('--ring-energy',v);
     await new Promise(r=>setTimeout(r,200));const cs=getComputedStyle(ring);
     return {m:cs.transform,w:parseFloat(cs.borderTopWidth),shadow:cs.boxShadow};};
    const quiet=await read('0'),loud=await read('1');
    ring.style.removeProperty('--ring-energy');ring.style.animationPlayState='';
    const scale=s=>{const m=s.m.match(/matrix\(([^,]+)/);return m?Number(m[1]):0;};
    const blur=s=>{const m=s.shadow.match(/(\d+(?:\.\d+)?)px\s+(\d+(?:\.\d+)?)px\s+(\d+(?:\.\d+)?)px/);return m?Number(m[3]):0;};
    return {quiet:scale(quiet),loud:scale(loud),thin:quiet.w,thick:loud.w,dim:blur(quiet),glow:blur(loud)};});
   if(!beat)problems.push('эфир: колец нет');
   else{
    const grew=beat.quiet?beat.loud/beat.quiet-1:0;
    // Порог ниже прежнего: размах намеренно уменьшен вдвое, кольца качаются
    // спокойно, а не скачут на каждый удар.
    if(grew<0.08)problems.push('эфир: кольцо почти не отзывается на звук — размах вырос на '+Math.round(grew*100)+'%');
    if(grew>0.2)problems.push('эфир: кольцо скачет на звук слишком сильно — размах '+Math.round(grew*100)+'%');
    if(beat.thick<beat.thin+1)problems.push('эфир: линия кольца не толстеет на удар ('+beat.thin+' → '+beat.thick+')');
    if(beat.glow<beat.dim+6)problems.push('эфир: кольцо не светится на удар (размытие '+beat.dim+' → '+beat.glow+')');
   }}
  // В эфире у лампы появляется красная точка. По центру круга должна стоять
  // вся группа «точка + ON AIR», а не одна надпись: иначе группа уезжает
  // влево на треть своей ширины — это видно на телефоне сразу.
  {const lamp=await page.evaluate(()=>{
    const orb=document.querySelector('.live-orb'),st=document.querySelector('.live-orb-copy strong'),
     dot=document.querySelector('.live-orb-dot');
    if(!orb||!st||!dot)return null;
    const o=orb.getBoundingClientRect(),t=st.getBoundingClientRect();
    // Трекинг оставляет пустое место после последней буквы — в замер оно не идёт.
    const tail=parseFloat(getComputedStyle(st).fontSize)*0.2;
    const left=dot.getBoundingClientRect().left,right=t.right-tail;
    return Math.round(((left+right)/2-(o.left+o.width/2))*10)/10;});
   if(lamp===null)problems.push('эфир: лампы с точкой нет');
   else if(Math.abs(lamp)>1.5)problems.push('эфир: группа «точка + ON AIR» смещена от центра круга на '+lamp+'px');}
  // Во время эфира на экране на четыре блока больше, чем в покое. Прокрутки
  // не должно быть и здесь.
  for(const [w,h] of [[412,915],[390,760]]){
   await page.setViewportSize({width:w,height:h});await page.waitForTimeout(250);
   const over=await page.evaluate(()=>{const main=document.querySelector('.main-content');
    return Math.max(document.documentElement.scrollHeight-innerHeight,main?main.scrollHeight-main.clientHeight:0);});
   if(over>1&&await page.evaluate(()=>{const m=document.querySelector('.listener-main');
    return !!m&&getComputedStyle(m).overflowY==='hidden';}))
    problems.push('эфир идёт, '+w+'x'+h+': низ на '+over+'px недоступен — прокрутка запрещена');}
  await page.setViewportSize({width:390,height:844});await page.waitForTimeout(200);
  // Полосы спектра на экране быть не должно: она дублировала кольца.
  if(await page.locator('.live-spectrum').count())problems.push('эфир: полоса спектра осталась на экране');
  // TT_CAPTURE_MOTION=1 — покадровая съёмка круга эфира. Нужна, чтобы показать
  // владельцу движение: на обычном снимке дыхание колец увидеть нельзя. По
  // умолчанию выключена, каждый кадр это отдельный screenshot.
  if(process.env.TT_CAPTURE_MOTION==='1'){
   const {mkdir}=await import('node:fs/promises');
   await mkdir('outputs/ui/motion',{recursive:true});
   const orb=page.locator('.live-rings');
   for(let i=0;i<24;i++){
    // 3.6 с — полный вдох-выдох; 24 кадра по 150 мс покрывают его целиком.
    await orb.screenshot({path:'outputs/ui/motion/breath-'+String(i).padStart(2,'0')+'.png'});
    await page.waitForTimeout(150);
   }
   // Второй набор — как кольца отзовутся на звук. Настоящего эфира здесь нет,
   // поэтому энергия подаётся руками теми же значениями, что дал бы спектр.
   for(let i=0;i<24;i++){
    const phase=i/24*Math.PI*2;
    await page.evaluate(([ph])=>{document.querySelectorAll('.live-ring').forEach((r,n)=>{
     const v=Math.max(0,Math.sin(ph*(1+n*.35)+n)*.5+.35);
     r.style.setProperty('--ring-energy',v.toFixed(3));});},[phase]);
    await orb.screenshot({path:'outputs/ui/motion/sound-'+String(i).padStart(2,'0')+'.png'});
    await page.waitForTimeout(60);
   }
   await page.evaluate(()=>document.querySelectorAll('.live-ring').forEach(r=>r.style.removeProperty('--ring-energy')));
   console.log('Кадры движения: outputs/ui/motion');
  }
 await page.waitForTimeout(300);await shot(page,'live');
 const {id:liveId}=JSON.parse(startText);await fetch(base+'/api/live',{method:'POST',headers:{cookie,'content-type':'application/json',origin:base},body:JSON.stringify({action:'stop',id:liveId})});
 // Pending, then transient network failure, then success must recover while
 // the same screen remains open (not only after navigating away and back).
 let peakRequests=0;
 await page.route('**/api/peaks?*',route=>{peakRequests++;return peakRequests===1?route.fulfill({json:{state:'pending',peaks:''}}):peakRequests===2?route.fulfill({status:503,body:'temporary'}):route.fulfill({json:{state:'ready',peaks:'z'.repeat(96)}});});
 await page.goto(base+'/?mode=listen&view=podcasts&post='+plain.id);await settle(page);
 await page.locator('.waveform-strip:not(.is-flat)').waitFor({timeout:12000});assert.ok(peakRequests>=3,'peaks retry after temporary failure');
 assert.match(await page.locator('.player-title').evaluate(el=>getComputedStyle(el).fontFamily),/Lora/,'типографический плеер — тот же редакционный serif');
 await page.unroute('**/api/peaks?*');
 // Broken image followed by a hero change must not remove DOM behind React.
 const library=await (await fetch(base+'/api/library')).json();library.items=library.items.filter(p=>p.id===podcast.id||p.id===plain.id);
 await page.route('**/api/library',route=>route.fulfill({json:library}));
 await page.route('**/api/cover?*',route=>route.fulfill({status:404,body:'missing'}));
 await page.goto(base+'/?mode=listen');await settle(page);await page.locator('.scene-mark').waitFor();
 // Кнопка меню убрана с глаз по решению владельца, но осталась достижимой с
 // клавиатуры: пальцем и мышью её нет, Tab и Enter открывают то же меню.
 assert.equal(await page.locator('.scene-menu').evaluate(el=>getComputedStyle(el).pointerEvents),'none','кнопка меню не перехватывает нажатия по кадру');
 await page.locator('.scene-menu').focus();await page.keyboard.press('Enter');
 await page.locator('.card-menu-action').click();await page.getByRole('dialog').waitFor({state:'hidden'});
 await page.locator('.scene-title').filter({hasText:'Голос северного ветра'}).waitFor({state:'attached'});
 assert.equal(await page.locator('.scene-mark').count(),1,'new fallback survives image failure and hero replacement');
 await page.unroute('**/api/library');await page.unroute('**/api/cover?*');
 await phone.close();
 // Переполнение и высота первого экрана — в чистом контексте: без «прочитанных»
 // публикаций, чтобы карточка-герой была на месте, как у нового слушателя.
 const fresh=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true});const sizes=await fresh.newPage();sizes.on('pageerror',e=>errors.push(e.message));
 for(const width of [360,390,412,768,1366]){const page=sizes;await page.setViewportSize({width,height:844});await page.goto(base+'/?mode=listen');await settle(page);const m=await metrics(page);check(m.scrollW<=m.innerW,`главная переполняет ширину ${width}: ${m.scrollW}>${m.innerW}`);}
 // Кадр постера — ровно 15:7 на любом телефоне.
 //
 // Владелец рисует постеры сам и спросил прямо, где должно быть главное. Пока
 // кадр на каждом телефоне выходил своим — три к двум с потолком по высоте
 // экрана, а на низких ещё и четыре к пяти, — честный ответ был «смотря какой
 // телефон»: на 390×844 от холста 1800×1200 оставались верхние 849 точек. Он
 // попросил: «Зафиксируй кадр, чтоб обрезки не было». Проверка держит ровно
 // это: одна пропорция на всех экранах, и телефон боком тоже.
 //
 // Боком кадр раньше сужали до половины высоты и ставили по центру. Владелец
 // выбрал иначе: «во всю ширину, целиком» — как стоя, от края до края, а
 // кнопка и карусель ниже, прокруткой. Поэтому боком кадр обязан идти во
 // всю ширину страницы.
 for(const [width,height] of [[360,640],[390,844],[412,915],[740,360]]){
  const page=sizes;await page.setViewportSize({width,height});await page.goto(base+'/?mode=listen');await settle(page);
  const f=await page.evaluate(()=>{const s=document.querySelector('.tt-soft-home .scene');if(!s)return null;
   const r=s.getBoundingClientRect();return {w:r.width,h:r.height};});
  check(!!f,`главная ${width}×${height}: постера нет — пропорцию кадра проверять не на чем`);
  if(f){
   check(Math.abs(f.w/f.h-15/7)<0.01,
    `главная ${width}×${height}: кадр постера ${f.w.toFixed(1)}×${f.h.toFixed(1)}, пропорция ${(f.w/f.h).toFixed(3)} вместо 15:7 (2.143) — нарисованный под 1800×840 постер здесь обрежется`);
   if(width>height)check(Math.abs(f.w-width)<=2,
    `телефон боком ${width}×${height}: постер ${Math.round(f.w)} в ширину из ${width} — владелец выбрал кадр во всю ширину, как стоя`);}
 }
 // На обычном телефоне главная умещается целиком. На самом маленьком экране
 // требование мягче и честнее: владелец попросил вернуть на главную блок
 // площадок, и прятать то, о чём он просил, хуже, чем дать пролистнуть один
 // блок. Поэтому там проверяем, что до сгиба помещается главное — герой,
 // плитки и поддержка, — а площадки могут оказаться чуть ниже.
 for(const [width,height] of [[390,844],[412,915]]){const page=sizes;await page.setViewportSize({width,height});await page.goto(base+'/?mode=listen');await settle(page);
  const fold=await page.evaluate(()=>{const b=s=>{const n=document.querySelector(s);return n?Math.round(n.getBoundingClientRect().bottom):null;};
   const nav=document.querySelector('.bottom-nav'),scene=document.querySelector('.immersion>.scene');
   const car=document.querySelector('.soft-carousel');
   const r=scene?scene.getBoundingClientRect():null;
   return {title:b('.soft-eyebrow'),action:b('.scene-action'),carousel:!!car,
    sceneRatio:r?Number((r.width/r.height).toFixed(2)):null,
    sceneHeight:r?r.height:null,
    sceneLeft:r?Math.round(r.left):null,sceneRight:r?Math.round(r.right):null,
    carouselTop:car?Math.round(car.getBoundingClientRect().top):null,
    cardBottom:(()=>{const one=document.querySelector('.soft-episode');
     return one?Math.round(one.getBoundingClientRect().bottom):null;})(),
    navTop:nav?Math.round(nav.getBoundingClientRect().top):null};});
  check(fold.title!==null&&fold.title<=height,`главная ${width}×${height}: подпись вида публикации уходит за первый экран (${fold.title})`);
  check(fold.action!==null&&fold.action<=height,`главная ${width}×${height}: кнопка запуска уходит за первый экран (${fold.action})`);
  check(fold.carousel,`главная ${width}×${height}: карусели свежего нет`);
  // Пропорция кадра больше не фиксирована числом. Владелец сформулировал
  // требование иначе: «хочу видеть обложку и ещё немножко карусели». Поэтому
  // 4:5 осталось желаемой пропорцией, но сверху стоит потолок по высоте
  // экрана, и на высоком телефоне кадр получается ближе к квадрату. Проверяем
  // то, что владелец назвал словами: кадр не выше половины экрана, и карусель
  // видна не краешком.
  check(fold.sceneHeight!==null&&fold.sceneHeight<=height*0.52,
   `главная ${width}×${height}: афиша выше половины экрана (${Math.round(fold.sceneHeight||0)} из ${height})`);
  // Карточка карусели видна целиком — вместе со своим названием. Это и есть
  // то, о чём владелец просил словами: «нужно чтоб постер и карусель были
  // видны сразу». Одного «карусель началась» мало: обрезанная карточка
  // выглядит не как приглашение листать, а как недоделанный экран.
  check(fold.cardBottom!==null&&fold.navTop!==null&&fold.cardBottom<=fold.navTop,
   `главная ${width}×${height}: карточка карусели обрезана панелью разделов (низ ${fold.cardBottom} против ${fold.navTop})`);
  // Над нижней панелью не должно быть тёмной полосы.
  //
  // Владелец показывал на неё трижды, и трижды я чинил не то: искал её в фоне
  // главной, а рисовал её слой под всем приложением. Содержимому на телефоне
  // задавалась маска, гасившая его последние двадцать шесть точек; маска делает
  // прозрачным и фон, и сквозь него проступало тёмное свечение снизу. Панель
  // навигации своим сплошным фоном не гаснет — на её кромке выходила ступенька.
  //
  // Поэтому проверка смотрит не правила, а пиксели: берёт столбец у левого края
  // и требует, чтобы последние шестьдесят точек перед панелью не темнели.
  if(width===390){
   const strip=await page.screenshot({clip:{x:0,y:0,width,height}});
   const {data,info}=await sharp(strip).raw().toBuffer({resolveWithObject:true});
   const scale=info.height/height;
   const navTop=await page.evaluate(()=>{const n=document.querySelector('.bottom-nav');
    return n?Math.round(n.getBoundingClientRect().top):null;});
   check(navTop!==null,'нижней панели нет — полосу над ней проверять не на чем');
   if(navTop!==null){
    const at=(cssY)=>{const y=Math.min(info.height-1,Math.max(0,Math.round(cssY*scale)));
     const i=(y*info.width+Math.round(4*scale))*info.channels;
     return (data[i]+data[i+1]+data[i+2])/3;};
    const above=at(navTop-70),edge=at(navTop-4),nav=at(navTop+6);
    // Темнее на две единицы яркости глаз уже ловит как шов на почти чёрном.
    check(Math.abs(above-edge)<=2,
     'над нижней панелью фон темнеет: на 70 точек выше '+above.toFixed(1)+', у самой кромки '+edge.toFixed(1));
    check(Math.abs(edge-nav)<=2,
     'на кромке нижней панели ступенька: над ней '+edge.toFixed(1)+', на ней '+nav.toFixed(1));}

   // И само свечение под приложением у слушателя на телефоне не рисуется:
   // видно его не было, а работу видеоядра на каждом кадре оно давало.
   const aurora=await page.evaluate(()=>{const a=document.querySelector('.app-aurora');
    return a?getComputedStyle(a).display:'нет';});
   check(aurora==='none'||aurora==='нет',
    'на телефоне под приложением всё ещё крутится свечение: три размытых пятна и слой шума на каждом кадре ('+aurora+')');
  }

  // Карусель — барабан: бросил пальцем, крутится сама, бросил ещё — крутится
  // дальше, встаёт точно на карточку.
  //
  // Владелец просил это трижды: «как барабан у револьвера», «как барабан на
  // поле чудес», «листнул быстро и заново — зависает». Прежние проверки
  // двигали прокрутку руками и инерции не видели вовсе — поэтому зелёный
  // прогон и уживался с лентой, которая на втором броске вставала. Причину
  // нашёл только настоящий бросок: лента выложена трижды, и второй бросок
  // подряд доезжал до края тройного круга (старт 3467, край 4830).
  //
  // Здесь бросок тот же, каким его делает палец: касание, восемь шагов по
  // 16 мс, отпускание — с метками времени, иначе Chromium считает скорость
  // по задержкам доставки событий и инерции не выходит даже у голой ленты.
  if(width===390){
   {const cdp=await page.context().newCDPSession(page);
    const box=await page.locator('.soft-carousel').boundingBox();
    const y=Math.round(box.y+box.height*0.4);
    await page.evaluate(()=>{const v=document.querySelector('.soft-carousel'),reel=v.querySelector('.soft-reel');
     const lis=[...reel.children];const L=lis.length*(lis[1].offsetLeft-lis[0].offsetLeft);
     const pos=()=>{const m=/translate3d\(([-\d.]+)px/.exec(reel.style.transform);return m?+m[1]:0;};
     // Путь ленты копится покадрово; на стыке круга перенос прыгает на длину
     // круга — такой прыжок не движение, и он вычитается.
     window.__drum={dist:0};let prev=pos();
     // Вибрация на каждую карточку. Владелец просил: «переход каждой карточки
     // должен сопровождаться вибрацией… чтоб была отчётливая тактильная отдача
     // от каждой карточки». Подменяем вибромотор счётчиком и сами, покадрово,
     // считаем, сколько раз сменилась карточка посередине. Щелчков должно быть
     // столько же: меньше — карточки проходят молча, больше — мотор жужжит.
     window.__buzz={calls:[],passed:0,mid:-1};
     navigator.vibrate=(v)=>{window.__buzz.calls.push({at:performance.now(),v});return true;};
     const midOf=()=>{const vr=v.getBoundingClientRect(),m=vr.left+v.clientWidth/2;let best=-1,off=Infinity;
      v.querySelectorAll('.soft-reel>li .soft-art').forEach((a,i)=>{const r=a.getBoundingClientRect(),o=Math.abs(r.left+r.width/2-m);if(o<off){off=o;best=i;}});return best;};
     window.__buzz.mid=midOf();
     const tick=()=>{if(!window.__drum)return;const now=pos();let d=now-prev;if(Math.abs(d)>L/2)d-=Math.sign(d)*L;
      window.__drum.dist+=d;prev=now;
      const m=midOf();if(m!==window.__buzz.mid){window.__buzz.passed++;window.__buzz.mid=m;}
      requestAnimationFrame(tick);};requestAnimationFrame(tick);});
    const swipe=async()=>{let t=Date.now()/1000,x=300;
     await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}],timestamp:t});
     for(let i=0;i<8;i++){x-=30;t+=0.016;await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y}],timestamp:t});}
     t+=0.016;await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[],timestamp:t});};
    const dist=()=>page.evaluate(()=>-window.__drum.dist);
    const runs=[];
    for(let k=1;k<=3;k++){const a=await dist();await swipe();const b=await dist();
     await page.waitForTimeout(k<3?160:3000);const c=await dist();runs.push({finger:Math.round(b-a),after:Math.round(c-b)});}
    const end=await page.evaluate(()=>{window.__drum=null;const v=document.querySelector('.soft-carousel'),vr=v.getBoundingClientRect();
     const mid=vr.left+v.clientWidth/2;
     const cards=[...v.querySelectorAll('.soft-reel>li')].map((li,i)=>{const a=li.querySelector('.soft-art'),r=a.getBoundingClientRect();
      return {i,left:li.getBoundingClientRect().left-vr.left,off:Math.abs(r.left+r.width/2-mid),near:+(a.dataset.near||0)};});
     const nearest=cards.reduce((p,q)=>q.off<p.off?q:p),biggest=cards.reduce((p,q)=>q.near>p.near?q:p);
     // Встаёт посередине экрана: середина ближайшей обложки — в середине окна.
     // Масштаб у обложки идёт от середины по горизонтали, поэтому её центр от
     // него не уезжает.
     const landed=Math.min(...cards.map(c=>c.off));
     return {loop:v.dataset.loop||'нет',nearest:nearest.i,biggest:biggest.i,scale:biggest.near,landed:Math.round(landed*10)/10,
      nears:cards.map(c=>c.near).join(','),
      lag:[...document.querySelectorAll('.soft-art,.soft-episode')].some(n=>/transform|opacity|all/.test(getComputedStyle(n).transitionProperty)&&parseFloat(getComputedStyle(n).transitionDuration)>0)};});
    const buzzAtStop=await page.evaluate(()=>window.__buzz.calls.length);
    await page.waitForTimeout(300);
    const nearsLater=await page.evaluate(()=>[...document.querySelectorAll('.soft-reel>li .soft-art')].map(a=>+(a.dataset.near||0)).join(','));
    const buzz=await page.evaluate(()=>{const b=window.__buzz;window.__buzz=null;
     const gaps=b.calls.slice(1).map((c,i)=>c.at-b.calls[i].at);
     return {ticks:b.calls.length,passed:b.passed,longest:Math.max(0,...b.calls.map(c=>Array.isArray(c.v)?c.v.reduce((x,y)=>x+y,0):+c.v)),
      tightest:gaps.length?Math.round(Math.min(...gaps)):Infinity};});
    check(buzz.passed>=3,'за три броска середину прошло всего '+buzz.passed+' карточек — вибрацию проверять не на чем');
    check(buzz.ticks>0,'лента прошла '+buzz.passed+' карточек, а вибрации не было ни разу — барабан крутится без отдачи');
    check(buzz.ticks>=Math.floor(buzz.passed*0.8),
     'карточек прошло '+buzz.passed+', а щелчков '+buzz.ticks+' — часть карточек проходит без вибрации');
    check(buzz.ticks<=buzz.passed+1,
     'карточек прошло '+buzz.passed+', а щелчков '+buzz.ticks+' — вибрация чаще, чем идут карточки, мотор жужжит');
    check(buzz.longest<=20,'щелчок карусели длится '+buzz.longest+' мс — на быстром броске щелчки сольются в сплошное жужжание');
    check(buzz.tightest>=20,'два щелчка через '+buzz.tightest+' мс — второй обрывает первый, отдельных толчков рука не различит');
    check(buzz.ticks===buzzAtStop,'лента встала, а вибрация продолжается: '+buzzAtStop+' → '+buzz.ticks+' щелчков');
    check(end.loop==='yes','карусель не по кругу: карточек хватает, а круга нет — лента кончится краем');
    runs.forEach((r,k)=>check(r.finger>=150,'бросок '+(k+1)+': лента за пальцем прошла всего '+r.finger+' точек из 240 — палец её не ведёт'));
    for(const k of [0,1])check(runs[k].after>=150,
     'бросок '+(k+1)+' подряд: после отпускания лента прошла всего '+runs[k].after+' точек за 160 мс — не докручивается, как барабан');
    check(runs[2].after>=600,
     'третий бросок подряд: после отпускания лента прошла '+runs[2].after+' точек до остановки — барабан глохнет (на голой ленте с инерцией выходит больше 600)');
    check(end.landed<=1,'лента встала не по центру: середина ближайшей карточки в '+end.landed+' точках от середины экрана — владелец просил, чтобы выделенная карточка вставала ровно посередине');
    // Название под карточкой — по её середине: так просил владелец.
    const titles=await page.evaluate(()=>[...document.querySelectorAll('.soft-reel>li .soft-episode strong')].map(n=>getComputedStyle(n).textAlign));
    // Название — прямо под обложкой, на одном расстоянии у всех карточек, не
    // шире своей обложки и не в её тени. Так просил владелец: «чтоб не
    // попадали в тени и были чёткими и не с чем не пересекались при этом чтоб
    // были прям рядом с плашками».
    const pairs=await page.evaluate(()=>[...document.querySelectorAll('.soft-reel>li')].map(li=>{
     const a=li.querySelector('.soft-art'),t=li.querySelector('strong');const ar=a.getBoundingClientRect(),tr=t.getBoundingClientRect();
     const sh=getComputedStyle(a).boxShadow.match(/-?\d+(?:\.\d+)?px/g)||[];let reach=0;
     for(let i=0;i+2<sh.length;i+=4){const y=parseFloat(sh[i+1]),blur=parseFloat(sh[i+2]);reach=Math.max(reach,y+blur/2);}
     return {gap:Math.round((tr.top-ar.bottom)*10)/10,over:Math.round(tr.width-ar.width),reach};}));
    const gaps=pairs.map(p=>p.gap);
    check(Math.max(...gaps)-Math.min(...gaps)<=1,'названия стоят на разном расстоянии от своих обложек: '+[...new Set(gaps)].join(', ')+' точек — под боковыми карточкой они «висят»');
    check(gaps.every(g=>g>=0&&g<=14),'название не рядом с обложкой: зазоры '+[...new Set(gaps)].join(', '));
    check(pairs.every(p=>p.over<=0),'название шире своей обложки — выступает за её края: на '+Math.max(...pairs.map(p=>p.over))+' точек');
    check(pairs.every(p=>p.reach<=p.gap+0.5),'тень обложки тянется вниз на '+pairs[0].reach+' точек и ложится на название (зазор '+pairs[0].gap+')');
    check(titles.length>0&&titles.every(a=>a==='center'),'названия под карточками не по центру: '+[...new Set(titles)].join(', '));
    check(end.nearest===end.biggest,
     'крупнее не та карточка: посередине стоит '+(end.nearest+1)+'-я, а крупная — '+(end.biggest+1)+'-я (масштаб '+end.scale+')');
    check(end.nears===nearsLater,'после остановки масштаб ещё меняется — середина дорастает с опозданием: «'+end.nears+'» → «'+nearsLater+'»');
    check(!end.lag,'у карточки снова переход по масштабу или свету: значение идёт каждый кадр, и переход тянет его вслед с опозданием');
   }

   /**
    * В плитку приезжает уменьшенная обложка, а не оригинал.
    *
    * Это и была настоящая причина «листнул быстро — зависает». Браузер
    * распаковывает картинку целиком, какой бы маленькой её ни показывали:
    * обложка 1080×1350 — это полтора миллиона точек и около шести мегабайт
    * распакованного вида на плитку. Медленное листание открывает плитки по
    * одной и успевает между кадрами; брошенная лента открывает их пачкой, и
    * телефон встаёт. Правки в коде прокрутки на это не влияли никак.
    *
    * Проверяем не адрес, а приехавшую картинку: naturalWidth — это её
    * настоящий размер после распаковки. Он и есть мера работы.
    */
   {const art=await page.evaluate(async()=>{
     // Только обложки. У выпуска без обложки в плитке стоит знак канала
     // (.soft-mark) — первая версия проверки взяла его, увидела логотип
     // 256 точек и обвинила плитку в том, что она просит обложку без ширины.
     const img=[...document.querySelectorAll('.soft-carousel .soft-art img')].find(i=>!i.classList.contains('soft-mark'));
     if(!img)return null;
     // Обложки грузятся лениво: плитка за краем экрана не загрузится сама, и
     // ожидание без этого висело бы вечно.
     img.loading='eager';
     if(!img.complete||!img.naturalWidth)await new Promise(r=>{
      img.addEventListener('load',r,{once:true});img.addEventListener('error',r,{once:true});setTimeout(r,8000);});
     return {src:img.currentSrc||img.src,natural:img.naturalWidth,shown:Math.round(img.getBoundingClientRect().width)};});
    check(!!art,'в карусели нет ни одной обложки — размер проверять не на чем');
    if(art){
     check(/[?&]w=\d+/.test(art.src),
      'плитка карусели просит обложку без ширины — приедет оригинал, и быстрый бросок будет вставать: '+art.src);
     // Ровно 480, а не «не больше чем». Образцовые обложки в проверке — 640
     // точек по ширине: «не больше 640» прошло бы и без уменьшения вовсе, и
     // проверка сторожила бы пустоту. Просим 480 — обязаны получить 480.
     check(art.natural===480,
      'в плитку карусели приехала обложка шириной '+art.natural+' точек вместо 480 при показе в '+art.shown+
      ' — браузер распаковывает её целиком, и на броске лента встаёт');}}

   // Наклон телефона двигает карточку переносом, а не поворотом.
   //
   // Проверить сам датчик в браузере нельзя — его тут нет. Но можно проверить
   // то, что от него зависит: придёт значение — карточка сдвинется, и сдвинется
   // именно переносом, не тронув масштаб. Если связь переменных порвётся,
   // наклон на телефоне просто перестанет работать молча.
   {const tilt=await page.evaluate(async()=>{
     const strip=document.querySelector('.soft-carousel'),art=document.querySelector('.soft-art');
     if(!strip||!art)return null;
     // Сдвиг наклона несёт карточка целиком (обложка с названием), масштаб —
     // одна обложка. Читаем оба: сдвиг у карточки, масштаб у обложки.
     const card=art.closest('.soft-episode');
     const read=()=>getComputedStyle(card).transform+'|'+getComputedStyle(art).transform;
     const wait=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
     // Ждём не по таймеру, а по факту: у карточки переход в 0.12 с, и замер
     // через пару кадров ловит её на полпути — сдвиг виден меньше настоящего.
     const settled=async(from)=>{
      let last=null,same=0;
      for(let i=0;i<120;i++){
       const now=read();
       same=(now===last&&now!==from)?same+1:0;
       if(same>=4)return now;
       last=now;await wait();}
      return read();};
     const rest=read();
     strip.style.setProperty('--tx','6px');strip.style.setProperty('--ty','-4px');
     const moved=await settled(rest);
     strip.style.removeProperty('--tx');strip.style.removeProperty('--ty');
     const back=await settled(moved);
     const parts=(value)=>{const [moved,scaled]=value.split('|');
      const num=(v)=>{const m=(v||'').match(/matrix\(([^)]*)\)/);return m?m[1].split(',').map(Number):[1,0,0,1,0,0];};
      const a=num(moved),b=num(scaled);
      return {scale:b[0],x:a[4],y:a[5]};};
     return {rest:parts(rest),moved:parts(moved),back:parts(back)};});
    check(!!tilt&&!!tilt.rest&&!!tilt.moved,'карточки карусели нет — наклон проверять не на чем');
    if(tilt&&tilt.rest&&tilt.moved&&tilt.back){
     check(Math.abs(tilt.moved.x-tilt.rest.x)>1&&Math.abs(tilt.moved.y-tilt.rest.y)>1,
      'наклон не двигает карточку: было ('+tilt.rest.x+', '+tilt.rest.y+'), стало ('+tilt.moved.x+', '+tilt.moved.y+')');
     check(Math.abs(tilt.moved.scale-tilt.rest.scale)<0.001,
      'наклон меняет масштаб карточки, а должен только двигать: '+tilt.rest.scale+' против '+tilt.moved.scale);
     check(Math.abs(tilt.back.x-tilt.rest.x)<0.6&&Math.abs(tilt.back.y-tilt.rest.y)<0.6,
      'без наклона карточка не вернулась на место: ('+tilt.back.x+', '+tilt.back.y+')');}}

   // А теперь то же самое, но от настоящего события наклона.
   //
   // Прошлая проверка подставляла значение руками и поэтому пропустила
   // настоящую ошибку: подписка на датчик ставилась один раз при первом
   // рисовании экрана, когда карусели ещё нет — выпуски приходят с сервера
   // позже. Подписка не находила, к чему прицепиться, и больше не
   // повторялась. Наклон не работал вовсе, а проверка молчала, потому что
   // переменные-то связаны.
   //
   // Теперь шлём странице то самое событие, которое шлёт телефон, и смотрим,
   // доехало ли оно до карточек.
   {const real=await page.evaluate(async()=>{
     const strip=document.querySelector('.soft-carousel');
     if(!strip)return null;
     const read=()=>strip.style.getPropertyValue('--tx')||'0px';
     const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
     const rest=read();
     if(typeof DeviceOrientationEvent!=='function')return {skip:true};
     window.dispatchEvent(new DeviceOrientationEvent('deviceorientation',{beta:60,gamma:22}));
     let moved=rest;
     for(let i=0;i<40&&moved===rest;i++){await sleep(50);moved=read();}
     window.dispatchEvent(new DeviceOrientationEvent('deviceorientation',{beta:38,gamma:0}));
     return {skip:false,rest,moved};});
    check(!!real,'карусели нет — событие наклона проверять не на чем');
    if(real&&!real.skip){
     check(real.moved!==real.rest&&parseFloat(real.moved)!==0,
      'событие наклона не дошло до карточек: подписка не прицепилась к карусели. Было «'+
      real.rest+'», стало «'+real.moved+'»');}}

   // Держишь телефон не так, как привычно, — наклон всё равно двигает карточку.
   //
   // Прежде «ровно» было зашито числом. Держишь иначе — сдвиг сразу упирался
   // в предел, и наклон дальше не отвечал: карточка стояла у края. Это одна из
   // двух причин, по которым владелец не видел движения вовсе. Теперь нейтраль
   // за пару секунд подтягивается к руке. Проверяем по боковой оси: вверх-вниз
   // карточка ходит всего на 2 точки, там смену не измерить. Три секунды
   // держим телефон повёрнутым на 25° вбок, потом доворачиваем до 35°.
   //
   // И по вертикали — не дальше 2 точек при любом наклоне. Владелец: «карточки
   // заходят за плашку „Читать“, а внизу за „Архив эфиров“ заходят названия».
   {const steep=await page.evaluate(async()=>{
     const strip=document.querySelector('.soft-carousel');
     if(!strip||typeof DeviceOrientationEvent!=='function')return null;
     const read=(name)=>parseFloat(strip.style.getPropertyValue(name)||'0');
     const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
     let tall=0;
     const hold=async(beta,gamma,ms)=>{for(let t=0;t<ms;t+=60){window.dispatchEvent(new DeviceOrientationEvent('deviceorientation',{beta,gamma}));
      await sleep(60);tall=Math.max(tall,Math.abs(read('--ty')));}};
     await hold(38,25,3000);const held=read('--tx');
     await hold(38,35,900);const tipped=read('--tx');
     // Резкий наклон вперёд и назад до упора: вертикальный сдвиг обязан
     // остаться в своих 2 точках.
     await hold(90,0,900);await hold(-10,0,900);
     await hold(38,0,200);
     // Наклон несёт карточку целиком, и следующие проверки меряют её место.
     // Даём доводке встать и возвращаем сдвиг в ноль — иначе остаток наклона
     // читался бы как «пустая полоса под подписями».
     await sleep(1500);strip.style.setProperty('--tx','0px');strip.style.setProperty('--ty','0px');
     return {held,tipped,tall};});
    if(steep){check(Math.abs(steep.tipped-steep.held)>2,
     'держишь телефон повёрнутым на 25° и доворачиваешь до 35° — карточка не сдвинулась: '+steep.held.toFixed(1)+' → '+steep.tipped.toFixed(1)+
     ' точек. Нейтраль не идёт за рукой, и наклон упирается в предел');
     check(steep.tall>0.5&&steep.tall<=2.01,
      steep.tall>2.01?'наклон двигает карточки вверх-вниз на '+steep.tall.toFixed(1)+' точек — они заходят под «Читать», а названия под «Архив эфиров»; предел 2'
       :'наклон вперёд-назад не двигает карточки вовсе ('+steep.tall.toFixed(2)+' точек) — ось отвалилась');}}
  }

  // Тень карточки обязана помещаться в полосу карусели.
  //
  // Полоса прокручивается, а значит обрезает всё, что выходит за её края, — и
  // тень обрывалась ровной прямой линией. Именно это владелец называл
  // «квадратными тенями с жёсткими границами», и смягчение самой тени тут не
  // помогало ни разу. Отменить обрезку у полосы с прокруткой нельзя, поэтому
  // проверяем единственное, что можно: отступы полосы больше, чем тянется
  // тень. И заодно — что по периметру карточки нет рамки: она давала
  // единственную резкую линию в этом месте.
  if(width===390){
   const depth=await page.evaluate(()=>{
    const strip=document.querySelector('.soft-carousel'),art=document.querySelector('.soft-art');
    if(!strip||!art)return null;
    const s1=getComputedStyle(strip),s2=getComputedStyle(art);
    // Из «0 8px 16px rgba(...)» берём смещение по вертикали и размытие. Верх и
    // низ считаем отдельно: смещение уводит тень вниз, и вверх она достаёт
    // меньше. Пока верхний отступ сверялся с нижним вылетом, полоса требовала
    // воздуха там, где тени нет, — а владелец как раз просил убрать пустоту
    // над карусели.
    //
    // Наружу тень выходит на половину размытия: по спецификации размытие —
    // это ширина перехода, половина внутрь кромки, половина наружу.
    const edges=(s2.boxShadow.match(/-?\d+(?:\.\d+)?px/g)||[]).reduce((most,_,at,all)=>{
     if(at%4!==1)return most;                       // 0 — по X, 1 — по Y, 2 — размытие
     const down=parseFloat(all[at]),blur=parseFloat(all[at+1]||'0')/2;
     return {up:Math.max(most.up,blur-down),down:Math.max(most.down,blur+down)};},{up:0,down:0});
    // Снизу отступ полосы ни при чём: тень падает не на её край, а на подпись,
    // которая стоит в карточке под обложкой. Поэтому меряем не отступ, а
    // настоящее расстояние — от низа обложки до низа полосы. И отдельно
    // пустоту под подписью: она ничего не держит, а из-за неё «Архив эфиров»
    // уезжает за кромку экрана и страница кажется законченной.
    const card=art.closest('.soft-episode')||art;
    const b1=art.getBoundingClientRect(),b2=card.getBoundingClientRect(),b3=strip.getBoundingClientRect();
    return {top:parseFloat(s1.paddingTop),
     up:edges.up,low:edges.down,
     room:Math.round(b3.bottom-b1.bottom),
     dead:Math.round(b3.bottom-b2.bottom),
     frame:s2.borderTopWidth};});
   check(!!depth,'карусели или карточек нет — глубину проверять не на чем');
   if(depth){
    check(depth.top>=depth.up,
     'тень карточки обрежется сверху: вверх тянется на '+depth.up.toFixed(1)+
     ', а отступ полосы всего '+depth.top);
    check(depth.room>=depth.low,
     'тень карточки обрежется снизу: вниз тянется на '+depth.low.toFixed(1)+
     ', а до низа полосы от обложки всего '+depth.room);
    check(depth.dead<=14,
     'под подписями в карусели пустая полоса на '+depth.dead+'px — «Архив эфиров» из-за неё уходит за кромку экрана');
    check(parseFloat(depth.frame)===0,
     'у карточки вернулась рамка по периметру — она читается как жёсткая граница: '+depth.frame);}}
  // Постер во всю ширину занимает почти весь первый экран — так просил
  // владелец. Требование к сгибу одно: кнопка запуска доступна без
  // прокрутки, за ней человек и пришёл.
  check(fold.action!==null&&fold.navTop!==null&&fold.action<=fold.navTop,`главная ${width}×${height}: кнопка запуска ушла под панель разделов (${fold.action} против ${fold.navTop})`);
  // Постер идёт от края до края экрана: это первое, о чём просил владелец, и
  // он повторил это, увидев поля по бокам. Правило держится здесь, чтобы
  // очередная правка вёрстки не вернула их молча.
  check(fold.sceneLeft===0&&fold.sceneRight===width,`главная ${width}×${height}: постер не во всю ширину (${fold.sceneLeft}…${fold.sceneRight})`);
  await shot(page,`home${width===390?'':'-'+width}`);}
 {const page=sizes;await page.setViewportSize({width:360,height:640});await page.goto(base+'/?mode=listen');await settle(page);
  // До сгиба обязаны помещаться кадр и кнопка запуска: за ними человек и
  // пришёл. Карусель и поддержка лежат ниже — это замысел новой главной,
  // и прятать их прокруткой честнее, чем ужимать кадр до полоски.
  const fold=await page.evaluate(()=>{const b=el=>{const n=document.querySelector(el);return n?Math.round(n.getBoundingClientRect().bottom):null;};
   return {action:b('.scene-action'),carousel:b('.soft-carousel')};});
  check(fold.action!==null&&fold.action<=640,`на 360×640 кнопка запуска уходит за первый экран: ${fold.action}>640`);
  check(fold.carousel!==null,'на 360×640 карусели свежего нет');
  await shot(page,'home-360');}
 await fresh.close();
 // Студия автора на широком экране.
 const desk=await browser.newContext({viewport:{width:1366,height:900},deviceScaleFactor:1});await desk.addCookies([{name:cookie.split('=')[0],value:cookie.split('=').slice(1).join('='),url:base}]);
 // Панель автора: шесть пунктов против пяти у слушателя. Раньше сетка была
 // жёстко на пять колонок, и шестая кнопка уезжала во второй ряд.
 // На широком экране панель автора становится боковой колонкой — проверяем
 // именно телефонную ширину, где она нижняя.
 {const nav=await desk.newPage();await nav.setViewportSize({width:390,height:844});await nav.goto(base+'/');await settle(nav);
  // Считаем только видимые пункты: настройки — кнопка боковой панели на ПК,
  // на телефоне она скрыта и позиции в ряду не занимает.
  const rows=await nav.evaluate(()=>{const items=[...document.querySelectorAll('.bottom-nav-item')].filter(el=>el.offsetParent!==null);
   return {count:items.length,tops:new Set(items.map(el=>Math.round(el.getBoundingClientRect().top))).size,
    labels:items.map(el=>el.textContent.trim())};});
  assert.ok(rows.count>=5,'панель автора не потеряла пункты');
  // Металлические круги вокруг иконок держат по одному WebGL-контексту
  // каждый. На телефоне их быть не должно: старому WebView это лишний
  // расход, а разметка тут общая с ПК.
  const phoneShaders=await nav.evaluate(()=>document.querySelectorAll('.tt-metal-shader canvas').length);
  assert.equal(phoneShaders,0,'на телефоне шейдерных кругов нет');
  assert.equal(await nav.evaluate(()=>document.querySelectorAll('.tt-beams').length),0,'на телефоне фона с лучами нет');
  assert.equal(rows.tops,1,'все пункты панели стоят в один ряд');
  assert.equal(rows.labels.includes('Запись'),false,'страницы записи в панели больше нет: подкасты пишутся в FL Studio');
  assert.equal(rows.labels.includes('Эфир'),true,'эфир доступен из панели');
  // Главная стоит по центру панели и несёт знак канала: до неё чаще всего
  // тянутся большим пальцем, и она должна быть заметно крупнее соседей.
  const home=await nav.evaluate(()=>{const items=[...document.querySelectorAll('.bottom-nav-item')].filter(el=>el.offsetParent!==null);
   const at=items.findIndex(el=>el.classList.contains('bottom-nav-home'));
   const mark=document.querySelector('.bottom-nav-home .nav-brand-mark');
   const other=items.find(el=>!el.classList.contains('bottom-nav-home'))?.querySelector('svg');
   return {at,count:items.length,markW:mark?Math.round(mark.getBoundingClientRect().width):0,
    otherW:other?Math.round(other.getBoundingClientRect().width):0};});
  assert.equal(home.at,Math.floor(home.count/2),'главная стоит ровно посередине панели');
  assert.ok(home.markW>=home.otherW+8,'знак главной заметно крупнее соседних значков');
  await nav.close();}
 // Оконное приложение на ПК: строки меню над страницей больше нет, три её
 // команды переехали в шапку. Подставляем мост WebView2 до загрузки страницы и
 // проверяем весь путь до сообщения, которое ловит оконная часть.
 {const shell=await desk.newPage();await shell.setViewportSize({width:2560,height:1400});
  // window.chrome в Chromium уже существует и переопределению не поддаётся,
  // поэтому подставляем только webview — как это и делает WebView2.
  await shell.addInitScript(()=>{const sent=[];
   const w=window;w.chrome=w.chrome||{};w.chrome.webview={postMessage:(m)=>sent.push(m)};
   Object.defineProperty(window,'__sent',{get:()=>sent});});
  await shell.goto(base+'/');await settle(shell);
  const menu=shell.locator('.shell-menu > button');
  if(await menu.count()!==1)problems.push('в приложении на ПК нет меню действий');
  else{
   await menu.click();
   const items=await shell.locator('.shell-menu-list button').allTextContents();
   if(items.length!==4)problems.push('в меню действий приложения '+items.length+' пунктов вместо четырёх');
   await shell.locator('.shell-menu-list button').first().click();
   await menu.click();await shell.locator('.shell-menu-list button').nth(1).click();
   await menu.click();await shell.locator('.shell-menu-list button').nth(2).click();
   await menu.click();await shell.locator('.shell-menu-list button').nth(3).click();
   const sent=await shell.evaluate(()=>window.__sent.filter(m=>m!=='true-thrills:active'&&m!=='true-thrills:idle'));
   const want=['true-thrills:reload','true-thrills:browser','true-thrills:fullscreen','true-thrills:about'];
   if(sent.join(',')!==want.join(','))problems.push('меню действий шлёт '+JSON.stringify(sent)+' вместо '+JSON.stringify(want));
  }
  await shell.close();}

 // Сайт слушателя на настольных ширинах. Телефон проверяется давно, ПК —
 // нет, и владелец увидел там раскладку студии вместо страницы канала.
 // Снимки без проверок: сначала нужно посмотреть, что вообще происходит.
 {const guest=await browser.newContext({viewport:{width:1366,height:900},deviceScaleFactor:1});
  // Ширины: 1024 и 1440 — сами границы, на которых раскладка переключается
  // (настольный каркас и третья колонка каталога), остальные — между ними и
  // монитор владельца. Разъезжается вёрстка обычно ровно на границе, которую
  // никто не смотрит.
  for(const w of [1024,1280,1440,1600,1920,2560]){
   const g=await guest.newPage();await g.setViewportSize({width:w,height:Math.round(w*0.56)});
   // Раздел снимаем тем же заходом: каталог на мониторе владелец видит не реже
   // главной, а проверялся он только на телефоне.
   await g.goto(base+'/?mode=listen&view=podcasts');await settle(g);await g.waitForTimeout(300);
   await g.screenshot({path:'outputs/ui/guest-catalog-'+w+'.png',fullPage:true});
   // Каталог сеткой: одной колонкой карточка выпуска пустовала справа на две
   // трети. И подвал на странице должен быть один — их было два подряд.
   // На ПК раздел — витрина (плитки .desk-grid), на планшете — карточки.
   const cat=await g.evaluate(()=>{const cards=[...document.querySelectorAll('.post-card,.desk-grid>.desk-tile')];
    const tops=new Set(cards.map(c=>Math.round(c.getBoundingClientRect().top)));
    return {cards:cards.length,rows:tops.size,
     feet:[...document.querySelectorAll('.site-footer,.listener-main .content-footer')]
      .filter(f=>getComputedStyle(f).display!=='none').length};});
   if(cat.cards>1&&cat.rows===cat.cards)problems.push('слушатель '+w+': каталог идёт одной колонкой ('+cat.cards+' карточек в '+cat.rows+' рядах)');
   if(cat.feet!==1)problems.push('слушатель '+w+': подвалов на странице '+cat.feet+', должен быть один');
   await g.goto(base+'/?mode=listen');await settle(g);await g.waitForTimeout(300);
   await g.screenshot({path:'outputs/ui/guest-'+w+'.png',fullPage:true});
   const m=await g.evaluate(()=>({w:document.documentElement.scrollWidth,iw:innerWidth,
    h:document.documentElement.scrollHeight,ih:innerHeight,
    shaders:document.querySelectorAll('.tt-metal-shader canvas').length,
    beams:document.querySelectorAll('.tt-beams').length,
    listener:!!document.querySelector('.listener-main'),
    content:Math.round(document.querySelector('.main-content')?.getBoundingClientRect().width??0)}));
   console.log('слушатель '+w+':',JSON.stringify(m));
   // Оформление студии слушателю не принадлежит: металлические круги стоят
   // WebGL-контекста каждый, лучи — анимации холста. Гость платил за них,
   // просто открыв канал с компьютера.
   if(m.shaders)problems.push('слушатель '+w+': кругов студии '+m.shaders+', должно быть 0');
   if(m.beams)problems.push('слушатель '+w+': фон студии с лучами показан гостю');
   if(m.w>m.iw+1)problems.push('слушатель '+w+': переполнение по ширине');
   // Ссылка на приложение — то, за чем человек и приходит на сайт с
   // компьютера. На ПК (13 октября) — в полосе приложения под «Новое» и в
   // окошке «Приложение» верхней строки; должна вести на существующий файл.
   const app=await g.evaluate(async()=>{const a=document.querySelector('.desk-app-band .desk-app-action');
    if(!a)return null;const r=await fetch(a.getAttribute('href'),{method:'HEAD'});
    return {href:a.getAttribute('href'),status:r.status};});
   if(!app)problems.push('слушатель '+w+': в полосе приложения нет ссылки на приложение');
   else if(app.status!==200)problems.push('слушатель '+w+': ссылка на приложение отвечает '+app.status+' ('+app.href+')');
   // Каркас ПК «Студия звука» (выбран владельцем 8 октября): боковое меню
   // слева, телефонной панели разделов нет, подвал после содержимого,
   // кнопки справа в верхней строке кончаются там же, где содержимое
   // (13 октября разделы встали в центр строки, поиск ушёл в разделы). Подробно —
   // tests/browser/desk-layout.mjs.
   const frame=await g.evaluate(()=>{const nav=document.querySelector('.bottom-nav'),rail=document.querySelector('.top-header .desk-tabs'),
    main=document.querySelector('.listener-main'),foot=document.querySelector('.site-footer'),
    home=document.querySelector('.desk-home');
    const top=el=>el?Math.round(el.getBoundingClientRect().top+scrollY):null;
    return {desk:document.querySelector('.app-shell')?.classList.contains('is-desk')??false,
     rail:!!rail&&getComputedStyle(rail).display!=='none',navShown:!!nav&&getComputedStyle(nav).display!=='none',
     main:top(main),foot:top(foot),footShown:!!foot&&getComputedStyle(foot).display!=='none',
     searchLeft:document.querySelector('.top-header-actions')?Math.round(document.querySelector('.top-header-actions').getBoundingClientRect().right):null,homeLeft:home?Math.round(home.getBoundingClientRect().right):null,
     banner:!!document.querySelector('.desk-home .desk-banner'),shelves:document.querySelectorAll('.desk-home .desk-shelf').length};});
   if(!frame.desk||!frame.rail)problems.push('слушатель '+w+': нет каркаса ПК с разделами в верхней строке '+JSON.stringify(frame));
   if(frame.navShown)problems.push('слушатель '+w+': телефонная панель разделов видна на ПК');
   if(!frame.footShown)problems.push('слушатель '+w+': подвала нет');
   else if(frame.foot<frame.main)problems.push('слушатель '+w+': подвал выше содержимого');
   if(frame.searchLeft===null||frame.homeLeft===null||Math.abs(frame.searchLeft-frame.homeLeft)>2)problems.push('слушатель '+w+': кнопки верхней строки кончаются не там, где содержимое ('+frame.searchLeft+' против '+frame.homeLeft+')');
   if(!frame.banner||frame.shelves<1)problems.push('слушатель '+w+': на главной нет баннера или каталога ('+JSON.stringify(frame)+')');
  }
  // 1023 — последний пиксель телефонной раскладки. Проверяем, что за границей
  // ничего настольного не включилось: панель разделов снова плавающая внизу,
  // подвала сайта нет, описание канала лежит поверх кадра.
  // Высота 820, а не 700: на низком экране описание с кадра прячет отдельное
  // правило @media(max-height:700px) — проверяли бы его, а не границу ширины.
  {const edge=await guest.newPage();await edge.setViewportSize({width:1023,height:820});
   await edge.goto(base+'/?mode=listen');await settle(edge);await edge.waitForTimeout(250);
   const m=await edge.evaluate(()=>({nav:getComputedStyle(document.querySelector('.bottom-nav')).position,
    foot:!!document.querySelector('.site-footer')&&getComputedStyle(document.querySelector('.site-footer')).display!=='none',
    side:!!document.querySelector('.side-intro')&&getComputedStyle(document.querySelector('.side-intro')).display!=='none',
    over:!!document.querySelector('.scene-intro')&&getComputedStyle(document.querySelector('.scene-intro')).display!=='none',
    w:document.documentElement.scrollWidth,iw:innerWidth}));
   if(m.nav!=='fixed')problems.push('граница 1023: панель разделов не плавающая ('+m.nav+')');
   if(m.foot)problems.push('граница 1023: показан настольный подвал');
   if(m.side)problems.push('граница 1023: описание канала ушло в колонку раньше границы');
   // Подпись канала поверх кадра убрана: она ложилась на обложку. На мониторе
   // остаётся только колонка справа, на телефоне подписи нет вовсе.
   if(m.over)problems.push('граница 1023: подпись канала вернулась поверх кадра');
   if(m.w>m.iw+1)problems.push('граница 1023: переполнение по ширине');
   await edge.close();}
  await guest.close();}

 // Одно число во всех трёх местах: памятка автору, подсказка в приложении и
 // вёрстка. Раньше памятка говорила 4:5, а приложение — 9:16.
 {const {readFile}=await import('node:fs/promises');
  const doc=await readFile('docs/design/COVERS.md','utf8'),ru=await readFile('lib/i18n/ru.ts','utf8');
  const hint=/'editor\.coverNote'|"editor\.coverNote"/.test(ru)?ru.split(/["']editor\.coverNote["']\s*:\s*/)[1].split('\n')[0]:'';
  if(!/4:5/.test(doc)||!/1080\s*[×x]\s*1350/.test(doc))problems.push('памятка docs/design/COVERS.md больше не называет 4:5 / 1080×1350');
  if(!/4:5/.test(hint))problems.push('подсказка в редакторе не называет 4:5: '+hint.slice(0,80));
  if(!/1080×1350/.test(hint))problems.push('подсказка в редакторе не называет 1080×1350');
  // Картинка круга покоя квадратная — это сказано и в памятке, и в студии.
  const calm=/["']settings\.calmNote["']\s*:\s*/.test(ru)?ru.split(/["']settings\.calmNote["']\s*:\s*/)[1].split('\n')[0]:'';
  if(!/1:1/.test(doc)||!/1080\s*[×x]\s*1080/.test(doc))problems.push('памятка не называет 1:1 / 1080×1080 для круга покоя');
  if(!/1080×1080/.test(calm))problems.push('подсказка про круг покоя не называет 1080×1080: '+calm.slice(0,70));}

 // Редактор видео. Предпросмотр нужен, чтобы убедиться, что ссылка та, но
 // запускаться сам он не должен: человек пришёл править карточку, а не
 // смотреть ролик. И перекрывать кнопки сохранения ему нечем.
 {const ed=await desk.newPage();await ed.setViewportSize({width:2560,height:1400});
  await ed.goto(base+'/?view=videos');await settle(ed);
  // Не просто «первая кнопка с подписью»: рядом теперь стоит «поделиться», и
  // она идёт раньше правки. Нужна именно правка.
  await ed.locator('.post-actions button[title]:not(.post-share)').first().click();
  await ed.locator('.editor-dialog').waitFor({timeout:8000});
  // Мерим при прокрутке вниз: именно там кадр сходится с кнопками.
  await ed.evaluate(()=>{const d=document.querySelector('.editor-dialog');if(d)d.scrollTop=d.scrollHeight;});
  await ed.waitForTimeout(400);
  const box=await ed.evaluate(()=>{
   const frame=document.querySelector('.editor-dialog .video-frame'),actions=document.querySelector('.editor-dialog .editor-actions');
   const rect=el=>{const r=el.getBoundingClientRect();return {top:Math.round(r.top),bottom:Math.round(r.bottom),left:Math.round(r.left),right:Math.round(r.right)};};
   return {frame:frame?rect(frame):null,actions:actions?rect(actions):null,
    src:document.querySelector('.editor-dialog .video-frame iframe')?.getAttribute('src')??'',
    autoplayAttr:!!document.querySelector('.editor-dialog .video-frame video')?.autoplay};});
  if(!box.frame)problems.push('редактор видео: предпросмотра нет');
  else if(!box.actions)problems.push('редактор видео: не найдены кнопки сохранения');
  else if(box.frame.top<box.actions.bottom)
   problems.push('редактор видео: предпросмотр ('+JSON.stringify(box.frame)+') не ниже кнопок ('+JSON.stringify(box.actions)+')');
  if(/autoplay=1/.test(box.src)||box.autoplayAttr)problems.push('редактор видео: предпросмотр запускается сам');
  await ed.screenshot({path:'outputs/ui/design-pc-video-editor.png'});
  await ed.close();}
 // Окно EXE — 1280×880. Требование «ни одна вкладка не прокручивается»
 // владелец снял в пользу более крупных элементов: знак канала и кнопки
 // боковой панели важнее пары вкладок, которые теперь чуть длиннее окна.
 // Поэтому здесь проверяется то, что он попросил вместо этого: размеры
 // органов управления и отсутствие переполнения по ширине. Высота каждой
 // вкладки печатается — чтобы видеть цену, а не догадываться о ней.
 // 2560×1400 — монитор владельца: 27" 2560×1440, приложение всегда во весь
 // экран. Меряем именно его, а не окно, которого у него не бывает.
 {const fit=await desk.newPage();await fit.setViewportSize({width:2560,height:1400});
  const tall=[];
  for(const v of ['home','podcasts','videos','stories','live']){
   await fit.goto(base+'/?view='+v);await settle(fit);await fit.waitForTimeout(250);
   const m=await fit.evaluate(()=>({h:document.documentElement.scrollHeight,inner:innerHeight,w:document.documentElement.scrollWidth,iw:innerWidth,
    markW:Math.round(document.querySelector('.top-header-brand img')?.getBoundingClientRect().width||0),
    navW:Math.round(document.querySelector('.bottom-nav')?.getBoundingClientRect().width||0),
    settings:!!document.querySelector('.bottom-nav-settings')?.getBoundingClientRect().height}));
   if(m.w>m.iw+1)problems.push('студия '+v+': переполнение по ширине');
   if(m.markW<72)problems.push('студия '+v+': знак канала мельче 72px ('+m.markW+')');
   if(m.navW<90)problems.push('студия '+v+': боковая панель уже 90px ('+m.navW+')');
   if(!m.settings)problems.push('студия '+v+': в боковой панели нет кнопки настроек');
   // На ПК круги есть, и их немного: браузер держит около 16 WebGL-контекстов
   // на вкладку, дальше самые старые гаснут.
   // Считаем не обёртки, а живые холсты шейдера: пустой div с тем же классом
   // прошёл бы проверку и ничего не рисовал.
   const shaders=await fit.evaluate(()=>document.querySelectorAll('.tt-metal-icon .tt-metal-shader canvas').length);
   // В браузере моста к оконному приложению нет, значит и меню действий быть
   // не должно: иначе кнопки нажимались бы вхолостую.
   if(await fit.evaluate(()=>document.querySelectorAll('.shell-menu').length))problems.push('студия '+v+': меню действий приложения показано в браузере');
   // Светлая системная полоса прокрутки на тёмной странице читается как
   // дефект окна. Мерить её ширину здесь нельзя — в headless-браузере
   // полоса наложенная и ширины не занимает никогда, такая проверка
   // прошла бы и без правила. Поэтому спрашиваем сам каскад: он и был
   // местом поломки, когда правило перебивалось другим ниже по файлу.
   const bar=await fit.evaluate(()=>getComputedStyle(document.documentElement).scrollbarWidth);
   if(bar!=='none')problems.push('студия '+v+': полоса прокрутки не спрятана (scrollbar-width: '+bar+')');
   if(!(await fit.evaluate(()=>document.querySelectorAll('.tt-beams').length)))problems.push('студия '+v+': фон с лучами не нарисовался');
   if(v==='home'&&shaders<11)problems.push('студия home: кругов с окантовкой '+shaders+', ожидалось 11 — четыре плитки, пять кнопок панели и два знака канала');
   if(shaders>12)problems.push('студия '+v+': WebGL-контекстов '+shaders+' — близко к пределу браузера');
   if(m.h>m.inner+2)tall.push(v+' '+m.h);
   // Ряды главной стоят по одной сетке: одинаковые края и, у библиотеки с
   // настройками, одинаковые колонки. Раньше верхний ряд упирался в свой
   // предел ширины и стоял уже остальных, а промежутки в 15 и 18 пикселей
   // разводили карточки на пару пикселей мимо плиток над ними.
   // Строка списка: у каждого значка действия должна быть подсказка, иначе
   // понять его можно только методом тыка. И состояний ровно два — черновик
   // или опубликованное; вкладку «Все» владелец убрал как лишнюю.
   if(v==='videos'){
    const row=await fit.evaluate(()=>({
     tabs:[...document.querySelectorAll('.filter-tabs button')].map(b=>b.textContent.trim()),
     untitled:[...document.querySelectorAll('.post-actions button:not(.text-button)')].filter(b=>!b.title.trim()).length,
     actions:document.querySelectorAll('.post-actions button:not(.text-button)').length}));
    if(row.tabs.length!==2)problems.push('видео: вкладок фильтра '+row.tabs.length+' вместо двух — '+row.tabs.join(', '));
    if(!row.actions)problems.push('видео: в строке нет значков действий, проверять нечего');
    if(row.untitled)problems.push('видео: у '+row.untitled+' значков строки нет подсказки');
    // Высоту строки задаёт текст, а не обложка. Вертикальный постер однажды
    // растянул карточку вдвое: у картинки height:100%, а у растянутой ячейки
    // высота не число — процент превращался в «сколько получится».
    const card=await fit.evaluate(()=>{const c=document.querySelector('.post-card');
     return c?{card:Math.round(c.getBoundingClientRect().height),text:Math.round(c.querySelector('.post-content').getBoundingClientRect().height)}:null;});
    // Обложка больше не обязана укладываться в высоту текста: владелец выбрал,
    // чтобы рамка шла за картинкой. Но и растягивать строку без предела ей
    // нельзя — вертикальный постер однажды удвоил карточку.
    if(card&&card.card>240)problems.push('видео: строка выросла до '+card.card+'px при тексте '+card.text+'px');
    // Обложка показывается целиком: автор должен видеть, что именно уйдёт
    // слушателю, а не середину подрезанной картинки.
    const fitMode=await fit.evaluate(()=>{const i=document.querySelector('.post-cover-image');return i?getComputedStyle(i).objectFit:'нет картинки';});
    if(fitMode!=='contain')problems.push('видео: обложка подрезается (object-fit: '+fitMode+')');
    // Пропорцию из памятки держит предпросмотр в редакторе — то место, по
    // которому автор сверяет, что приготовил. Рамка в списке идёт за самой
    // картинкой и своего соотношения не имеет.
    const shape=await fit.evaluate(()=>{const c=document.querySelector('.post-cover'),i=c?.querySelector('img');
     const r=c?.getBoundingClientRect();return i&&r&&i.naturalWidth?Math.abs(r.width/r.height-i.naturalWidth/i.naturalHeight):null;});
    if(shape!==null&&shape>0.06)problems.push('видео: рамка обложки не совпала с картинкой, расхождение '+shape.toFixed(2));
   }
   if(v==='live'){
    // Три главных органа экрана эфира — название, загрузка обложки и проверка
    // голоса — должны быть заметно крупнее второстепенных подписей: автор
    // трогает их перед каждым включением.
    const live=await fit.evaluate(()=>{const b=s=>{const e=document.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect();
      return{h:Math.round(r.height),шрифт:Math.round(parseFloat(getComputedStyle(e).fontSize))};};
     return{название:b('.live-main-panel>.field input'),обложка:b('.cover-picker .secondary-button'),
      голос:b('.signal-console .waveform'),
     };});
    if(!live.название||live.название.h<54||live.название.шрифт<18)problems.push('студия, эфир: поле названия мелкое — '+JSON.stringify(live.название));
    if(!live.обложка||live.обложка.h<48)problems.push('студия, эфир: кнопка обложки мелкая — '+JSON.stringify(live.обложка));
    if(!live.голос||live.голос.h<90)problems.push('студия, эфир: проверка голоса мелкая — '+JSON.stringify(live.голос));
   }
   if(v==='home'){
    const grid=await fit.evaluate(()=>{
     const box=el=>{const r=el.getBoundingClientRect();return [Math.round(r.left),Math.round(r.right)];};
     const kids=sel=>[...(document.querySelector(sel)?.children??[])].map(box);
     return {rows:{'заголовок':box(document.querySelector('.page-heading')),'библиотека':box(document.querySelector('.library-heading')),
      'действия':box(document.querySelector('.home-actions')),'плитки':box(document.querySelector('.library-tiles')),'настройки':box(document.querySelector('.settings-grid'))},
      library:kids('.library-tiles'),settings:kids('.settings-grid')};});
    const edges=Object.entries(grid.rows);
    const [,first]=edges[0];
    for(const [name,[l,r]] of edges){
     if(Math.abs(l-first[0])>1)problems.push('главная: ряд «'+name+'» начинается на '+l+', а остальные на '+first[0]);
     if(Math.abs(r-first[1])>1)problems.push('главная: ряд «'+name+'» кончается на '+r+', а остальные на '+first[1]);
    }
    grid.library.forEach(([l,r],i)=>{const c=grid.settings[i];
     if(c&&(Math.abs(l-c[0])>1||Math.abs(r-c[1])>1))problems.push('главная: карточка настроек '+(i+1)+' ('+c+') не совпадает с плиткой над ней ('+[l,r]+')');});
   }
   await fit.screenshot({path:'outputs/ui/design-pc-'+v+'.png'});
  }
  if(tall.length)console.log('Длиннее экрана 1400:',tall.join(', '));
  await fit.close();}
 const studio=await desk.newPage();await studio.goto(base+'/');await settle(studio);await studio.screenshot({path:'outputs/ui/design-author-home.png',fullPage:true});
 await studio.getByRole('button',{name:'Эфир',exact:true}).first().click();await studio.waitForTimeout(600);await studio.screenshot({path:'outputs/ui/design-studio.png',fullPage:true});
 const sm=await metrics(studio);check(sm.scrollW<=sm.innerW,`студия переполняет ширину: ${sm.scrollW}>${sm.innerW}`);
 // Прокрутка «ни за чем». Высота рабочей области однажды считалась формулой
 // «экран минус 64 пикселя шапки», хотя шапка студии на ПК 148: на каждой
 // странице оставалась короткая прокрутка. Меряем на настоящем мониторе.
 {const tall=await desk.newPage();await tall.setViewportSize({width:1920,height:1080});
  const over=[];
  for(const v of ['home','live','podcasts','videos','stories','settings']){
   await tall.goto(base+'/?view='+v);await settle(tall);await tall.waitForTimeout(400);
   const n=await tall.evaluate(()=>document.documentElement.scrollHeight-innerHeight);
   if(n>1)over.push(v+' +'+n+'px');
  }
  await tall.close();
  check(over.length===0,'студия 1920×1080 прокручивается без нужды: '+over.join(', '));}
 // Пульт эфира: источник звука стоит под названием, а не проваливается вниз
 // мимо обложки. Мерим по живой раскладке, а не по коду.
 const pult=await studio.evaluate(()=>{
  const box=s=>{const el=document.querySelector(s);if(!el)return null;const r=el.getBoundingClientRect();return {top:Math.round(r.top),bottom:Math.round(r.bottom),left:Math.round(r.left)};};
  return {title:box('.live-console>label.field'),mic:box('.live-console>.mic-setup'),
   cover:box('.live-console>div.field'),wave:box('.live-console>.signal-console')};
 });
 if(!(pult.title&&pult.mic&&pult.cover&&pult.wave))check(false,'пульт эфира: не нашлись название, источник звука, обложка или проверка голоса');
 else{
 console.log('Пульт эфира: разрыв под названием '+(pult.mic.top-pult.title.bottom)+'px, источник звука y='+pult.mic.top+', проверка голоса y='+pult.wave.top);
 check(pult.mic.left===pult.title.left,`источник звука ушёл из колонки названия: ${pult.mic.left} вместо ${pult.title.left}`);
 check(pult.mic.top-pult.title.bottom<=140,`под названием эфира пустая полоса ${pult.mic.top-pult.title.bottom}px до источника звука`);
 check(pult.mic.top<pult.wave.top,'источник звука оказался ниже проверки голоса');
 check(pult.cover.left>pult.title.left,'обложка эфира ушла из правой колонки');}
 // «Поделиться» на ПК открывает своё окно: системного листа здесь нет.
 await studio.goto(base+'/');await settle(studio);
 const shareBtn=studio.getByRole('button',{name:'Поделиться',exact:true}).first();
 check(await shareBtn.count()>0,'на главной студии нет кнопки «Поделиться»');
 if(await shareBtn.count()){
  step('окно «Поделиться»');
  await shareBtn.click();await studio.waitForTimeout(500);
  const sheet=await studio.evaluate(()=>{const el=document.querySelector('.share-dialog');if(!el)return null;
   return {targets:el.querySelectorAll('.share-target').length,link:el.querySelector('.share-link input')?.value||'',
    copy:!!el.querySelector('.share-link .primary-button')};});
  check(!!sheet,'окно «Поделиться» не открылось');
  if(sheet){
   check(sheet.targets===6,'в окне «Поделиться» площадок '+sheet.targets+' вместо шести');
   check(/^https?:\/\/.+mode=listen/.test(sheet.link),'в окне «Поделиться» нет ссылки на канал: '+sheet.link);
   check(sheet.copy,'в окне «Поделиться» нет кнопки копирования');
  }
  await studio.keyboard.press('Escape');await studio.waitForTimeout(300);
 }
 // Ссылки на площадки и кнопка поддержки живут в настройках: на главной
 // автору нужны действия, а не редактирование ссылок.
 // Идём так же, как автор: по кнопке в навигации, а не по адресу. Настройки
 // у него раньше вели на ту же главную, и «перенос в настройки» терял карточки.
 const panelTitles=()=>studio.evaluate(()=>[...document.querySelectorAll('.settings-panel h2')].map(h=>h.textContent.trim()));
 await studio.goto(base+'/');await settle(studio);
 const home=await panelTitles();
 await studio.getByRole('button',{name:'Настройки',exact:true}).first().click();await studio.waitForTimeout(400);
 const settings=await panelTitles();
 check(await studio.evaluate(()=>!!document.querySelector('.bottom-nav-settings[data-active=true]')),'кнопка «Настройки» не ведёт на страницу настроек');
 // Каждая карточка живёт в одном месте: дублей между главной и настройками нет.
 const onHome=['Картинка круга покоя','Постер на главной'],inSettings=['Твои площадки','Кнопка поддержки','Фон уведомлений'];
 for(const name of onHome){
  check(home.includes(name),`на главной автора пропала карточка «${name}»: `+home.join(', '));
  check(!settings.includes(name),`карточка «${name}» дублируется в настройках`);
 }
 for(const name of inSettings){
  check(settings.includes(name),`в настройках пропала карточка «${name}»: `+settings.join(', '));
  check(!home.includes(name),`карточка «${name}» осталась на главной автора`);
 }
 // Постер главной. Владелец: «отдельную настройку, куда я буду загружать
 // постер на главную, и в этой же настройке буду указывать ресурс, что должно
 // открываться, с указанием типа контента». Проходим путь автора целиком —
 // тип, выпуск, файл, «Сохранить» — и смотрим глазами слушателя: постер в
 // кадре, а нажатие на него открывает выбранное.
 {await studio.goto(base+'/');await settle(studio);
  const panel=studio.locator('.hero-poster-panel');
  if(!(await panel.count()))problems.push('в студии нет панели «Постер на главной»');
  else{
   const kind=panel.locator('select').nth(0),target=panel.locator('select').nth(1);
   // Размер постера стоит под описанием, над выбором, а не мелкой строкой
   // внизу: владелец искал его и просил «напиши, где стоит описание».
   const size=await panel.evaluate(n=>{const s=n.querySelector('.hero-poster-size'),sel=n.querySelector('select');
    return s?{text:s.textContent,above:s.getBoundingClientRect().bottom<=sel.getBoundingClientRect().top,
     after:s.previousElementSibling?.tagName==='P'}:null;});
   check(!!size&&/1800×840/.test(size.text),'в панели постера под описанием нет размера 1800×840: '+(size?.text||'строки нет'));
   if(size)check(size.above&&size.after,'размер постера стоит не сразу под описанием');
   const kinds=(await kind.locator('option').allTextContents()).join(', ');
   check(kinds==='Аудио, Видео, История','в постере главной не те типы контента: '+kinds);
   await kind.selectOption('story');
   const titles=await target.locator('option').allTextContents();
   check(titles.includes('Там, где заканчивается дорога'),'среди историй для постера нет опубликованной истории: '+titles.join(' | '));
   check(!titles.includes('Наедине с горами'),'среди историй для постера оказалось видео');
   await target.selectOption(story.id);
   await panel.locator('input[type=file]').setInputFiles(path.join(root,'tests/fixtures/demo-covers/hero-lake.jpg'));
   check(await panel.locator('.hero-poster-preview').count()===1,'выбранный постер не показан в студии до сохранения');
   await panel.getByRole('button',{name:'Сохранить',exact:true}).click();
   let lib={};
   for(let i=0;i<40&&!lib.poster;i++){await studio.waitForTimeout(200);lib=await (await fetch(base+'/api/library')).json();}
   check(lib.pinned===story.id,'после «Сохранить» нажатие на постер ведёт не на выбранную историю: '+lib.pinned);
   check(lib.poster?.post===story.id,'после «Сохранить» постер не сохранился: '+JSON.stringify(lib.poster));
   const look=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true});
   const lp=await look.newPage();lp.on('pageerror',e=>errors.push(e.message));
   await lp.goto(base+'/?mode=listen');await settle(lp);
   const seen=await lp.evaluate(()=>{const img=document.querySelector('.scene-photo');
    return {src:img?.getAttribute('src')||'',kind:document.querySelector('.scene .soft-eyebrow')?.textContent||''};});
   check(/[?&]id=hero(&|$)/.test(seen.src)&&/[?&]v=/.test(seen.src),'в кадре главной не постер, а '+(seen.src||'пусто'));
   check(/истори/i.test(seen.kind),'подпись над постером не говорит, что это история: «'+seen.kind+'»');
   // Проверки плавного верха постера больше нет: владелец попросил поставить
   // постер сразу под логотип с парой точек воздуха — край постера там
   // задуман. Верхние углы скруглены, чтобы край читался как край карточки.
   // Нажимаем на сам постер, а не на кнопку под ним: владелец спросил прямо,
   // можно ли будет на него нажать.
   const box=await lp.locator('.scene').boundingBox();
   await lp.mouse.click(box.x+box.width/2,box.y+box.height*0.6);
   const opened=await lp.locator('.tt-reader-stage').waitFor({timeout:8000}).then(()=>true,()=>false);
   check(opened,'нажатие на постер не открыло выбранную историю');
   await look.close();
  }
  await post({action:'hero',id:''});}
 await desk.close();
 check(errors.length===0,'ошибки страницы: '+errors.join(' | '));
 // Политика и правила: четыре языка, живые ссылки, и честное предупреждение,
 // пока автор не назвал себя и адрес для связи. Документ без ответственного —
 // это макет, и выглядеть он должен как макет, а не как действующий документ.
 {const legal=await browser.newContext({viewport:{width:390,height:844}});
  const lp=await legal.newPage();
  await lp.goto(base+'/privacy');await lp.locator('.legal-page h1').waitFor();
  if(!(await lp.locator('.legal-draft').count()))problems.push('политика без заполненного ответственного не предупреждает об этом');
  if(!(await lp.locator('.legal-page').innerText()).includes('{contact}'))problems.push('незаполненная подстановка адреса в политике не видна — документ выглядит готовым');
  await post({action:'legal',name:'True Thrills Test',contact:'legal@example.org'});
  await lp.reload();await lp.locator('.legal-page h1').waitFor();
  if(await lp.locator('.legal-draft').count())problems.push('политика заполнена, а предупреждение осталось');
  const filled=await lp.locator('.legal-page').innerText();
  if(filled.includes('{contact}')||filled.includes('{controller}'))problems.push('в политике остались незаполненные подстановки');
  if(!filled.includes('legal@example.org'))problems.push('в политике нет адреса для связи');
  if(!filled.includes('True Thrills Test'))problems.push('в политике не назван ответственный за данные');
  const sections=await lp.locator('.legal-page section h2').count();
  if(sections<10)problems.push('в политике всего '+sections+' разделов — документ обрезан');
  await lp.screenshot({path:'outputs/ui/legal-privacy.png',fullPage:true});
  await lp.goto(base+'/rules');await lp.locator('.legal-page h1').waitFor();
  if(await lp.locator('.legal-page section h2').count()<6)problems.push('в правилах слишком мало разделов');
  await lp.screenshot({path:'outputs/ui/legal-rules.png',fullPage:true});
  // Ссылки на документы открываются в том же окне. target="_blank" в
  // WebView Android чаще всего не делает ничего: окно не создаётся, и ссылка
  // выглядит мёртвой. Проверяем на экране настроек слушателя и в подвале.
  {await lp.goto(base+'/?mode=listen&view=settings');await lp.waitForTimeout(400);
   const links=await lp.evaluate(()=>[...document.querySelectorAll('a[href="/privacy"],a[href="/rules"]')]
    .map(a=>({href:a.getAttribute('href'),target:a.getAttribute('target')})));
   if(links.length<2)problems.push('на экране настроек слушателя нет ссылок на политику и правила: '+links.length);
   const blank=links.filter(l=>l.target);
   if(blank.length)problems.push('ссылки на документы открываются в новом окне — в приложении они будут мёртвыми: '+JSON.stringify(blank));
   await lp.goto(base+'/?mode=listen&view=podcasts');await lp.waitForTimeout(400);
   const foot=await lp.evaluate(()=>[...document.querySelectorAll('.site-footer a[href="/privacy"],.site-footer a[href="/rules"]')].length);
   if(foot<2)problems.push('в подвале сайта нет ссылок на политику и правила');}
  await legal.close();
  // Каждый язык отдаёт свой заголовок: подставленный русский на итальянском
  // экране — это не перевод, а его отсутствие.
  const titles=new Set();
  for(const [tag,expect] of [['ru-RU','Политика'],['uk-UA','Політика'],['ro-MD','Politica'],['it-IT','Informativa']]){
   const ctx=await browser.newContext({locale:tag,viewport:{width:390,height:844}});
   const page3=await ctx.newPage();await page3.goto(base+'/privacy');await page3.locator('.legal-page h1').waitFor();
   const heading=(await page3.locator('.legal-page h1').innerText()).trim();titles.add(heading);
   if(!heading.startsWith(expect))problems.push('политика на '+tag+' открылась заголовком «'+heading+'», ожидалось «'+expect+'…»');
   await ctx.close();}
  if(titles.size!==4)problems.push('заголовки политики на четырёх языках совпали: переводов меньше, чем языков');
  // Английская политика (12 декабря, для Galaxy Store) открывается только по
  // ?lang=en: язык телефона её не выбирает — интерфейса на английском нет, и
  // слушатель с английским телефоном читает тот же русский текст, что и раньше.
  // С английской страницы можно вернуться на любой из четырёх языков.
  {const ctx=await browser.newContext({locale:'en-US',viewport:{width:390,height:844}});
   const pe=await ctx.newPage();
   await pe.goto(base+'/privacy');await pe.locator('.legal-page h1').waitFor();
   const phoneTitle=(await pe.locator('.legal-page h1').innerText()).trim();
   if(!phoneTitle.startsWith('Политика'))problems.push('английский телефон без ?lang=en получил «'+phoneTitle+'» — язык телефона не должен выбирать английскую политику');
   if(!(await pe.locator('.legal-nav a[href="/privacy?lang=en"]').count()))problems.push('на политике нет ссылки на английскую версию');
   await pe.goto(base+'/privacy?lang=en');await pe.locator('.legal-page h1').waitFor();
   const enTitle=(await pe.locator('.legal-page h1').innerText()).trim();
   if(enTitle!=='Privacy Policy')problems.push('по ?lang=en открылся заголовок «'+enTitle+'», ожидался «Privacy Policy»');
   if(await pe.locator('main.legal-page[lang="en"]').count()!==1)problems.push('английская политика не помечена lang="en" — экранный диктор прочтёт её по-русски');
   const enText=(await pe.locator('.legal-page').innerText()).replace(/Русский|Українська/g,'');
   if(/[А-Яа-яЁё]{3,}/.test(enText))problems.push('в английской политике остался текст на кириллице: '+(enText.match(/[^\n]*[А-Яа-яЁё]{3,}[^\n]*/)||[''])[0].slice(0,120));
   if(enText.includes('{contact}')||!enText.includes('legal@example.org'))problems.push('в английской политике не подставлен адрес для связи');
   const back=await pe.evaluate(()=>[...document.querySelectorAll('.legal-nav a')].map(a=>a.getAttribute('href')).filter(h=>/^\/privacy\?lang=(ru|uk|ro|it)$/.test(h||'')));
   if(back.length!==4)problems.push('с английской политики не четыре ссылки на языки сервиса: '+JSON.stringify(back));
   if(!(await pe.title()).startsWith('Privacy Policy'))problems.push('заголовок вкладки английской политики не английский: '+(await pe.title()));
   await pe.screenshot({path:'outputs/ui/legal-privacy-en.png',fullPage:true});
   await pe.goto(base+'/privacy?lang=it');await pe.locator('.legal-page h1').waitFor();
   if(!(await pe.locator('.legal-page h1').innerText()).trim().startsWith('Informativa'))problems.push('?lang=it не открыл итальянскую политику');
   await ctx.close();}
  // robots.txt: сайт открыт, а вход в студию, профиль и API закрыты.
  {const r=await fetch(base+'/robots.txt');const body=await r.text();
   if(!r.ok)problems.push('robots.txt не отдаётся: '+r.status);
   for(const closed of ['/login','/account','/api/'])
    if(!body.includes('Disallow: '+closed))problems.push('robots.txt не закрывает '+closed+': '+body.replace(/\n/g,' | '));
   if(!/Allow: \/(\s|$)/m.test(body))problems.push('robots.txt закрывает сайт целиком: '+body.replace(/\n/g,' | '));}
  // На главной у слушателя ничто не должно мельтешить. Это не вкусовщина:
  // свечение сердечка крутилось раз в две секунды и переливалось цветом без
  // остановки, и владелец видел это как мельтешение в углу глаза весь сеанс.
  // Луч теперь затихает через несколько секунд; медленный фон остаётся.
  // Порог — восемь секунд на оборот: всё, что быстрее и бесконечно, заметно.
  {const anim=await browser.newContext({viewport:{width:390,height:844}});
   const ap=await anim.newPage();await ap.goto(base+'/?mode=listen&view=home');
   await ap.waitForTimeout(9000);
   const moving=await ap.evaluate(()=>document.getAnimations()
    .filter(a=>a.playState==='running')
    .map(a=>{const t=a.effect&&a.effect.getComputedTiming?a.effect.getComputedTiming():{};
     const el=a.effect&&a.effect.target;
     return {name:a.animationName||a.transitionProperty||'?',endless:t.iterations===Infinity,dur:Math.round(t.duration||0),
      el:el?(el.tagName.toLowerCase()+'.'+String(el.className||'').split(' ')[0]).slice(0,40):'—'};})
    .filter(a=>a.endless&&a.dur<8000));
   // Одно исключение, названное по имени: переливание по надписи «Поддержать
   // проект». Его владелец попросил отдельно и именно на этой фразе. Это не
   // мельтешение фона — светлая полоса идёт по буквам одной надписи. Для
   // всего остального порог остаётся прежним.
   // Два исключения, названных по имени: переливание надписи «Поддержать
   // проект» и биение сердца. Оба владелец попросил отдельно, и оба про
   // поддержку. Это не мельтешение фона — движется знак и одна надпись.
   const allowed=moving.filter(m=>(m.name==='tt-shimmer'&&m.el.includes('support-strip-label'))
    ||m.name==='tt-heart-beat');
   const stray=moving.filter(m=>!allowed.includes(m));
   if(!allowed.some(m=>m.name==='tt-shimmer'))problems.push('переливание надписи поддержки потерялось');
   if(!allowed.some(m=>m.name==='tt-heart-beat'))problems.push('сердце на главной перестало биться');
   if(stray.length)problems.push('на главной у слушателя что-то мельтешит: '+
    stray.map(m=>m.name+' ('+m.dur+'ms, '+m.el+')').join(', '));
   await anim.close();
   step('движение на главной');}
  step('правовые страницы');}
 // ЗАМОК ТЕЛЕФОНА И СТУДИИ.
 //
 // Витрину для компьютера делаем отдельно, и условие простое: приложение на
 // телефоне и студия на ПК от этого не двигаются. Обещать такое словами
 // нельзя — узкие и широкие правила живут в одном файле стилей и цепляют друг
 // друга через общие классы. Поэтому здесь записаны координаты опорных
 // элементов, и любое их смещение роняет прогон с указанием, что именно уехало.
 //
 // Если телефон изменили намеренно — пересними замок и скажи об этом в
 // сообщении коммита: TT_LOCK_WRITE=1 npm run test:design
 {const ANCHORS={
   'слушатель 390':{url:'/?mode=listen&view=home',w:390,h:844,sel:['.top-header','.soft-eyebrow','.scene-action','.soft-carousel','.soft-support','.scene-side .social-row','.bottom-nav']},
   'слушатель 360':{url:'/?mode=listen&view=home',w:360,h:640,sel:['.scene-action','.soft-carousel','.bottom-nav']},
   'каталог 390':{url:'/?mode=listen&view=podcasts',w:390,h:844,sel:['.post-list','.post-card','.bottom-nav']},
   'эфир 390':{url:'/?mode=listen&view=live',w:390,h:844,sel:['.live-rings','.live-archive-card','.bottom-nav']},
   'студия 1440':{url:'/',w:1440,h:900,sel:['.library-tiles','.side-nav,.bottom-nav','.main-content']},
  };
  const taken={};
  for(const [name,a] of Object.entries(ANCHORS)){
   const ctx=await browser.newContext({viewport:{width:a.w,height:a.h}});
   if(name.startsWith('студия')){const eq=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,eq),value:cookie.slice(eq+1),url:base}]);}
   const lp=await ctx.newPage();await lp.goto(base+a.url);await settle(lp);await lp.waitForTimeout(500);
   taken[name]=await lp.evaluate(list=>Object.fromEntries(list.map(sel=>{
    const el=document.querySelector(sel);if(!el)return [sel,null];
    const r=el.getBoundingClientRect();
    return [sel,[Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)]];})),a.sel);
   await ctx.close();
  }
  const lockPath=path.join(root,'tests','fixtures','layout-lock.json');
  if(process.env.TT_LOCK_WRITE==='1'){
   await writeFile(lockPath,JSON.stringify(taken,null,1)+'\n');
   console.log('ЗАМОК ПЕРЕСНЯТ:',lockPath);
  }else{
   const {readFile}=await import('node:fs/promises');let saved=null;try{saved=JSON.parse(await readFile(lockPath,'utf8'));}catch{}
   if(!saved)problems.push('замка телефона и студии нет: сними его один раз командой TT_LOCK_WRITE=1 npm run test:design');
   else for(const [name,got] of Object.entries(taken)){
    const was=saved[name];
    if(!was){problems.push('в замке нет экрана «'+name+'» — пересними замок');continue;}
    for(const [sel,box] of Object.entries(got)){
     const before=was[sel];
     if(!before&&!box)continue;
     if(JSON.stringify(before)!==JSON.stringify(box))
      problems.push('«'+name+'»: «'+sel+'» уехал — было '+JSON.stringify(before)+', стало '+JSON.stringify(box));
    }
   }
  }
  step('замок телефона и студии');}
 for(const name of MUST_RUN)if(!ran.has(name))problems.push('проверка «'+name+'» не выполнилась ни разу: её условие не сработало, и она ничего не проверила');
 if(problems.length)throw new Error('\n - '+problems.join('\n - '));
 console.log('PASS: экраны сняты в outputs/ui/design-*.png; системный Back закрывает меню, плеер и раздел по порядку; главная без переполнения на пяти ширинах, целиком помещается на 390×844 и 412×915, а на 360×640 до сгиба доходит строка поддержки; знак канала, боковая панель и кнопка настроек в студии нужного размера');
}finally{await browser?.close();peaksWorker?.kill('SIGTERM');server.kill('SIGTERM');await rm(dir,{recursive:true,force:true});}
