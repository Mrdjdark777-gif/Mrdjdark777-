/**
 * Суфлёр на сервере: /api/prompter.
 *
 * Здесь лежат тексты ещё не вышедших фильмов, поэтому главное — что их не
 * видит никто, кроме автора: ни этим маршрутом, ни общим каталогом. И второе —
 * связь двух экранов: команда с ПК доходит до планшета сразу, а не при
 * следующем опросе.
 */
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {execFileSync} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import path from 'node:path';
import {pathToFileURL} from 'node:url';
const root=process.cwd(),dir=await mkdtemp(path.join(root,'.test-tmp-prompter-'));
process.env.NODE_ENV='test';process.env.DATABASE_PATH=path.join(dir,'db.sqlite');
process.env.STORAGE_DIR=path.join(dir,'storage');process.env.THUMB_DIR=path.join(dir,'thumbs');
process.env.SESSION_SECRET='prompter-secret-0123456789abcdef';
let db;
try{
 execFileSync('npx',['drizzle-kit','migrate'],{stdio:'ignore'});
 const outfile=path.join(dir,'routes.mjs');
 await build({stdin:{contents:`export * as prompter from './app/api/prompter/route.ts';export * as library from './app/api/library/route.ts';export * as session from './lib/auth.ts';export {getDb} from './db/index.ts';`,resolveDir:root},outfile,bundle:true,format:'esm',platform:'node',packages:'external',tsconfig:'tsconfig.json'});
 const m=await import(pathToFileURL(outfile).href);db=m.getDb().$client;
 const origin='https://prompter.test',cookie=m.session.createSessionCookie(new Request(origin)).split(';')[0];
 const call=async(q,d,owner=true,extra={})=>{
  const r=await m.prompter[d?'POST':'GET'](new Request(origin+'/api/prompter'+q,{method:d?'POST':'GET',...(d?{body:JSON.stringify(d)}:{}),headers:{host:'prompter.test','content-type':'application/json',...(owner?{cookie}:{}),...extra}}));
  return {status:r.status,...await r.json()};
 };
 assert.equal((await m.library.POST(new Request(origin+'/api/library',{method:'POST',body:JSON.stringify({action:'setup'}),headers:{host:'prompter.test','content-type':'application/json',cookie}}))).status,200);

 const SECRET='Тайная строка будущего фильма.';
 const made=await call('',{action:'save',title:'Проба',body:'## 01 · Начало\n'+SECRET});
 assert.equal(made.status,200,JSON.stringify(made));const id=made.script.id;
 assert.deepEqual((await call('')).scripts.map(s=>[s.id,s.title,'body' in s]),[[id,'Проба',false]]);
 assert.equal((await call('?id='+id)).script.body.includes(SECRET),true);

 // Слушатель: ни списка, ни текста, ни места чтения, ни команды.
 for(const q of ['','?id='+id,'?since=0'])assert.equal((await call(q,undefined,false)).status,403,'слушателю открыт /api/prompter'+q);
 for(const d of [{action:'state',state:{}},{action:'save',title:'x',body:'y'},{action:'delete',id}])assert.notEqual((await call('',d,false)).status,200,'слушатель выполнил '+d.action);
 assert.notEqual((await call('',{action:'delete',id},true,{origin:'https://evil.test'})).status,200,'чужой сайт удалил сценарий от имени автора');
 for(const own of [false,true]){
  const r=await m.library.GET(new Request(origin+'/api/library',{headers:{host:'prompter.test',...(own?{cookie}:{})}}));
  assert.equal((await r.text()).includes('Тайная'),false,'сценарий попал в общий каталог');
 }

 // Правка и отказы.
 const edited=await call('',{action:'save',id,title:'Проба 2',body:'Новый текст.'});assert.equal(edited.script.title,'Проба 2');
 assert.ok(edited.script.updatedAt>=made.script.updatedAt);
 assert.equal((await call('',{action:'save',title:'',body:'Текст'})).error,'#err.titleLength');
 assert.equal((await call('',{action:'save',title:'Пусто',body:'## 01 · Одна сцена без текста'})).error,'#err.scriptEmpty');
 assert.equal((await call('',{action:'save',title:'Длинно',body:'Слово '.repeat(40000)})).error,'#err.scriptTooLong');
 assert.notEqual((await call('',{action:'save',id:'nope',title:'Нет',body:'Текст'})).status,200);

 // Два экрана.
 const start=await call('?since=0&from=tablet01');assert.equal(start.from,'','до первой команды автор команды не указан');
 const waiting=call(`?since=${start.rev}&from=tablet01`),t0=performance.now();
 await new Promise(r=>setTimeout(r,150));
 const sent=await call('',{action:'state',from:'desk0001',age:1,state:{script:id,playing:true,at:12.5,wpm:130}});
 const got=await waiting,took=performance.now()-t0;
 assert.ok(took<1500,'команда шла до второго экрана '+Math.round(took)+' мс');
 assert.equal(got.rev,sent.rev);assert.equal(got.from,'desk0001');assert.equal(got.state.at,12.5);assert.equal(got.state.wpm,130);assert.equal(got.state.playing,true);
 assert.ok(got.passed>=1&&got.passed<2,'задержка отправки не учтена: '+got.passed);
 assert.equal(sent.others,1,'ПК не видит, что планшет на связи');
 // Переподключение: старый запрос оборван, когда новый уже ждёт, — экран на месте.
 const cut=new AbortController(),end=new AbortController();
 const ask=signal=>m.prompter.GET(new Request(origin+`/api/prompter?since=${sent.rev}&from=tablet01`,{headers:{host:'prompter.test',cookie},signal}));
 const first=ask(cut.signal);await new Promise(r=>setTimeout(r,30));const second=ask(end.signal);await new Promise(r=>setTimeout(r,30));
 cut.abort();await first;
 const back=await call('?since=0&from=desk0001');assert.equal(back.others,1,'переподключившийся планшет считается закрытым');
 end.abort();await second;
 // Ушедший экран перестаёт считаться сразу.
 const stop=new AbortController();
 const gone=m.prompter.GET(new Request(origin+`/api/prompter?since=${sent.rev}&from=tablet01`,{headers:{host:'prompter.test',cookie},signal:stop.signal}));
 await new Promise(r=>setTimeout(r,50));stop.abort();await gone;
 assert.equal((await call('',{action:'state',from:'desk0001',state:{script:id}})).others,0,'закрытый планшет всё ещё «на связи»');

 assert.equal((await call('',{action:'delete',id})).status,200);
 assert.equal((await call('?id='+id)).status,404);
 console.log('PASS prompter: сценарии и место чтения — только автору, в каталог не попадают; команда доходит до второго экрана сразу; ушедший экран не считается подключённым');
}finally{db?.close();await rm(dir,{recursive:true,force:true});}
