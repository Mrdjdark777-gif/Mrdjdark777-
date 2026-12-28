/**
 * Суфлёр: разбор сценария и расчёт хода текста. Чистая логика без DOM.
 *
 * Прежний суфлёр (отдельный HTML-файл) двигал текст с одной скоростью на весь
 * сценарий и не знал про паузы, а «Старт» запускал только таймер. Здесь у
 * каждого слова и у каждой остановки есть своё время, поэтому:
 * - текст идёт ровно и стоит там, где в сценарии стоит пауза;
 * - ПК и планшет показывают одно и то же место: им хватает общего времени.
 *
 * Запись сценария — обычный текст:
 *   ## 01 · Название сцены (7 с)      сцена; в скобках — секунды без речи
 *   ##? 01Б · Другое начало           запасная сцена, в «Весь текст» не входит
 *   Обычная строка                    голос за кадром
 *   В КАДРЕ: строка                   реплика ведущего
 *   [строка]                          ремарка, вслух не читается
 *   ТИТР: строка                      титр, вслух не читается
 *   /  короткая пауза, //  длинная, **слово**  ударение
 */
export type LineKind='voice'|'host'|'note'|'card';
export type Line={kind:LineKind;text:string};
export type Scene={n:string;title:string;silent:number;optional:boolean;lines:Line[]};
export const SCRIPT_MAX=200_000;

const HEAD=/^##(\?)?\s+(.+)$/;
const SILENT=/\s*\((?:без речи\s*)?(\d{1,3})\s*[сs]\)\s*$/i;

export function parseScript(source:string):Scene[]{
 const scenes:Scene[]=[];
 const open=(n:string,title:string,silent=0,optional=false)=>{const s:Scene={n,title,silent,optional,lines:[]};scenes.push(s);return s;};
 for(const raw of source.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').split('\n')){
  const line=raw.trim();if(!line)continue;
  const head=HEAD.exec(line);
  if(head){
   let name=head[2].trim(),silent=0;const quiet=SILENT.exec(name);
   if(quiet){silent=Number(quiet[1]);name=name.slice(0,quiet.index).trim();}
   const cut=name.search(/\s[·•—|]\s/);
   if(cut>0)open(name.slice(0,cut).trim(),name.slice(cut+3).trim(),silent,!!head[1]);
   else open(String(scenes.length+1),name,silent,!!head[1]);
   continue;
  }
  if(/^#\s/.test(line))continue;
  const scene=scenes[scenes.length-1]??open('1','');
  const host=/^(?:\*\*)?(?:В КАДРЕ|ВЕДУЩИЙ)\s*:(?:\*\*)?\s*/i.exec(line);
  const card=/^(?:\*\*)?ТИТР(?:\s*\([^)]*\))?\s*:(?:\*\*)?\s*/i.exec(line);
  const remark=/^(?:\*Ремарка:\*|Ремарка:)\s*/i.exec(line);
  const boxed=/^\[(.*)\]$/.exec(line);
  const [kind,text]:[LineKind,string]=host?['host',line.slice(host[0].length)]:card?['card',line.slice(card[0].length)]:remark?['note',line.slice(remark[0].length)]:boxed?['note',boxed[1]]:['voice',line];
  if(text.trim())scene.lines.push({kind,text:text.trim()});
 }
 return scenes.filter(s=>s.lines.length);
}

export function scriptText(scenes:Scene[]){
 return scenes.map(s=>['##'+(s.optional?'?':'')+' '+s.n+(s.title?' · '+s.title:'')+(s.silent?` (${s.silent} с)`:''),
  ...s.lines.map(l=>l.kind==='host'?'В КАДРЕ: '+l.text:l.kind==='note'?'['+l.text+']':l.kind==='card'?'ТИТР: '+l.text:l.text)].join('\n\n')).join('\n\n\n');
}

/** JSON-значение, начинающееся в позиции at: длина нужна потому, что в файле после него идёт код. */
function jsonAt(source:string,at:number):unknown{
 let depth=0,quoted=false;
 for(let i=at;i<source.length;i++){
  const c=source[i];
  if(quoted){if(c==='\\')i++;else if(c==='"')quoted=false;continue;}
  if(c==='"')quoted=true;
  else if(c==='['||c==='{')depth++;
  else if((c===']'||c==='}')&&--depth===0)return JSON.parse(source.slice(at,i+1));
 }
 throw new Error('unterminated');
}
type OldBlock={n?:unknown;title?:unknown;pause?:unknown;lines?:unknown};
const OLD_KIND:Record<string,LineKind>={'З':'voice','В':'host','!':'note','Т':'card'};
function oldScene(b:OldBlock,optional=false):Scene{
 const lines=(Array.isArray(b.lines)?b.lines:[]).flatMap((l:unknown)=>{
  const [k,text]=Array.isArray(l)?l:[];const kind=OLD_KIND[String(k)];
  return kind&&typeof text==='string'?text.split('\n').filter(x=>x.trim()).map(x=>({kind,text:x.trim()})):[];
 });
 return {n:String(b.n??''),title:String(b.title??''),silent:Math.max(0,Number(b.pause)||0),optional,lines};
}
/**
 * Файл с диска: прежний суфлёр (.html) или обычный текст. Код из HTML не
 * исполняется — из него достаётся только JSON со сценарием. null — в файле
 * нет сценария, который мы умеем читать.
 */
export function importScript(source:string):{title:string;body:string}|null{
 const page=/<script|<html|<!doctype/i.test(source.slice(0,4000));
 if(!page){const scenes=parseScript(source);return scenes.length?{title:(/^#\s+(.+)$/m.exec(source)?.[1]??'').trim(),body:source.trim()}:null;}
 const start=/const\s+parts\s*=\s*(?=\[)/.exec(source);if(!start)return null;
 try{
  const parts=jsonAt(source,start.index+start[0].length);
  if(!Array.isArray(parts))return null;
  const scenes=parts.map(p=>oldScene(p as OldBlock));
  const alt=/const\s+alt\s*=\s*(?=\{)/.exec(source);
  if(alt){const other=oldScene(jsonAt(source,alt.index+alt[0].length) as OldBlock,true);if(other.lines.length)scenes.splice(1,0,other);}
  const body=scriptText(scenes.filter(s=>s.lines.length));if(!body)return null;
  const title=(/<title>([^<]*)<\/title>/i.exec(source)?.[1]??'').replace(/True Thrills|Суфл[её]р/gi,'').split(/[•·|]/).map(x=>x.trim()).filter(Boolean).join(' ');
  return {title,body};
 }catch{return null;}
}

export type Token={type:'word';text:string;strong:boolean}|{type:'pause';long:boolean};
/** Слова и паузы строки. Одинокое тире пристаёт к слову слева: само по себе оно не читается. */
export function tokens(text:string):Token[]{
 const out:Token[]=[];let strong=false,open='';
 for(const part of text.split(/(\*\*|\/\/|\/|\s+)/)){
  if(!part||/^\s+$/.test(part))continue;
  if(part==='**'){strong=!strong;continue;}
  if(part==='//'||part==='/'){
   const last=out[out.length-1];
   if(last?.type==='pause')last.long=last.long||part==='//';else out.push({type:'pause',long:part==='//'});
   continue;
  }
  const last=out[out.length-1];
  if(/^[«„“(]+$/.test(part)){open+=part;continue;}
  if(!/[\p{L}\p{N}]/u.test(part)&&last?.type==='word'){last.text+=(/^[—–-]/.test(part)?'\u00a0':'')+part;continue;}
  out.push({type:'word',text:open+part,strong});open='';
 }
 return out;
}
export const wordCount=(scenes:Scene[])=>scenes.reduce((n,s)=>n+s.lines.filter(spoken).reduce((k,l)=>k+tokens(l.text).filter(x=>x.type==='word').length,0),0);
export const spoken=(l:Line)=>l.kind==='voice'||l.kind==='host';

/** Что читать: весь текст, только реплики в кадре или одна сцена («3» — по порядку). */
export type Part='all'|'host'|`s${number}`;
export function pick(scenes:Scene[],part:Part):Scene[]{
 if(part==='all')return scenes.filter(s=>!s.optional);
 if(part==='host')return scenes.filter(s=>!s.optional).map(s=>({...s,lines:s.lines.filter(l=>l.kind==='host')})).filter(s=>s.lines.length);
 const one=scenes[Number(part.slice(1))];return one?[one]:scenes.filter(s=>!s.optional);
}
export const isPart=(v:unknown):v is Part=>typeof v==='string'&&/^(all|host|s\d{1,3})$/.test(v);

export type Word={t:number;d:number;scene:number;line:number;token:number};
export type Timeline={words:Word[];/** начала фраз: сюда прыгают «вперёд» и «назад» */phrases:number[];/** концы сцен, кроме последней */gates:number[];sceneAt:number[];duration:number};

// Остановки в долях слова. При темпе 120 слово — полсекунды, значит короткая
// пауза около 0,5 с, длинная — 1,25 с. Они входят в заданный темп: сценарий
// на 1685 слов при 120 сл/мин занимает те же 14 минут, что и в плане.
const SHORT=1,LONG=2.5,SENTENCE=.35,PARAGRAPH=.8,SCENE=4;
/** Длинное слово и читается дольше: «береговая» — не то же, что «и». */
const weight=(w:string)=>{const n=(w.match(/[\p{L}\p{N}]/gu)??[]).length;return .35+Math.min(n,16)*.115;};

/**
 * Время каждого слова. stops — множитель остановок: 1 держит общий темп wpm,
 * больше — паузы длиннее, а скорость речи между ними прежняя.
 */
export function timeline(scenes:Scene[],wpm:number,stops=1):Timeline{
 type Step={word?:Omit<Word,'t'|'d'>;w:number;stop?:boolean;phrase?:boolean;gate?:boolean;scene?:boolean};
 const steps:Step[]=[];let speech=0,rest=0,count=0;
 const stop=(w:number,extra:Partial<Step>={})=>{rest+=w;steps.push({w,stop:true,...extra});};
 scenes.forEach((s,si)=>{
  const lines=s.lines.map((l,li)=>({l,li})).filter(x=>spoken(x.l));
  let first=true;
  lines.forEach(({l,li},at)=>{
   let phrase=true;const list=tokens(l.text);
   list.forEach((x,ti)=>{
    if(x.type==='pause'){stop(x.long?LONG:SHORT);phrase=true;return;}
    const w=weight(x.text);speech+=w;count++;
    steps.push({word:{scene:si,line:li,token:ti},w,phrase,scene:first});phrase=first=false;
    if(/[.!?…]["»”)]*(?:\u00a0[—–-])?$/.test(x.text)&&ti<list.length-1&&list[ti+1].type==='word')stop(SENTENCE);
   });
   if(at<lines.length-1)stop(PARAGRAPH);
  });
  if(lines.length&&scenes.slice(si+1).some(n=>n.lines.some(spoken)))stop(SCENE,{gate:true});
 });
 const unit=speech+rest?count*60/Math.max(1,wpm)/(speech+rest):0;
 const out:Timeline={words:[],phrases:[],gates:[],sceneAt:[],duration:0};let t=0;
 for(const s of steps){
  if(s.gate)out.gates.push(t);
  if(s.word){
   if(s.phrase)out.phrases.push(t);
   if(s.scene)out.sceneAt[s.word.scene]=t;
   out.words.push({...s.word,t,d:s.w*unit});
  }
  t+=s.w*unit*(s.stop?stops:1);
 }
 out.duration=t;return out;
}
/** Слово, которое читают в момент t (или последнее прочитанное, если сейчас остановка). */
export function wordAt(line:Timeline,t:number){
 let lo=0,hi=line.words.length-1,at=0;
 while(lo<=hi){const mid=(lo+hi)>>1;if(line.words[mid].t<=t){at=mid;lo=mid+1;}else hi=mid-1;}
 return at;
}
/** Сосед по фразам. «Назад» в начале фразы ведёт к предыдущей, а в середине — к её началу. */
export function phraseStep(line:Timeline,t:number,by:1|-1){
 if(by>0)return line.phrases.find(p=>p>t+.02)??line.duration;
 return [...line.phrases].reverse().find(p=>p<t-.6)??0;
}

/**
 * Откуда продолжать после остановки: с начала фразы, на которой запнулся, —
 * иначе дубль начнётся с середины слова. Если фраза уже дочитана — с места.
 */
export function resumeAt(line:Timeline,t:number){
 const from=[...line.phrases].reverse().find(p=>p<=t+.001);if(from===undefined)return 0;
 const next=line.phrases.find(p=>p>t+.001)??Infinity;
 return line.words.some(w=>w.t<next&&w.t+w.d>t+.001)?from:t;
}
/** То же место в пересчитанном тексте: темп поменяли на ходу, а слово осталось. */
export function carry(from:Timeline,to:Timeline,t:number){
 if(!from.words.length||from.words.length!==to.words.length)return 0;
 const i=wordAt(from,t),w=from.words[i],n=to.words[i],k=(t-w.t)/w.d;
 if(k<=1)return n.t+Math.max(0,k)*n.d;
 const a=w.t+w.d,b=from.words[i+1]?.t??from.duration,c=n.t+n.d,d=to.words[i+1]?.t??to.duration;
 return b>a?c+(d-c)*Math.min(1,(t-a)/(b-a)):c;
}

/** Общее состояние суфлёра: его ведёт сервер, а показывают ПК и планшет. */
export type PrompterState={script:string;/** правка сценария: сменилась — второй экран перечитывает текст */edition:number;part:Part;playing:boolean;/** секунда текста в момент команды */at:number;/** отсчёт перед стартом, с */lead:number;wpm:number;stops:number;/** ждать меня в конце сцены */hold:boolean;notes:boolean};
export const WPM_MIN=80,WPM_MAX=200,STOPS=[.6,1,1.6] as const,LEAD=3;
export const FRESH:PrompterState={script:'',edition:0,part:'all',playing:false,at:0,lead:0,wpm:120,stops:1,hold:false,notes:false};
/** Чужие и испорченные значения не проходят: состояние приходит по сети и из памяти браузера. */
export function parseState(v:unknown):PrompterState{
 const d=(v&&typeof v==='object'?v:{}) as Record<string,unknown>;
 const num=(x:unknown,min:number,max:number,def:number)=>typeof x==='number'&&Number.isFinite(x)?Math.min(max,Math.max(min,x)):def;
 return {script:typeof d.script==='string'?d.script.slice(0,64):'',edition:num(d.edition,0,Number.MAX_SAFE_INTEGER,0),part:isPart(d.part)?d.part:'all',playing:d.playing===true,at:num(d.at,0,86400,0),lead:num(d.lead,0,10,0),
  wpm:Math.round(num(d.wpm,WPM_MIN,WPM_MAX,120)),stops:(STOPS as readonly unknown[]).includes(d.stops)?d.stops as number:1,hold:d.hold===true,notes:d.notes===true};
}
/**
 * Где текст сейчас. passed — сколько секунд прошло с команды. Конец сцены в
 * режиме «ждать меня» — такая же граница, как конец текста: оба экрана
 * останавливаются на ней сами, без отдельной команды по сети.
 */
export function timeNow(s:PrompterState,passed:number,line:Timeline){
 if(!s.playing)return {t:Math.min(s.at,line.duration),lead:0,held:false,ended:s.at>=line.duration&&line.duration>0};
 const lead=Math.max(0,s.lead-passed),raw=s.at+Math.max(0,passed-s.lead);
 const gate=s.hold?line.gates.find(g=>g>s.at+.01):undefined;
 const limit=Math.min(gate??Infinity,line.duration),t=Math.min(raw,limit);
 return {t,lead,held:gate!==undefined&&t>=gate&&gate<line.duration,ended:t>=line.duration};
}

/** Точка пути: в момент t строка чтения стоит на высоте y. */
export type Knot={t:number;y:number};
/**
 * Путь текста по высоте. rows — строка на экране для каждого слова (верх и
 * высота). Пока слова строки звучат, текст ровно проходит её высоту; на
 * остановке стоит, а к следующей строке подъезжает во второй половине паузы,
 * чтобы первое слово уже было на месте.
 */
export function path(line:Timeline,rows:{top:number;height:number}[]):Knot[]{
 const out:Knot[]=[],w=line.words;
 for(let i=0;i<w.length;){
  let j=i,speech=0;while(j<w.length&&rows[j].top===rows[i].top){speech+=w[j].d;j++;}
  let done=0;const next=rows[j]?.top,step=next!==undefined?Math.min(rows[i].height,next-rows[i].top):0;
  for(let k=i;k<j;k++){
   out.push({t:w[k].t,y:rows[i].top+step*done/speech});done+=w[k].d;
   const y=rows[i].top+step*done/speech,end=w[k].t+w[k].d;out.push({t:end,y});
   const after=w[k+1];
   if(after&&after.t-end>.05){const go=Math.max(end,after.t-Math.min(.9,(after.t-end)*.5+.05));out.push({t:go,y});}
  }
  i=j;
 }
 return out;
}
const between=(a:number,b:number,k:number)=>a+(b-a)*k;
function lookup(knots:Knot[],value:number,by:'t'|'y',get:'t'|'y'){
 if(!knots.length)return 0;
 let lo=0,hi=knots.length-1;if(value<=knots[0][by])return knots[0][get];if(value>=knots[hi][by])return knots[hi][get];
 while(hi-lo>1){const mid=(lo+hi)>>1;if(knots[mid][by]<=value)lo=mid;else hi=mid;}
 const span=knots[hi][by]-knots[lo][by];return span>0?between(knots[lo][get],knots[hi][get],(value-knots[lo][by])/span):knots[hi][get];
}
export const yAt=(k:Knot[],t:number)=>lookup(k,t,'t','y');
export const timeAtY=(k:Knot[],y:number)=>lookup(k,y,'y','t');
