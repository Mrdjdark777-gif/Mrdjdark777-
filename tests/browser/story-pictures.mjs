#!/usr/bin/env node
/**
 * Иллюстрации в читалке: рисунок и живая иллюстрация.
 *
 * Проверяется в настоящем браузере, на временной базе:
 * - автор: «Вставить иллюстрацию» ставит картинку к главе, вертикальную — на
 *   всю страницу, клип становится живой иллюстрацией без звука; места
 *   меняются, а текст истории остаётся целым;
 * - чужому картинка и петля черновика не отдаются;
 * - читатель: глава начинается с новой страницы, картинка стоит над названием
 *   и не ложится на текст, картинка на всю страницу закрывает экран;
 * - появление панелей не разбивает рассказ на страницы заново;
 * - лист при обороте совпадает со страницей — и с рисунком, и с тем кадром
 *   движения, на котором его застали;
 * - движение останавливается выключателем и просьбой системы.
 */
import {chromium} from 'playwright';
import {spawn,execFileSync} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const root=process.cwd(),dir=await mkdtemp(path.join(root,'.test-tmp-pictures-'));
const env={...process.env,DATABASE_PATH:path.join(dir,'db.sqlite'),STORAGE_DIR:path.join(dir,'storage'),LIVE_DIR:path.join(dir,'live'),THUMB_DIR:path.join(dir,'thumbs'),SESSION_SECRET:'chk-secret-not-production',ADMIN_PASSWORD:'chk-password',FIREBASE_SERVICE_ACCOUNT_FILE:'',PUBLIC_SITE_URL:''};
execFileSync(process.execPath,['node_modules/drizzle-kit/bin.cjs','migrate'],{env,stdio:'ignore'});
const ff=(...args)=>execFileSync('ffmpeg',['-v','error','-y',...args]);
const at=name=>path.join(dir,name);
ff('-f','lavfi','-i','testsrc2=s=1600x900','-frames:v','1',at('wide.png'));
ff('-f','lavfi','-i','testsrc2=s=1000x1500','-frames:v','1',at('tall.png'));
// Клип: яркость заметно растёт от первого кадра к последнему, и есть звук.
const grow="geq=lum='40+22*T':cb=110:cr=150";
ff('-f','lavfi','-i','color=c=gray:s=640x360:r=24:d=6','-f','lavfi','-i','sine=d=6','-vf',grow,'-c:v','libx264','-pix_fmt','yuv420p','-shortest',at('clip.mp4'));
// Chromium проверок не умеет H.264: петлю ему подменяем на VP8, сервер
// проверяется отдельно, по своему файлу.
ff('-f','lavfi','-i','color=c=gray:s=640x360:r=24:d=6','-vf',grow,'-c:v','libvpx','-b:v','1M',at('loop.webm'));
const loop=await readFile(at('loop.webm'));

const port=3268,base='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port',String(port)],{env,stdio:['ignore','ignore','inherit']});
let browser;
/** Средняя разница двух снимков (второй сдвинут на dy), считается в самом браузере. */
const diff=(page,a,b,box,dy=0)=>page.evaluate(async([a,b,box,dy])=>{
 const load=async(s,dy)=>{const i=new Image();i.src='data:image/png;base64,'+s;await i.decode();const c=document.createElement('canvas');c.width=box.w;c.height=box.h;const x=c.getContext('2d');x.drawImage(i,-box.x,-box.y-dy);return x.getImageData(0,0,box.w,box.h).data;};
 const [p,q]=[await load(a,0),await load(b,dy)];let sum=0;for(let i=0;i<p.length;i+=4)sum+=Math.abs(p[i]-q[i])+Math.abs(p[i+1]-q[i+1])+Math.abs(p[i+2]-q[i+2]);
 return sum/(p.length/4*3);},[a.toString('base64'),b.toString('base64'),box,dy]);
try{
 for(let i=0;i<80;i++){try{await fetch(base+'/api/health');break;}catch{await new Promise(r=>setTimeout(r,250));}}
 const login=await fetch(base+'/api/auth',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({password:'chk-password'})});
 const cookie=login.headers.get('set-cookie').split(';')[0];
 const api=d=>fetch(base+'/api/library',{method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify(d)}).then(r=>r.json());
 await api({action:'setup'});
 const para=n=>'Ветер гнал воду с кормы, и плот вздыхал под каждой волной. '.repeat(n).trim();
 const text=['I. Огни',para(9),para(7),'II. Вода',para(8),para(6),'III. Берег',para(9)].join('\n\n');
 await api({kind:'story',title:'Плот',description:'Короткая история.',body:text,published:true});
 const list=await (await fetch(base+'/api/library',{headers:{cookie}})).json(),story=list.items.find(p=>p.title==='Плот');
 const full=async()=>(await (await fetch(base+'/api/library?id='+story.id,{headers:{cookie}})).json()).item.body;
 // WebGL программный: на сервере проверок видеокарты нет, а без WebGL лист
 // не гнётся и сравнивать было бы нечего.
 browser=await chromium.launch({executablePath:process.env.TT_BROWSER_EXECUTABLE||undefined,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});

 // --- Автор ---------------------------------------------------------------
 {const ctx=await browser.newContext({viewport:{width:1280,height:900},locale:'ru-RU'});
  const eq=cookie.indexOf('=');await ctx.addCookies([{name:cookie.slice(0,eq),value:cookie.slice(eq+1),url:base}]);
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/?view=stories');await page.waitForLoadState('networkidle').catch(()=>{});await page.waitForTimeout(600);
  await page.getByRole('button',{name:'Редактировать'}).first().click();
  const box=page.locator('.story-pictures'),input=box.locator('input[type=file]'),area=page.locator('.story-textarea');
  await box.waitFor({timeout:15000});
  assert.equal(await box.getByRole('button',{name:'Вставить иллюстрацию'}).count(),1,'в редакторе истории нет кнопки «Вставить иллюстрацию»');
  await input.setInputFiles(at('wide.png'));await box.locator('li').nth(0).waitFor({timeout:20000});
  assert.match(await area.inputValue(),/^\[\[иллюстрация глава [0-9a-f-]{36} 1600x900\]\]\n\nI\. Огни/,'горизонтальная картинка не встала над первой главой');
  await area.evaluate((el,offset)=>{el.focus();el.setSelectionRange(offset,offset);},(await area.inputValue()).indexOf('II. Вода')-4);
  await input.setInputFiles(at('tall.png'));await box.locator('li').nth(1).waitFor({timeout:20000});
  assert.match(await area.inputValue(),/\n\n\[\[иллюстрация страница [0-9a-f-]{36} 1000x1500\]\]\n\nII\. Вода/,'вертикальная картинка не встала на всю страницу после абзаца с курсором');
  await area.evaluate((el,offset)=>{el.focus();el.setSelectionRange(offset,offset);},(await area.inputValue()).indexOf('II. Вода')+2);
  await input.setInputFiles(at('clip.mp4'));await box.locator('li').nth(2).waitFor({timeout:60000});
  assert.match(await area.inputValue(),/\[\[иллюстрация глава [0-9a-f-]{36} 640x360 живая\]\]\n\nII\. Вода/,'клип не стал живой иллюстрацией главы');
  assert.equal(await box.locator('li',{hasText:'живая'}).count(),1,'живая иллюстрация в списке не отмечена');
  // Переставить к третьей главе и вернуть; убрать и вставить заново.
  const clip=box.locator('li',{hasText:'живая'});
  await clip.getByLabel('Глава').selectOption({label:'III. Берег'});
  assert.match(await area.inputValue(),/живая\]\]\n\nIII\. Берег/,'картинка не перешла к выбранной главе');
  await clip.getByLabel('Глава').selectOption({label:'II. Вода'});
  assert.match(await area.inputValue(),/живая\]\]\n\nII\. Вода/,'картинка не вернулась к прежней главе');
  const clean=(await area.inputValue()).split('\n').filter(line=>!line.startsWith('[[')).join('\n').replace(/\n{3,}/g,'\n\n').trim();
  assert.equal(clean,text,'расстановка картинок изменила текст истории');
  if(process.env.TT_SHOTS){await box.scrollIntoViewIfNeeded();await page.screenshot({path:path.join(process.env.TT_SHOTS,'pictures-editor.png')});}
  await page.getByRole('button',{name:'В черновики'}).click();await page.locator('.editor-dialog').waitFor({state:'detached',timeout:15000});
  assert.deepEqual(errors,[],'ошибки страницы у автора: '+errors.join('; '));
  await ctx.close();}
 const body=await full(),ids=[...body.matchAll(/\[\[иллюстрация \S+ ([0-9a-f-]{36})/g)].map(m=>m[1]),clipId=body.match(/([0-9a-f-]{36}) \d+x\d+ живая/)[1];
 assert.equal(ids.length,3,'сохранились не все иллюстрации');

 // --- Права и сам файл движения -------------------------------------------
 {const still=id=>fetch(base+'/api/cover?w=640&id='+encodeURIComponent('pic:'+story.id+':'+id)),motion=(headers={})=>fetch(base+'/api/motion?id='+encodeURIComponent(story.id+':'+clipId),{headers});
  assert.equal((await still(ids[0])).status,404,'картинка черновика отдаётся чужому');
  assert.equal((await motion()).status,404,'движение черновика отдаётся чужому');
  assert.equal((await motion({cookie})).status,200,'автор не видит движения своего черновика');
  await api({action:'visibility',id:story.id,published:true});
  assert.equal((await still(ids[0])).headers.get('content-type'),'image/webp','читатель не получил картинку');
  const part=await motion({range:'bytes=0-99'});
  assert.equal(part.status,206,'движение не отдаётся частями: Safari его не запустит');
  assert.equal(part.headers.get('content-range')?.startsWith('bytes 0-99/'),true);await part.arrayBuffer();
  assert.equal((await still('00000000-0000-4000-8000-000000000000')).status,404,'по чужому номеру отдаётся картинка, которой в истории нет');
  const card=(await (await fetch(base+'/api/library')).json()).items.find(p=>p.id===story.id);
  assert.ok(!card.excerpt.includes('[[')&&card.excerpt.startsWith('I. Огни'),'в карточку истории попала служебная строка');
  const file=path.join(env.STORAGE_DIR,'motion',clipId),streams=execFileSync('ffprobe',['-v','error','-show_entries','stream=codec_type','-of','csv=p=0',file],{encoding:'utf8'}).trim();
  assert.equal(streams,'video','в живой иллюстрации осталась звуковая дорожка');
  // Стык: ни между соседними кадрами, ни от последнего к первому нет скачка.
  const luma=[...execFileSync('ffmpeg',['-v','error','-i',file,'-vf','scale=1:1,format=gray','-f','rawvideo','-'])];
  const jump=Math.max(...luma.map((v,i)=>Math.abs(v-luma[(i+1)%luma.length]))),range=Math.max(...luma)-Math.min(...luma);
  assert.ok(range>60&&jump<14,`стык петли виден: скачок ${jump} при размахе ${range}`);
  const refused=async(type,bytes)=>{const r=await fetch(base+'/api/motion',{method:'POST',headers:{cookie,'content-type':type,'x-upload-size':String(bytes.length)},body:bytes});return [r.status>=400,(await r.json()).error];};
  assert.deepEqual(await refused('video/mp4',Buffer.from('это не видео')),[true,'#err.clipInvalid'],'не видео принято как клип');
  const missing=await api({id:story.id,kind:'story',title:'Плот',body:'Текст.\n\n[[иллюстрация глава 00000000-0000-4000-8000-000000000000 10x10]]',published:true});
  assert.equal(missing.error,'#err.pictureMissing','история сохранилась со ссылкой на картинку, которой нет');}

 // --- Читатель ------------------------------------------------------------
 const open=async(options,prefs)=>{
  const ctx=await browser.newContext({locale:'ru-RU',...options});
  if(prefs)await ctx.addInitScript(v=>localStorage.setItem('tt-reader-prefs-v1',v),JSON.stringify(prefs));
  const page=await ctx.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/api/motion?*',route=>{
   // Частями, как отдаёт сервер: без этого ролик нельзя продолжить с середины.
   const [,from,to]=/bytes=(\d+)-(\d*)/.exec(route.request().headers().range??'bytes=0-'),end=to?Math.min(Number(to),loop.length-1):loop.length-1;
   return route.fulfill({status:206,contentType:'video/webm',headers:{'accept-ranges':'bytes','content-range':`bytes ${from}-${end}/${loop.length}`},body:loop.subarray(Number(from),end+1)});});
  await page.goto(base+'/?mode=listen&view=stories');await page.waitForLoadState('networkidle').catch(()=>{});await page.waitForTimeout(600);
  await (options.isMobile?page.getByRole('button',{name:'Читать'}):page.locator('.desk-grid .desk-tile-open')).first().click();
  await page.locator('.tt-reader-line').first().waitFor({timeout:15000});await page.waitForTimeout(900);
  return {ctx,page,errors};};
 const seek=async(page,n)=>{await page.evaluate(n=>{const s=document.querySelector('.tt-reader-seek input');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(s,String(n));s.dispatchEvent(new Event('input',{bubbles:true}));},n);await page.waitForTimeout(80);};
 const total=page=>page.evaluate(()=>Number(document.querySelector('.tt-reader-seek input').max)+1);
 const view=page=>page.evaluate(()=>{
  const r=e=>{const b=e.getBoundingClientRect();return {top:b.top,bottom:b.bottom,left:b.left,right:b.right};};
  const text=[...document.querySelectorAll('.tt-reader-page:not(.is-copy) .tt-reader-line')].filter(l=>l.textContent.trim());
  return {pics:[...document.querySelectorAll('.tt-reader-page:not(.is-copy) .tt-reader-picture')].map(p=>({...r(p),place:p.dataset.place,ok:p.querySelector('img').naturalWidth>0,video:!!p.querySelector('video')})),
   lines:text.map(l=>({...r(l),kind:l.className.match(/is-(num|chapter|para|title|intro)/)?.[1],text:l.textContent})),stage:r(document.querySelector('.tt-reader-stage'))};});
 const walk=async page=>{const pages=[];for(let n=0,all=await total(page);n<all;n++){await seek(page,n);pages.push(await view(page));}return pages;};
 const phone={viewport:{width:390,height:844},isMobile:true,hasTouch:true};

 for(const [name,options] of [['телефон',phone],['ПК',{viewport:{width:1440,height:900}}]]){
  const {ctx,page,errors}=await open(options);
  const withPanels=(await walk(page)).map(p=>p.lines.map(l=>l.text).join('|'));
  await page.mouse.click(options.viewport.width/2,options.viewport.height/2);await page.waitForTimeout(500);
  const pages=await walk(page);
  assert.deepEqual(pages.map(p=>p.lines.map(l=>l.text).join('|')),withPanels,name+': с панелями и без них рассказ разбит на страницы по-разному');
  const shown=pages.flatMap(p=>p.pics);
  assert.deepEqual(shown.map(p=>p.place),['chapter','page','chapter'],name+': в читалке не три иллюстрации по порядку');
  assert.ok(shown.every(p=>p.ok),name+': иллюстрация не загрузилась');
  const told=pages.flatMap(p=>p.lines).map(l=>l.text).join(' ').replace(/\s+/g,' ');
  assert.equal(told,('Плот Короткая история. '+text.replace(/^([IVX]+)\. /gm,'$1 ')).replace(/\s+/g,' '),name+': в страницах потерян или переставлен текст');
  for(const p of pages)for(const pic of p.pics)for(const line of p.lines){
   const over=Math.min(pic.bottom,line.bottom)-Math.max(pic.top,line.top),side=Math.min(pic.right,line.right)-Math.max(pic.left,line.left);
   assert.ok(over<=1||side<=0,name+': картинка легла на строку «'+line.text+'»');}
  for(const p of pages)for(const head of p.lines.filter(l=>l.kind==='chapter')){
   const same=p.lines.filter(l=>l.left<head.right&&l.right>head.left&&l.top<head.top-1);
   assert.ok(same.every(l=>l.kind==='num'),name+': над названием главы на той же странице стоит текст');}
  const page2=pages.find(p=>p.pics.some(x=>x.place==='page'));
  if(options.isMobile){const pic=page2.pics[0],s=page2.stage;
   assert.ok(pic.left<=s.left&&pic.right>=s.right&&pic.top<=s.top+1&&pic.bottom>=s.bottom-1,'телефон: картинка на всю страницу не закрывает экран: '+JSON.stringify(pic));
   const head=pages.flatMap(p=>p.pics)[0];assert.ok(head.top<=s.top+1&&head.left<=s.left&&head.right>=s.right,'телефон: картинка главы не доходит до краёв экрана');}
  assert.deepEqual(errors,[],name+': ошибки страницы: '+errors.join('; '));
  await ctx.close();
 }

 // Лист при обороте — точная копия страницы, вместе с картинкой и движением.
 for(const theme of ['night','day']){
  const {ctx,page,errors}=await open({...phone,deviceScaleFactor:2},{theme});
  await page.mouse.click(195,420);await page.waitForTimeout(500);
  const box={x:0,y:8,w:780,h:1600};
  // Заводим лист и возвращаем палец в начало: лист на холсте, но ещё ровный.
  const grab=async()=>{await page.mouse.move(300,500);await page.mouse.down();await page.mouse.move(294,500);await page.waitForFunction(()=>document.querySelector('.tt-reader-gl')?.dataset.on==='yes',null,{timeout:5000});await page.mouse.move(300,500);await page.waitForTimeout(60);};
  for(let n=0,all=await total(page);n<all-1;n++){
   await seek(page,n);const now=await view(page);if(!now.pics.length||now.pics[0].video)continue;
   await page.waitForTimeout(700);const rest=await page.screenshot();
   await grab();const bent=await page.screenshot();
   if(process.env.TT_SHOTS)for(const [k,s] of [['rest',rest],['bent',bent]])await (await import('node:fs/promises')).writeFile(path.join(process.env.TT_SHOTS,`pictures-${theme}-${n}-${k}.png`),s);
   // Абсолютная разница зависит от шрифтов машины и сглаживания, поэтому
   // главное — сдвиг: лучше всего лист обязан совпадать ровно на своём месте.
   const off=[];for(const dy of [-3,-2,-1,0,1,2,3])off.push([dy,await diff(page,rest,bent,box,dy)]);
   const best=off.reduce((a,b)=>b[1]<a[1]?b:a);if(process.env.TT_SHOTS)console.log(theme,n,off.map(([dy,v])=>dy+':'+v.toFixed(2)).join(' '));
   assert.ok(best[0]===0&&best[1]<6,`${theme}: лист при обороте не совпал со страницей ${n+1}: `+off.map(([dy,v])=>dy+':'+v.toFixed(2)).join(' '));
   await page.mouse.up();await page.waitForTimeout(700);
  }
  const all=await total(page);let live=-1;
  for(let n=0;n<all&&live<0;n++){await seek(page,n);if((await view(page)).pics[0]?.video)live=n;}
  assert.ok(live>0,theme+': живая иллюстрация не появилась');
  const moving=()=>page.evaluate(()=>{const v=document.querySelector('.tt-reader-picture video');return v&&{on:v.dataset.on,time:v.currentTime,muted:v.muted,loop:v.loop,paused:v.paused};});
  await page.waitForFunction(()=>document.querySelector('.tt-reader-picture video')?.currentTime>1.6,null,{timeout:15000});
  const state=await moving();assert.ok(state.on==='yes'&&state.muted&&state.loop&&!state.paused,theme+': движение не идёт: '+JSON.stringify(state));
  // Движение останавливаем на показанном кадре: снимок и палец — это два
  // шага, и на медленной машине петля успевала уйти вперёд на полсекунды.
  // Проверка падала, хотя лист уходил ровно с тем кадром, что был в тот миг.
  await page.evaluate(()=>document.querySelector('.tt-reader-picture video').pause());await page.waitForTimeout(150);
  const stopped=(await moving()).time;
  const picture={x:0,y:8,w:780,h:240},live1=await page.screenshot();
  await grab();const bent=await page.screenshot();
  const off=await diff(page,live1,bent,picture);
  assert.ok(off<9,`${theme}: лист ушёл не с тем кадром, который был на экране: разница ${off.toFixed(2)}`);
  // Отпустили — страница легла обратно и движение продолжилось, а не началось заново.
  await page.mouse.up();
  await page.waitForFunction(()=>document.querySelector('.tt-reader-gl')?.dataset.on==='no',null,{timeout:5000});
  const back=await page.screenshot();
  // Петля уже могла пойти дальше: яркость клипа растёт на 22 за секунду.
  const gone=Math.max(0,((await moving())?.time??stopped)-stopped);
  assert.ok(await diff(page,bent,back,picture)<9+22*gone,theme+': страница легла обратно с другим кадром');
  await page.waitForFunction(()=>document.querySelector('.tt-reader-picture video')?.dataset.on==='yes',null,{timeout:8000});
  assert.ok((await moving()).time>=1.5,theme+': после возврата страницы движение началось сначала');
  // Выключатель в настройках чтения.
  if(theme==='night'){
   await page.mouse.click(195,420);await page.waitForTimeout(400);
   await page.locator('.tt-reader-top [aria-label="Настройки чтения"]').click();
   await page.locator('.tt-reader-row',{hasText:'Живые иллюстрации'}).click();await page.waitForTimeout(300);
   assert.equal(await page.locator('.tt-reader-picture video').count(),0,'выключатель не остановил движение');
   assert.equal(await page.locator('.tt-reader-picture img').count(),1,'вместе с движением пропал и рисунок');}
  assert.deepEqual(errors,[],theme+': ошибки страницы: '+errors.join('; '));
  await ctx.close();
 }
 // Система просит меньше движения — остаётся рисунок.
 {const {ctx,page}=await open({...phone,reducedMotion:'reduce'});
  const pages=await walk(page);assert.equal(pages.flatMap(p=>p.pics).length,3);
  assert.ok(pages.every(p=>p.pics.every(x=>!x.video)),'движение идёт, хотя система просит его убавить');
  await ctx.close();}
 console.log('PASS: иллюстрации встают к главам и на всю страницу, текст цел, черновик закрыт от чужих, лист при обороте совпадает со страницей и с кадром движения, стык петли скрыт, движение выключается');
}finally{
 await browser?.close();server.kill();
 await rm(dir,{recursive:true,force:true});
}
