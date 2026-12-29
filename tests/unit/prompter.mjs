#!/usr/bin/env node
/**
 * Суфлёр: разбор сценария и расчёт хода (lib/prompter.ts).
 *
 * Прежний суфлёр подвёл в одном: «Старт» шёл, а текст стоял. Здесь
 * проверяется то, из чего складывается ход, — время слов, остановки, путь
 * строки, конец сцены — и то, что файл прежнего суфлёра читается целиком.
 */
import assert from 'node:assert/strict';
import path from 'node:path';
import {build} from 'esbuild';
const root=path.resolve(import.meta.dirname,'..','..');
const {outputFiles}=await build({entryPoints:[path.join(root,'lib/prompter.ts')],bundle:true,write:false,format:'esm'});
const m=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
let passed=0;const test=(name,fn)=>{fn();passed++;console.log('PASS '+name);};
const near=(a,b,msg,by=.01)=>assert.ok(Math.abs(a-b)<=by,`${msg}: ${a} вместо ${b}`);

const SOURCE=`# Проба
## 01 · Берег (7 с)
Лодка стоит у берега. / Ветер **стих**.
[Камера ниже.]
В КАДРЕ: Кто её // оставил?
##? 01Б · Другое начало
Запасная строка.
## 02 · Лес
ТИТР: День второй
Тропа уходит вверх.`;
const scenes=m.parseScript(SOURCE);

test('сцены, реплики, ремарки и титры узнаются по записи',()=>{
 assert.deepEqual(scenes.map(s=>[s.n,s.title,s.silent,s.optional]),[['01','Берег',7,false],['01Б','Другое начало',0,true],['02','Лес',0,false]]);
 assert.deepEqual(scenes[0].lines.map(l=>l.kind),['voice','note','host']);
 assert.deepEqual(scenes[2].lines.map(l=>l.kind),['card','voice']);
});
test('запись и обратный разбор дают тот же сценарий',()=>assert.deepEqual(m.parseScript(m.scriptText(scenes)),scenes));
test('вслух не читаемое не считается словами',()=>assert.equal(m.wordCount(m.pick(scenes,'all')),4+2+3+3));
test('запасная сцена не входит в весь текст, но открывается отдельно',()=>{
 assert.deepEqual(m.pick(scenes,'all').map(s=>s.n),['01','02']);
 assert.deepEqual(m.pick(scenes,'s1').map(s=>s.n),['01Б']);
 assert.deepEqual(m.pick(scenes,'host').flatMap(s=>s.lines.map(l=>l.kind)),['host']);
});
test('паузы, ударения и кавычки не попадают в слова',()=>{
 const x=m.tokens('Он сказал: «Да» — и **встал**. // Ушёл / молча');
 assert.deepEqual(x.filter(t=>t.type==='word').map(t=>t.text),['Он','сказал:','«Да»\u00a0—','и','встал.','Ушёл','молча']);
 assert.deepEqual(x.filter(t=>t.type==='pause').map(t=>t.long),[true,false]);
 assert.equal(x.find(t=>t.text==='встал.').strong,true);
});

const all=m.pick(scenes,'all'),line=m.timeline(all,120);
test('темп держится с учётом пауз: 12 слов при 120 сл/мин — 6 секунд',()=>near(line.duration,6,'длина'));
test('время слов идёт только вперёд',()=>{for(let i=1;i<line.words.length;i++)assert.ok(line.words[i].t>=line.words[i-1].t+line.words[i-1].d-1e-9,'слово '+i+' началось раньше конца предыдущего');});
test('длинные остановки растягивают паузы, а не речь',()=>{
 const long=m.timeline(all,120,1.6);
 near(long.words[3].d,line.words[3].d,'длина слова');assert.ok(long.duration>line.duration+.5,'паузы не выросли');
});
test('// дольше, чем /',()=>{
 const gap=(l,i)=>l.words[i+1].t-l.words[i].t-l.words[i].d,x=m.timeline(m.parseScript('Раз / два // три'),120);
 assert.ok(gap(x,1)>gap(x,0)*2,'длинная пауза не длиннее короткой');
});

const run=(over={})=>({...m.FRESH,script:'a',playing:true,...over});
test('пауза держит место, старт двигает, отсчёт задерживает',()=>{
 near(m.timeNow(run({playing:false,at:2}),50,line).t,2,'на паузе');
 near(m.timeNow(run({at:1}),1.5,line).t,2.5,'на ходу');
 const n=m.timeNow(run({at:1,lead:3}),2,line);near(n.t,1,'во время отсчёта');near(n.lead,1,'осталось до старта');
});
test('«ждать меня» останавливает на конце сцены и пускает дальше',()=>{
 const gate=line.gates[0],n=m.timeNow(run({hold:true}),99,line);
 near(n.t,gate,'граница');assert.equal(n.held,true);assert.equal(n.ended,false);
 const next=m.timeNow(run({hold:true,at:gate+.02}),99,line);near(next.t,line.duration,'после границы');assert.equal(next.ended,true);
});
test('после паузы — с начала фразы, а дочитанная фраза не повторяется',()=>{
 const from=line.phrases[1],last=line.words.findIndex(w=>w.t>=from-1e-9)+1;
 near(m.resumeAt(line,line.words[last].t+.01),from,'середина фразы');
 const end=line.words[last].t+line.words[last].d+.01;near(m.resumeAt(line,end),end,'фраза дочитана');
});
test('стрелки ходят по фразам',()=>{
 assert.equal(m.phraseStep(line,0,1),line.phrases[1]);
 assert.equal(m.phraseStep(line,line.phrases[2]+.1,-1),line.phrases[1]);
 assert.equal(m.phraseStep(line,line.duration,1),line.duration);
});
test('смена темпа на ходу оставляет то же слово',()=>{
 const fast=m.timeline(all,180,1.6);
 for(const i of [0,4,9]){const t=line.words[i].t+line.words[i].d/2,to=m.carry(line,fast,t);assert.equal(m.wordAt(fast,to),i);}
});

// По три слова в строке экрана.
const rows=line.words.map((_,i)=>({top:Math.floor(i/3)*100,height:80})),knots=m.path(line,rows);
test('путь текста не идёт назад и каждое слово читается на строке чтения',()=>{
 for(let i=1;i<knots.length;i++)assert.ok(knots[i].y>=knots[i-1].y-1e-9&&knots[i].t>=knots[i-1].t-1e-9,'путь пошёл назад в точке '+i);
 line.words.forEach((w,i)=>{const y=m.yAt(knots,w.t+w.d/2);assert.ok(y>=rows[i].top-1&&y<=rows[i].top+80,`слово ${i}: строка ${rows[i].top}, а чтение на ${y}`);});
});
test('на паузе внутри строки текст стоит',()=>{
 const l=m.timeline(m.parseScript('Раз два // три'),120),k=m.path(l,l.words.map(()=>({top:0,height:80})));
 const a=l.words[1].t+l.words[1].d;near(m.yAt(k,a+.1),m.yAt(k,l.words[2].t-.1),'на паузе поехал');
});
test('место по высоте и по времени обратимы',()=>{const t=line.words[4].t+.05;near(m.timeAtY(knots,m.yAt(knots,t)),t,'время',.02);});

test('файл прежнего суфлёра читается, код из него не исполняется',()=>{
 const parts=[{n:'01',title:'Берег ] }',pause:7,lines:[['З','Лодка «Мир». / Тихо'],['!','Камера'],['В','Кто?'],['Т','День 1']]},{n:'02',title:'Лес',pause:0,lines:[['З','Тропа.']]}];
 const alt={n:'01Б',title:'Другое',pause:5,lines:[['В','Иначе.']]};
 const html=`<!DOCTYPE html><html><title>True Thrills • Проба • Суфлёр</title><script>throw new Error('исполнен');const parts=${JSON.stringify(parts)};\nconst alt=${JSON.stringify(alt)};let i=0;</script></html>`;
 const got=m.importScript(html);assert.equal(got.title,'Проба');
 const back=m.parseScript(got.body);
 assert.deepEqual(back.map(s=>[s.n,s.title,s.silent,s.optional]),[['01','Берег ] }',7,false],['01Б','Другое',5,true],['02','Лес',0,false]]);
 assert.deepEqual(back[0].lines.map(l=>l.kind),['voice','note','host','card']);
});
test('чужая страница и пустой файл — не сценарий',()=>{
 assert.equal(m.importScript('<html><script>const parts=[1,2</script></html>'),null);
 assert.equal(m.importScript('<html><p>Текст</p></html>'),null);
 assert.equal(m.importScript('  \n'),null);
});
test('испорченное состояние приводится к допустимому',()=>{
 const s=m.parseState({script:5,part:'x',at:NaN,wpm:9999,stops:7,playing:'yes',lead:-1});
 assert.deepEqual(s,{...m.FRESH,wpm:m.WPM_MAX});
});
console.log(`\n${passed} проверок суфлёра пройдено.`);
