'use client';
import './story-reader.css';
import type { CSSProperties } from 'react';
import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState,useSyncExternalStore} from 'react';
import {ArrowLeft,Bookmark,BookmarkCheck,List,Minus,Plus,Settings2,Trash2,X} from 'lucide-react';
import {pushBackLayer,BACK_MENU} from '@/lib/back-stack';
import {useT} from '@/components/i18n-provider';
import {useUsage} from '@/hooks/use-usage';
import {useWideScreen} from '@/hooks/use-wide-screen';
import {haptic,motionSrc,pictureSrc} from '@/lib/client';
import {LivePicture,type Held} from '@/components/studio/live-picture';
import {blocksOf,paginate,type Kind,type Page,type Picture} from '@/lib/page-text';
import {createCurl,GONE,type Curl} from '@/lib/page-curl';
// Увеличение читалки (zoom в полноэкранном режиме на планшете). Замер коробки
// getBoundingClientRect даёт уже увеличенные точки, а стили и clientWidth —
// свои, неувеличенные. Делим, чтобы не смешивать одни с другими.
const zoomOf=(el:Element)=>(el as Element&{currentCSSZoom?:number}).currentCSSZoom||1;

/**
 * Читалка во весь экран, с листанием по страницам.
 *
 * Страницы считает сама читалка, а не колонки CSS. Так было не всегда: пока
 * разбивку делал браузер, границы страниц были видны, но не названы, — а изгиб
 * листа на WebGL берёт страницу картинкой, и нарисовать её можно только зная
 * состав страницы построчно. Разбор один и тот же для настоящего текста на
 * экране и для картинки: иначе на первом кадре оборота буквы дрогнули бы.
 *
 * В покое на экране настоящий текст в разметке — его можно выделить, его читает
 * экранный диктор. Холст с изгибом появляется только на время оборота.
 *
 * Место хранится долей прочитанного, а не номером страницы: сменил размер
 * шрифта — страниц стало другое количество, а доля осталась прежней.
 */

type Mark={ratio:number;text:string;at:number};
// spread — боком две страницы рядом (разворот) или одна во всю ширину.
type Prefs={size:number;theme:Theme;serif:boolean;dim:number;autoDim:boolean;spread:boolean;motion:boolean};
type Theme='day'|'sepia'|'night'|'black';
/** Переворот страницы: откуда, куда и в какую сторону гнётся лист. Насколько
 *  он согнут, в состоянии не живёт: это доля от нуля до единицы, её правит
 *  палец кадр за кадром, и держать её в состоянии значило бы перерисовывать
 *  React шестьдесят раз в секунду. */
type Flip={from:number;to:number;dir:1|-1;auto:boolean};
/** Полоса чтения: где она стоит и какой у неё шаг строки. Одна и та же мерка
 *  идёт и в разметку, и на холст. */
/**
 * Геометрия страницы на экране.
 *
 * `scale` — во сколько раз показанная страница крупнее той, по которой считалась
 * разбивка. Разбивка считается один раз, по самой тесной полосе чтения, какая
 * бывает у этой истории; когда места становится больше (ушли панели читалки, а
 * за ними системные часы Android), та же самая страница просто растягивается.
 * Иначе строк на странице становилось больше, текст перебивался заново, и на
 * полном экране человек видел уже другой кусок — ровно то, на что пожаловался
 * владелец.
 */
// width — ширина одной страницы; cols — сколько страниц рядом (боком — две),
// gap — промежуток между ними, pad — отступ строк от верха полосы в развороте.
// indent — красная строка абзаца на экране; book — книжная раскладка ПК.
type Frame={width:number;height:number;left:number;top:number;lead:number;scale:number;cols:number;gap:number;pad:number;indent:number;book:boolean;
 /** Картинки идут от края до края экрана: одна страница на телефоне. */
 bleed:boolean;
 /** Ширина сцены и сколько места над первой строкой до панели или края. */
 stage:number;over:number;
 /** То же под последней строкой: картинка на всю страницу идёт до низа. */
 under:number;
 /** Какой ширины просить картинки у сервера. Выбирается один раз: иначе
  *  поворот экрана качал бы их заново. */
 shot:number};

const THEMES:Theme[]=['day','sepia','night','black'];
const SIZES=[16,18,20,22,25,28];
/**
 * Высота строки сетки в долях размера шрифта.
 *
 * Было 1.7 — между строками оставалось столько воздуха, что страница читалась
 * разреженной, а текста на ней помещалось мало. 1.45 — обычная книжная
 * плотность: строки уже не слипаются, но и не расползаются.
 */
/** Предельная длина строки в точках — книжная мера, около 70 знаков. */
const MEASURE=680;
const LEAD=1.45;
/** Межстрочный интервал книжной раскладки на ПК: как в бумажной книге и в
 *  читалке ЛитРес — плотнее телефонного, абзацы без пустых строк. */
const LEAD_BOOK=1.38;
/**
 * Наименьшее поле слева и справа от текста, в пикселях.
 *
 * Увеличение на полном экране упиралось ровно в ширину экрана, и поля
 * съедались в ноль: сверху воздух был, по бокам буквы прижимались к самой
 * кромке. Теперь предел увеличения считается по ширине за вычетом этих полей.
 */
const SIDE=20;
const PREFS_KEY='tt-reader-prefs-v1';
const DEFAULTS:Prefs={size:20,theme:'night',serif:true,dim:0,autoDim:true,spread:true,motion:true};
/**
 * Насколько крупнее название рассказа и сколько строк сетки занимает его строка.
 *
 * Одна строка, а не две: на две строки сетки название расползалось так, что
 * между его собственными строками зияла дыра в целую строку текста — это было
 * видно на снимке. Буквы крупнее своей клетки, и это нормально для заголовка:
 * плотная выключка у крупного кегля читается как замысел, а не как теснота.
 */
const TITLE_SCALE=1.5,TITLE_ROWS=1;
/** Название главы крупнее текста, но тише названия рассказа. */
const CHAPTER_SCALE=1.4;
/** Картинка главы — не выше этой доли страницы: под ней должны поместиться
 *  название и хотя бы несколько строк. Картинка среди текста — выше. */
const CHAPTER_SHARE=.42,TEXT_SHARE=.6;
/** Какую долю картинки можно срезать, чтобы заполнить место целиком. Больше —
 *  картинка показывается вся, с полями. Вертикальный рисунок 2:3 обязан
 *  закрывать самый узкий телефон (21:9) — отсюда доля у страницы. */
const CROP={chapter:1,page:.37,text:.12} as const;
/** Лица и фигуры обычно выше середины кадра. */
const FOCUS=.4;
/** Снизу картинка главы тает в бумагу — отсюда и до низа. */
const FADE=.7;
const PICTURE_WIDTHS=[640,960,1280];

type Box={x:number;y:number;w:number;h:number};
/** Как картинка ложится в отведённое место: само место и вырез из картинки.
 *  Одно правило для разметки и для холста оборота. */
const fitPicture=(pic:Picture,box:Box,share:number):{at:Box;from:Box}=>{
 const own=pic.w/pic.h,place=box.w/box.h;
 if(1-Math.min(own/place,place/own)>share){
  const k=Math.min(box.w/pic.w,box.h/pic.h),w=pic.w*k,h=pic.h*k;
  return {at:{x:box.x+(box.w-w)/2,y:box.y+(box.h-h)/2,w,h},from:{x:0,y:0,w:1,h:1}};
 }
 const w=own>place?place/own:1,h=own>place?1:own/place;
 return {at:box,from:{x:(1-w)/2,y:(1-h)*FOCUS,w,h}};
};
/** С какой доли оборота палец «дожимает» страницу, а не возвращает обратно.
 *  Доля считается от полного оборота в две ширины экрана, поэтому треть экрана
 *  под пальцем — это уже шестая часть оборота. */
const COMMIT=0.11;
/** Сколько идёт доводка целого оборота.
 *  Целый оборот кончается не на единице, а на GONE — там лист уходит за
 *  корешок, — поэтому на видимый ход приходится около семисот миллисекунд. */
const RUN_MS=1500;

const readPrefs=():Prefs=>{try{
 const v=JSON.parse(localStorage.getItem(PREFS_KEY)||'null');
 if(!v||typeof v!=='object')return DEFAULTS;
 return {size:SIZES.includes(v.size)?v.size:DEFAULTS.size,
  theme:THEMES.includes(v.theme)?v.theme:DEFAULTS.theme,
  serif:typeof v.serif==='boolean'?v.serif:DEFAULTS.serif,
  autoDim:typeof v.autoDim==='boolean'?v.autoDim:DEFAULTS.autoDim,
  spread:typeof v.spread==='boolean'?v.spread:DEFAULTS.spread,
  motion:typeof v.motion==='boolean'?v.motion:DEFAULTS.motion,
  dim:Number.isFinite(v.dim)?Math.min(.7,Math.max(0,v.dim)):0};
}catch{return DEFAULTS;}};

const readSaved=(id:string):{ratio?:number;marks?:Mark[]}=>{try{
 const v=JSON.parse(localStorage.getItem('tt-reading-'+id)||'null');
 return v&&typeof v==='object'?v:{};
}catch{return {};}};

/** Цвет из стилей в три доли от нуля до единицы — шейдеру нужен именно такой. */
const toRgb=(value:string):[number,number,number]=>{
 const probe=document.createElement('span');
 probe.style.color=value.trim()||'#000';
 document.body.appendChild(probe);
 const parsed=getComputedStyle(probe).color.match(/[\d.]+/g);
 probe.remove();
 if(!parsed||parsed.length<3)return [0.06,0.07,0.09];
 return [Number(parsed[0])/255,Number(parsed[1])/255,Number(parsed[2])/255];
};

const NONE_HELD:ReadonlyMap<string,Held>=new Map();
/** Система просит меньше движения или беречь трафик — остаются рисунки. */
const CALM='(prefers-reduced-motion: reduce)';
const useCalm=()=>useSyncExternalStore(
 changed=>{const media=window.matchMedia(CALM);media.addEventListener('change',changed);return()=>media.removeEventListener('change',changed);},
 ()=>window.matchMedia(CALM).matches||!!(navigator as Navigator&{connection?:{saveData?:boolean}}).connection?.saveData,
 ()=>true);

export function StoryReader({id,title,description,body,onClose}:{
 id:string;title:string;description?:string;body:string;onClose:()=>void;
}){
 const {t}=useT();
 useUsage(id,true);
 const stage=useRef<HTMLDivElement>(null),sheetRef=useRef<HTMLDivElement>(null);
 const fullGauge=useRef<HTMLSpanElement>(null);
 const headerRef=useRef<HTMLElement>(null);
 const [headerHeight,setHeaderHeight]=useState(112);
 const seekPointer=useRef<number|null>(null);
 // Высота шапки берётся дробной, а не округлённой.
 //
 // offsetHeight округляет до целого, а настоящая высота дробная: на экране с
 // вырезом к ней прибавляется системный отступ, и округление уводило число
 // вниз на доли пикселя. Полоса прочитанного ставится под шапку по этому
 // числу — и садилась на волосок выше её нижнего края. Глазом это тонкая
 // линия стыка, а проверка ловила это через раз.
 useLayoutEffect(()=>{const el=headerRef.current;if(!el)return;
  const update=()=>setHeaderHeight(el.getBoundingClientRect().height/zoomOf(el));update();
  const observer=new ResizeObserver(update);observer.observe(el,{box:'border-box'});return()=>observer.disconnect();
 },[]);
 const glCanvas=useRef<HTMLCanvasElement>(null);
 const [prefs,setPrefs]=useState<Prefs>(DEFAULTS);
 const [pages,setPages]=useState<Page[]>([[]]);
 const [page,setPage]=useState(0);
 const [frame,setFrame]=useState<Frame>({width:0,height:0,left:0,top:0,lead:0,scale:1,cols:1,gap:0,pad:0,indent:0,book:false,bleed:false,stage:0,over:0,under:0,shot:960});
 // ПК с мышью — книжная раскладка (13 октября владелец, по образцу ЛитРес):
 // две полосы во всю ширину экрана с полями, выключка по ширине, красная
 // строка, абзацы без пустых строк. Настройки «Боком» на ПК нет: разворот там
 // всегда. Телефон и планшет этого не получают.
 const book=useWideScreen();
 const [chrome,setChrome]=useState(true);
 const [sheet,setSheet]=useState<'none'|'settings'|'marks'>('none');
 const [marks,setMarks]=useState<Mark[]>([]);
 const [flip,setFlip]=useState<Flip|null>(null);
 const live=useRef<Flip|null>(null);
 const slide=useRef<HTMLDivElement>(null);
 const touch=useRef<{pointerId:number;x:number;y:number;dir:0|1|-1;moved:boolean;at:number;speed:number}|null>(null);
 const part=useRef(0),raf=useRef(0);
 const wanted=useRef(0),insets=useRef<{top:number;bottom:number}|null>(null);
 const [loaded,setLoaded]=useState(false);
 const curl=useRef<Curl|null>(null);
 const [webgl,setWebgl]=useState(false);
 const shots=useRef<Map<string,HTMLCanvasElement>>(new Map());
 const blocks=useMemo(()=>blocksOf(title,description,body),[title,description,body]);
 /** Скачанные иллюстрации. Холсту оборота нужна готовая картинка, поэтому они
  *  загружаются заранее, вместе со снимками соседних страниц. */
 const pictures=useRef<Map<string,HTMLImageElement|null>>(new Map());
 const pictureWidth=useRef(0);
 /** Идущие сейчас петли и кадры, на которых их застал оборот. */
 const moving=useRef<Map<string,HTMLVideoElement>>(new Map());
 const track=useCallback((pic:string,node:HTMLVideoElement|null)=>{
  if(node)moving.current.set(pic,node);else moving.current.delete(pic);},[]);
 const [held,setHeld]=useState<ReadonlyMap<string,Held>>(NONE_HELD);
 const heldNow=useRef<ReadonlyMap<string,Held>>(NONE_HELD);
 const hold=useCallback((next:ReadonlyMap<string,Held>)=>{heldNow.current=next;setHeld(next);},[]);
 const calm=useCalm();
 const animated=prefs.motion&&!calm;
 const [arrived,setArrived]=useState(0);
 const srcOf=useCallback((pic:Picture)=>pictureSrc(id,pic.id,frame.shot),[id,frame.shot]);
 /** Примета текущего вида страницы: от неё зависит каждый снимок. */
 const look=`${prefs.size}|${prefs.serif}|${prefs.theme}|${frame.width}|${frame.height}|${frame.top}|${frame.left}|${frame.lead}|${frame.cols}|${pages.length}|${arrived}`;

 // Сброса loaded здесь нет намеренно: читалка смонтирована с key по id, и на
 // другую историю она заходит новым экземпляром, а не сменой поля.
 useEffect(()=>{const timer=setTimeout(()=>{
   setPrefs(readPrefs());const s=readSaved(id);
   setMarks(Array.isArray(s.marks)?s.marks.filter((m):m is Mark=>!!m&&typeof m==='object'&&Number.isFinite(m.ratio)&&m.ratio>=0&&m.ratio<=1&&typeof m.text==='string'&&Number.isFinite(m.at)).slice(0,50):[]);
   wanted.current=Math.min(1,Math.max(0,Number(s.ratio)||0));
   setLoaded(true);},0);
  return()=>clearTimeout(timer);},[id]);

 // Системные часы и панели убирает полноэкранный режим браузера: в приложении
 // он доходит до оболочки, и та прячет панели Android. Просьбу нельзя подать
 // откуда угодно — браузер требует, чтобы её вызвало действие человека,
 // поэтому пробуем при открытии и обязательно повторяем по нажатию.
 //
 // На планшете тоже. Там приложение рисуется телефоном заданной ширины, а в
 // полноэкранном режиме браузер эту ширину забывает и возвращает экрану
 // планшета его собственную. Телефонный вид читалка возвращает себе сама —
 // увеличением на тот же масштаб (story-reader.css), так что владелец
 // получает и полный экран без часов, и прежнюю страницу.
 const goFull=useCallback(()=>{try{
  const el=document.documentElement;
  if(!document.fullscreenElement&&el.requestFullscreen)void el.requestFullscreen().catch(()=>{});
 }catch{}},[]);
 useEffect(()=>{goFull();
  return()=>{try{if(document.fullscreenElement)void document.exitFullscreen().catch(()=>{});}catch{}};},[goFull]);

 const savePrefs=useCallback((next:Prefs)=>{setPrefs(next);
  try{localStorage.setItem(PREFS_KEY,JSON.stringify(next));}catch{}},[]);
 const saveMarks=useCallback((next:Mark[],ratio:number)=>{setMarks(next);
  try{localStorage.setItem('tt-reading-'+id,JSON.stringify({ratio,marks:next}));}catch{}},[id]);

 /** Начертание для своего вида строки. Одна и та же строка идёт и в стиль
  *  разметки, и в холст: разойдутся они — на первом кадре оборота дрогнут
  *  буквы. */
 const fonts=useMemo(()=>{
  const family=prefs.serif
   ?"Georgia,'Times New Roman',serif"
   :(typeof document==='undefined'?'sans-serif'
     :getComputedStyle(document.documentElement).getPropertyValue('--font-ui').trim()||'sans-serif');
  const size=(kind:Kind)=>kind==='title'?Math.round(prefs.size*TITLE_SCALE):kind==='chapter'?Math.round(prefs.size*CHAPTER_SCALE):prefs.size;
  return {family,size,
   css:(kind:Kind)=>(kind==='title'?'700 ':kind==='intro'?'italic ':'')+size(kind)+'px '+family};
 },[prefs.serif,prefs.size]);

 /** Шрифт на экране. От того, которым считалась разбивка, отличается только
  *  увеличением: страница растянулась — буквы вместе с ней. Разбивке этот
  *  шрифт не показывают, иначе она поехала бы следом за экраном. */
 const shown=useMemo(()=>{
  const k=frame.scale||1;
  const size=(kind:Kind)=>fonts.size(kind)*k;
  return {size,
   css:(kind:Kind)=>(kind==='title'?'700 ':kind==='intro'?'italic ':'')+size(kind)+'px '+fonts.family};
 },[fonts,frame.scale]);

 // Разбивка. Полосу мерит холст тем же шрифтом, каким она нарисована в
 // разметке: свой перенос строк без настоящей мерки — это догадка.
 useLayoutEffect(()=>{
  const measure=()=>{
   const box=stage.current;if(!box)return;
   // Боком поля уже: высоты мало, и каждая точка по краям — это меньше слов
   // на странице. Play Книги боком держат поля узкими — так и здесь.
   const lying=box.clientWidth>=600&&box.clientWidth>box.clientHeight*1.2;
   const pad=book?Math.round(Math.min(120,Math.max(48,box.clientWidth*0.06))):lying?18:Math.round(Math.min(34,Math.max(16,box.clientWidth*0.07)));
   // Строка не длиннее книжной: около 70 знаков. На планшете боком —
   // 15 дюймов, 1480 точек — строка во всю ширину выходила под 200 знаков, и
   // глаз терял начало следующей. На телефоне до этого предела не доходит:
   // 390 точек дают строку в 336.
   // Боком — разворот: две страницы рядом, как раскрытая книга, каждая
   // шириной примерно как страница стоя и тем же шрифтом. Владелец: «чтоб
   // при повороте экрана в читалке не было четыре строки, а была правильная
   // оптимизация того же количества текста — в Play Книгах это работает».
   // Одной страницей на лежачем экране выходило 10–11 строк, а пока видны
   // панели, страница ещё и ужималась.
   // Разворот — по выбору в настройках («Боком: две страницы / одна»). Одна
   // страница боком — как в Play Книгах: во всю ширину, строка длиннее
   // книжной, зато больше текста на странице.
   const cols=book?2:lying&&prefs.spread?2:1;
   const gapCol=cols>1?(book?72:36):0;
   // На ПК полосы занимают всю ширину между полями, как в читалке ЛитРес:
   // строка длиннее книжной, зато текст лежит по экрану, а не узкой колонкой
   // посередине.
   const width=book?Math.max(120,(box.clientWidth-pad*2-gapCol)/2)
    :Math.max(120,Math.min((box.clientWidth-pad*2-gapCol*(cols-1))/cols,lying&&cols===1?960:MEASURE));
   const indent=book?Math.round(prefs.size*1.6):0;
   {
    // Отступы полосы чтения спрашиваем у настоящих стилей, а не считаем сами:
    // с панелями и без панелей они разные, и правило живёт в одном месте — в
    // CSS. Раньше верхний отступ считался как высота шапки, и на полном экране
    // текст оставался стоять там, где была шапка, оставив над собой пустую
    // полосу.
    const line=sheetRef.current;
    const css=line?getComputedStyle(line):null;
    insets.current={
     top:css?parseFloat(css.top)||headerHeight+12:headerHeight+12,
     bottom:css?parseFloat(css.bottom)||72:insets.current?.bottom??72};}
   const lead=prefs.size*(book?LEAD_BOOK:LEAD);
   const free=box.clientHeight-insets.current.top-insets.current.bottom;
   // Страница набирается под ПОЛНЫЙ ЭКРАН — читают именно на нём, и там она
   // обязана быть набрана до краёв, без пустых полей сверху и снизу. Когда
   // панели возвращаются, та же самая страница ужимается, чтобы поместиться.
   // Текст при этом не меняется ни в ту, ни в другую сторону.
   //
   // Высоту полного экрана берём у мерки, а не у замера по факту. Замер по
   // факту не годится: пока панели на экране, полного экрана ещё не было, а
   // когда они уходят, опора поменялась бы задним числом и текст перебился бы
   // заново — ровно то, на что владелец и жаловался.
   const full=fullGauge.current?fullGauge.current.getBoundingClientRect().height/zoomOf(fullGauge.current)||free:free;
   const rows=Math.max(1,Math.floor(full/lead));
   const bleed=cols===1&&!book&&!lying;
   if(!pictureWidth.current){
    const need=(bleed?box.clientWidth:width)*Math.min(3,(window.devicePixelRatio||1)*zoomOf(box));
    pictureWidth.current=PICTURE_WIDTHS.find(w=>w>=need*.9)??1280;}
   const gauge=document.createElement('canvas').getContext('2d');
   // Поле полного экрана, а не нынешнее: с панелями оно другое, и рассказ
   // разбивался бы на страницы заново при каждом их появлении.
   const edge=fullGauge.current?.offsetTop??0;
   const columns=paginate(blocks,{
    width,rows,
    measure:(text,kind)=>{
     if(!gauge)return text.length*fonts.size(kind)*0.5;
     gauge.font=fonts.css(kind);
     return gauge.measureText(text).width;},
    height:kind=>kind==='title'?TITLE_ROWS:1,
    after:kind=>kind==='num'||(kind==='pic'&&bleed)||(book&&kind==='para')?0:1,indent,
    // Над первой строкой до края экрана есть поле, и картинка главы его
    // занимает: в строках сетки её высота меньше на это поле.
    picture:pic=>{
     const chapter=pic.place==='chapter',across=chapter&&bleed?box.clientWidth:width;
     const want=(across*pic.h/pic.w-(chapter&&bleed?edge:0))/lead;
     return Math.max(3,Math.min(Math.floor(rows*(chapter?CHAPTER_SHARE:TEXT_SHARE)),Math.round(want)));}});
   // Страницы разворота — пары столбцов: левая и правая. Оборот листает
   // разворот целиком, как в книге.
   const laid=cols===1?columns:Array.from({length:Math.ceil(columns.length/2)},(_,i)=>[
    ...(columns[2*i]??[]).map(line=>({...line,col:0})),
    ...(columns[2*i+1]??[]).map(line=>({...line,col:1}))]);
   shots.current.clear();
   setPages(laid);
   // Во сколько раз показать. По высоте — насколько полоса шире опорной; по
   // ширине — чтобы строки не вылезли за края экрана вместе со шрифтом.
   // Во сколько раз показать страницу. Меньше единицы — когда панели вернулись
   // и места стало меньше опорного: страница ужимается. Больше единицы —
   // когда осталась мелочь от округления; расти дальше не даёт ширина экрана.
   const grow=Math.min(free/Math.max(1,rows*lead),
    Math.max(1,box.clientWidth-SIDE*2)/Math.max(1,cols*width+(cols-1)*gapCol));
   const shownWidth=width*grow,shownGap=gapCol*grow,spread=cols*shownWidth+(cols-1)*shownGap;
   // Строки занимают всю высоту полосы: страница набрана под неё и точка.
   // Остаток от округления делится поровну сверху и снизу, но это уже единицы
   // точек, а не пустые полосы.
   const shownLead=Math.min(free/Math.max(1,rows),lead*grow);
   // Увеличение упирается в ширину экрана раньше, чем в высоту: буквы нельзя
   // растить бесконечно, иначе строки полезут за края. Остаток высоты делим
   // поровну сверху и снизу — страница встаёт посередине свободной полосы, а
   // не жмётся к её верху. Разметка делает то же самое (justify-content:center),
   // и холст обязан совпасть с ней до пикселя.
   const slack=Math.max(0,free-rows*shownLead);
   setFrame({width:shownWidth,height:rows*shownLead,left:(box.clientWidth-spread)/2,
    top:insets.current.top+slack/2,lead:shownLead,scale:grow,cols,gap:shownGap,pad:slack/2,indent:indent*grow,book,bleed,stage:box.clientWidth,shot:pictureWidth.current,
    over:Math.max(0,insets.current.top+slack/2-(chrome?headerHeight:0)),
    under:chrome?slack/2:insets.current.bottom+slack/2});
   const next=Math.round(Math.min(1,Math.max(0,wanted.current))*(laid.length-1));
   setPage(Number.isFinite(next)?Math.min(laid.length-1,Math.max(0,next)):0);
  };
  const box=stage.current;if(!box)return;
  measure();
  const observer=new ResizeObserver(measure);observer.observe(box);
  document.fonts?.addEventListener('loadingdone',measure);
  return()=>{observer.disconnect();document.fonts?.removeEventListener('loadingdone',measure);};
 // loaded в зависимостях не случайно: разбивку надо пересчитать и вернуться на
 // сохранённое место ровно тогда, когда это место прочитано из хранилища.
 },[blocks,prefs.size,prefs.serif,prefs.spread,fonts,loaded,headerHeight,chrome,book]);

 const total=pages.length;
 const ratio=total>1?page/(total-1):0;
 useEffect(()=>{if(!loaded)return;
  try{localStorage.setItem('tt-reading-'+id,JSON.stringify({ratio,marks}));}catch{}},[id,loaded,ratio,marks]);

 // Поверхность изгиба живёт вместе с читалкой, а не с каждым оборотом: собирать
 // программу шейдера на каждое нажатие — это подвисание на первом кадре.
 //
 // Собирается она РОВНО ОДИН РАЗ, на всё время работы читалки. Раньше при смене
 // оформления слой пересобирался, а прежний перед этим намеренно терял контекст
 // — и второй раз контекст на том же холсте уже не выдавался. После первой же
 // смены оформления оборот умирал до конца сеанса: холст прятался, страница
 // листалась запасным способом, и владелец видел, что «анимация рушится».
 useEffect(()=>{
  const node=glCanvas.current;if(!node)return;
  const made=createCurl(node,toRgb(getComputedStyle(node).getPropertyValue('--tt-paper')));
  curl.current=made;setWebgl(!!made);
  if(!made)return;
  const observer=new ResizeObserver(()=>made.resize());observer.observe(node);
  const lost=()=>{curl.current=null;setWebgl(false);};
  node.addEventListener('webglcontextlost',lost);
  return()=>{observer.disconnect();node.removeEventListener('webglcontextlost',lost);made.destroy();curl.current=null;};
 },[]);

 // Оформление меняет только цвет бумаги — это отдельное действие, без пересборки.
 useEffect(()=>{
  const node=glCanvas.current;if(!node)return;
  curl.current?.paper(toRgb(getComputedStyle(node).getPropertyValue('--tt-paper')));
 },[prefs.theme]);

 /** Строку растягиваем по ширине только в книжной раскладке, только в абзаце
  *  и не последнюю строку абзаца — как в наборе книги. */
 const justified=useCallback((line:Page[number])=>frame.book&&line.kind==='para'&&!line.last,[frame.book]);

 /** Куда ложится картинка строки, верх которой на высоте y сцены. */
 const pictureAt=useCallback((pic:Picture,rows:number,y:number,col:number)=>{
  const h=rows*frame.lead,edge=frame.bleed&&pic.place!=='text';
  const up=edge&&y<=frame.top+1?frame.over:0;
  const down=edge&&pic.place==='page'?frame.under:0;
  const box=edge?{x:0,y:y-up,w:frame.stage,h:h+up+down}:{x:frame.left+col*(frame.width+frame.gap),y,w:frame.width,h};
  return {...fitPicture(pic,box,CROP[pic.place]),edge,fade:edge&&pic.place==='chapter'};
 },[frame]);

 /** Рисует страницу на холсте — ровно теми же строками и в тех же местах, где
  *  они стоят в разметке. */
 const paint=useCallback((index:number,target:HTMLCanvasElement)=>{
  const box=stage.current;if(!box)return;
  // Плотность холста — с учётом увеличения: планшет рисует телефон крупнее
  // (масштаб страницы, а в полном экране — zoom читалки), и холст плотностью
  // экрана телефона выходил бы на нём мыльным.
  const density=Math.min(Math.min(window.devicePixelRatio||1,2)*zoomOf(box)*(window.visualViewport?.scale||1),3);
  const wide=box.clientWidth,high=box.clientHeight;
  target.width=Math.max(1,Math.round(wide*density));
  target.height=Math.max(1,Math.round(high*density));
  const ctx=target.getContext('2d');if(!ctx)return;
  ctx.setTransform(density,0,0,density,0,0);
  const css=getComputedStyle(box);
  ctx.fillStyle=css.getPropertyValue('--tt-paper').trim()||'#000';
  ctx.fillRect(0,0,wide,high);
  const ink=css.getPropertyValue('--tt-ink').trim()||'#fff';
  const soft=css.getPropertyValue('--tt-soft').trim()||ink;
  // У каждой страницы разворота своя высота: правая начинается сверху.
  const ys=[frame.top,frame.top];
  const tint=css.getPropertyValue('--tt-accent').trim()||soft;
  for(const line of pages[index]??[]){
   const c=line.col??0;
   if(line.pic){
    const {at,from,edge,fade}=pictureAt(line.pic,line.rows,ys[c]!,c),image=heldNow.current.get(line.pic.id)?.frame??pictures.current.get(line.pic.id);
    ctx.save();
    if(!edge){ctx.beginPath();ctx.roundRect(at.x,at.y,at.w,at.h,6);ctx.clip();}
    // Ещё не скачалась — ровное место того же тона, что и в разметке.
    if(image){
     const [w,h]=image instanceof HTMLCanvasElement?[image.width,image.height]:[image.naturalWidth,image.naturalHeight];
     ctx.drawImage(image,from.x*w,from.y*h,from.w*w,from.h*h,at.x,at.y,at.w,at.h);}
    else{ctx.globalAlpha=.08;ctx.fillStyle=soft;ctx.fillRect(at.x,at.y,at.w,at.h);ctx.globalAlpha=1;}
    if(fade){
     const [r,g,b]=toRgb(css.getPropertyValue('--tt-paper')).map(v=>Math.round(v*255)),end=at.y+at.h;
     const veil=ctx.createLinearGradient(0,at.y+at.h*FADE,0,end);
     veil.addColorStop(0,`rgba(${r},${g},${b},0)`);veil.addColorStop(1,`rgb(${r},${g},${b})`);
     ctx.fillStyle=veil;ctx.fillRect(at.x,at.y+at.h*FADE,at.w,at.h*(1-FADE)+1);}
    ctx.restore();
    ys[c]=ys[c]!+line.rows*frame.lead;continue;
   }
   ctx.font=shown.css(line.kind);
   ctx.letterSpacing=line.kind==='title'?(-shown.size(line.kind)*0.02)+'px':'0px';
   ctx.fillStyle=line.kind==='intro'||line.kind==='break'?soft:line.kind==='num'?tint:ink;
   const x=frame.left+c*(frame.width+frame.gap)+(frame.book&&line.kind==='para'&&line.first?frame.indent:0),letter=ctx.measureText('Ё');
   // Базовая линия — как её считает разметка: подъём и спуск шрифта округлены
   // до точки, половина лишней высоты строки — вниз до целой. С «middle» холст
   // держал крупные заголовки почти на точку выше, и в начале оборота они
   // вздрагивали.
   const up=Math.round(letter.fontBoundingBoxAscent),tall=line.rows*frame.lead;
   const y=ys[c]!+Math.floor((tall-up-Math.round(letter.fontBoundingBoxDescent))/2)+up;
   const words=line.text.split(' ');
   if(line.center){ctx.textAlign='center';ctx.fillText(line.text,frame.left+c*(frame.width+frame.gap)+frame.width/2,y);ctx.textAlign='left';}
   else if(justified(line)&&words.length>1){
    // Выключка по ширине — как в разметке (text-align: justify): лишнее место
    // строки делится поровну между пробелами.
    const sizes=words.map(word=>ctx.measureText(word).width);
    const room=frame.width-(x-frame.left-c*(frame.width+frame.gap));
    const space=(room-sizes.reduce((a,b)=>a+b,0))/(words.length-1);
    let at=x;
    words.forEach((word,i)=>{ctx.fillText(word,at,y);at+=sizes[i]!+space;});
   }else ctx.fillText(line.text,x,y);
   ys[c]=ys[c]!+line.rows*frame.lead;
  }
 },[shown,frame,pages,justified,pictureAt]);

 /**
  * Запасной кадр — без WebGL. Страница съезжает в сторону оборота и тает.
  * Пишется прямо в стиль узла, мимо React: перерисовывать дерево со всеми
  * строками шестьдесят раз в секунду нельзя.
  */
 const slideFrame=useCallback((p:number)=>{
  const node=slide.current,now=live.current;if(!node||!now)return;
  const gone=Math.min(1,Math.max(0,p/GONE));
  node.style.transform='translateX('+(now.dir===1?-gone*38:gone*38).toFixed(2)+'%)';
  node.style.opacity=(1-gone).toFixed(3);
 },[]);

 /** Кадр оборота. Куда рисовать — решает наличие WebGL. */
 const bend=useCallback((p:number)=>{
  const now=live.current;if(!now)return;
  const gl=curl.current;
  if(gl){gl.draw(Math.min(1,Math.max(0,p)),now.dir===1);return;}
  slideFrame(p);
 },[slideFrame]);

 const stopRun=useCallback(()=>{if(raf.current)cancelAnimationFrame(raf.current);raf.current=0;},[]);

 /** Доводка: лист сам доходит до цели. Мягкое начало и мягкий конец — иначе
  *  страница дёргается в руках. */
 const run=useCallback((to:number,done:()=>void)=>{
  stopRun();
  const from=part.current,gap=to-from;
  if(Math.abs(gap)<0.001||window.matchMedia('(prefers-reduced-motion: reduce)').matches){part.current=to;bend(to);done();return;}
  const ms=Math.max(180,RUN_MS*Math.abs(gap)),start=performance.now();
  const step=(now:number)=>{
   const t=Math.min(1,(now-start)/ms);
   // Косинусная кривая мягче кубической: ни рывка в начале, ни удара в конце.
   const eased=-(Math.cos(Math.PI*t)-1)/2;
   part.current=from+gap*eased;bend(part.current);
   if(t<1){raf.current=requestAnimationFrame(step);return;}
   raf.current=0;done();
  };
  raf.current=requestAnimationFrame(step);
 },[bend,stopRun]);

 const put=useCallback((next:Flip|null)=>{live.current=next;setFlip(next);},[]);

 // Смена настроек переcчитывает разбивку: номера страниц становятся другими, и
 // лист, заведённый под прежнюю разбивку, показывал бы уже не то. Такой оборот
 // прекращается сразу, а не доигрывается.
 useEffect(()=>{
  touch.current=null;
  if(!live.current)return;
  stopRun();part.current=0;put(null);
 },[pages,frame,fonts,prefs.theme,stopRun,put]);


 /** Лист доехал: либо страница перевернулась, либо легла обратно.
  *  Куда он ехал, берём не из текущего состояния, а из того листа, которому
  *  доводка принадлежала: быстрый рывок успевает закончиться раньше, чем
  *  React успевает отрисовать начало оборота. */
 const land=useCallback((now:Flip,turned:boolean)=>{
  // Страница легла обратно — кадр движения ещё нужен; ушла — уже нет.
  if(turned){wanted.current=total>1?now.to/(total-1):0;setPage(now.to);if(heldNow.current.size)hold(NONE_HELD);}
  part.current=0;put(null);
 },[total,put,hold]);

 /** Завести оборот: нарисовать обе страницы на холсты и отдать их шейдеру. */
 /**
  * Готовый снимок страницы. Снимки держатся заранее нарисованными: раньше обе
  * страницы рисовались в тот самый кадр, когда палец только тронул экран, и
  * холст при этом ещё и заново заводился под нужный размер. Из-за этого начало
  * оборота дёргалось — первый кадр приходил с запозданием.
  */
 const sheetFor=useCallback((index:number)=>{
  // Ключ — не только номер страницы, но и всё, от чего зависит её вид. Иначе
  // после смены размера или оформления можно успеть завести оборот раньше, чем
  // кэш почистится, и на лист попал бы снимок от прежних настроек.
  const key=look+'|'+index;
  const have=shots.current.get(key);
  if(have)return have;
  const node=document.createElement('canvas');
  paint(index,node);
  shots.current.set(key,node);
  return node;
 },[paint,look]);

 // Иллюстрации этой страницы и двух следующих — заранее: к началу оборота
 // картинка обязана быть готова, иначе лист перевернулся бы с пустым местом.
 useEffect(()=>{
  if(!loaded||!frame.width)return;
  for(const at of [page,page+1,page+2,page-1])for(const line of pages[at]??[]){
   const pic=line.pic;if(!pic||pictures.current.has(pic.id))continue;
   pictures.current.set(pic.id,null);
   const image=new Image();image.src=srcOf(pic);
   void image.decode().then(()=>{pictures.current.set(pic.id,image);setArrived(n=>n+1);},
    // Не скачалась (нет сети) — попробуем снова на следующей странице.
    ()=>{pictures.current.delete(pic.id);});
  }
 },[page,pages,loaded,frame.width,srcOf]);

 // Соседние страницы рисуются заранее, в спокойную минуту. Кэш сбрасывается
 // вместе с разбивкой и оформлением: иначе на экран попал бы снимок от прежнего
 // размера шрифта.
 useEffect(()=>{
  shots.current.clear();
  if(!loaded||!frame.width)return;
  const timer=setTimeout(()=>{
   for(const at of [page,page+1,page-1])
    if(at>=0&&at<pages.length)sheetFor(at);
  },0);
  return()=>clearTimeout(timer);
 },[page,pages,frame,fonts,loaded,sheetFor]);

 const begin=useCallback((next:Flip)=>{
  const gl=curl.current;
  // На странице шло движение: лист обязан уйти с тем кадром, который человек
  // видел в этот миг, а не с первым. Такой снимок рисуется заново и в запас
  // не кладётся.
  const caught=new Map<string,Held>();
  for(const line of pages[next.from]??[]){
   const node=line.pic&&moving.current.get(line.pic.id);
   if(!line.pic||!node||node.readyState<2||!node.videoWidth)continue;
   const frame=document.createElement('canvas');frame.width=node.videoWidth;frame.height=node.videoHeight;
   frame.getContext('2d')?.drawImage(node,0,0);
   caught.set(line.pic.id,{frame,time:node.currentTime});
  }
  if(caught.size||heldNow.current.size)hold(caught);
  if(gl){
   let from:HTMLCanvasElement;
   if(caught.size){from=document.createElement('canvas');paint(next.from,from);}else from=sheetFor(next.from);
   gl.pages(from,sheetFor(next.to));}
  part.current=0;put(next);
 },[sheetFor,put,paint,pages,hold]);

 // Нажатие по краю и перемотка ползунком заводят тот же лист, что и палец,
 // только гнёт его не палец, а доводка.
 const go=useCallback((next:number)=>{
  const limit=Math.min(total-1,Math.max(0,next));
  if(limit===page||live.current)return;
  begin({from:page,to:limit,dir:limit>page?1:-1,auto:true});
 },[page,total,begin]);

 // Scrubbing is immediate: never queue a page-turn animation for every input event.
 const seek=useCallback((next:number)=>{
  if(!Number.isFinite(next))return;
  stopRun();touch.current=null;part.current=0;put(null);
  const target=Math.min(total-1,Math.max(0,Math.round(next)));
  wanted.current=total>1?target/(total-1):0;setPage(target);if(heldNow.current.size)hold(NONE_HELD);
 },[total,stopRun,put,hold]);
 const seekAt=(x:number,element:HTMLElement)=>{
  const r=element.getBoundingClientRect(),z=zoomOf(element);
  seek(Math.min(1,Math.max(0,((x-r.left)/z-9)/Math.max(1,r.width/z-18)))*(total-1));
 };

 // Полосы и холст встают на место после отрисовки, поэтому первый кадр задаём
 // здесь же: иначе лист мигнул бы плоским кадром. Сам собой оборот идёт только
 // когда его завели нажатием или ползунком; лист под пальцем ведёт палец.
 useLayoutEffect(()=>{
  if(!flip)return;
  bend(part.current);
  if(flip.auto&&!raf.current)run(GONE,()=>land(flip,true));
 // bend и run пересобираются при смене страницы, но перезапускать из-за них
 // уже идущий оборот нельзя: он бы начинался заново.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[flip,webgl]);
 useEffect(()=>stopRun,[stopRun]);

 useEffect(()=>sheet==='none'?undefined:pushBackLayer(BACK_MENU,()=>{setSheet('none');return true;}),[sheet]);
 // Escape на клавиатуре (ПК) — как «Назад»: сначала закрывает открытую панель
 // закладок или настроек, потом саму читалку. Видео и плеер закрывались по
 // Escape, а читалка — нет (нашла проверка tests/browser/surfaces.mjs).
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if(e.key!=='Escape'||e.defaultPrevented)return;e.preventDefault();if(sheet!=='none')setSheet('none');else onClose();};
  document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key);},[sheet,onClose]);

 // Страница идёт за пальцем: сколько протянул — на столько лист и повёрнут.
 // Отпустил на полпути — сама решит, довернуться или лечь обратно; держишь
 // палец — стоит под тем углом, под каким ты её держишь.
 const down=(e:React.PointerEvent<HTMLDivElement>)=>{
  if(live.current||touch.current||sheet!=='none'||!e.isPrimary||e.button!==0)return;
  touch.current={pointerId:e.pointerId,x:e.clientX,y:e.clientY,dir:0,moved:false,at:performance.now(),speed:0};
  try{e.currentTarget.setPointerCapture?.(e.pointerId);}catch{/* Pointer may already have been cancelled by the host. */}
 };
 const move=(e:React.PointerEvent<HTMLDivElement>)=>{
  const from=touch.current;if(!from||from.pointerId!==e.pointerId)return;
  const dx=e.clientX-from.x,dy=e.clientY-from.y;
  if(!from.moved&&(Math.abs(dx)>6||Math.abs(dy)>6))from.moved=true;
  if(!from.dir){
   // Порог низкий намеренно: при десяти пикселях лист заводился не с каждого
   // движения, и владелец говорил, что перелистывание срабатывает не всегда.
   if(Math.abs(dx)<5||Math.abs(dx)<=Math.abs(dy))return;
   const dir=dx<0?1:-1 as 1|-1;
   const to=page+dir;
   if(to<0||to>total-1)return;          // за краем книги листать нечего
   from.dir=dir;stopRun();
   begin({from:page,to,dir,auto:false});
  }
  if(!live.current)return;
  const box=e.currentTarget.getBoundingClientRect();
  // Смещение берётся со знаком. По модулю оно росло и тогда, когда палец
  // возвращался обратно через точку начала: лист продолжал заворачиваться,
  // хотя рука шла в другую сторону.
  //
  // Делится на две ширины, а не на одну: свободный край листа проходит путь от
  // правого края экрана за левый, то есть две ширины, и палец обязан вести его
  // ровно за собой, а не вдвое быстрее себя. Полный оборот дотягивает доводка
  // после отпускания — так же, как в книгах на телефоне.
  const along=from.dir===1?-dx:dx;
  // Дальше GONE тянуть нечего: лист уже за корешком, и картинка не меняется.
  const next=Math.min(GONE,Math.max(0,along/(box.width*2)));
  // Скорость пальца запоминается для рывка: короткий быстрый жест обязан
  // перевернуть страницу, даже если палец прошёл всего ничего.
  const now=performance.now();
  if(now>from.at)from.speed=(next-part.current)/(now-from.at)*1000;
  from.at=now;
  part.current=next;
  bend(part.current);
 };
 const up=(e:React.PointerEvent<HTMLDivElement>)=>{
  const from=touch.current;if(!from||from.pointerId!==e.pointerId)return;touch.current=null;
  if(from.dir&&live.current){
   // Дотянул больше трети оборота — лист доворачивается; меньше — ложится
   // обратно, и номер не меняется.
   // Либо дотянул, либо дёрнул: быстрый рывок доворачивает страницу и с
   // половины порога. Без этого короткое резкое движение не срабатывало.
   const done=part.current>=COMMIT||(performance.now()-from.at<120&&from.speed>0.5&&part.current>COMMIT*0.35);
   const now=live.current;
   // Доводка идёт не до конца оборота, а до той доли, на которой лист уходит
   // за корешок. Дальше на экране не меняется ничего, и последняя треть хода
   // была просто ожиданием перед неподвижной картинкой.
   run(done?GONE:0,()=>land(now,done));
   return;
  }
  if(from.moved)return;
  const box=e.currentTarget.getBoundingClientRect();
  const x=(e.clientX-box.left)/box.width;
  // Вибрации на перелистывании нет намеренно: владелец сказал, что толчок в
  // конце оборота сбивает ощущение бумаги. На кнопках она осталась — там это
  // отклик на нажатие, а не на движение страницы.
  if(x<.3){go(page-1);return;}
  if(x>.7){go(page+1);return;}
  goFull();setChrome(v=>!v);
 };

 const here=marks.find(m=>Math.abs(m.ratio-ratio)<.004);
 const toggleMark=()=>{haptic();
  if(here){saveMarks(marks.filter(m=>m!==here),ratio);return;}
  const lines=pages[page]??[];
  const text=(lines.find(line=>line.kind==='para'&&line.text)??lines.find(line=>line.text))?.text||t('reader.picture');
  saveMarks([{ratio,text:text.trim().slice(0,90),at:Date.now()},...marks].slice(0,50),ratio);
 };

 /** Одна страница в разметке. Настоящий текст, а не картинка: его выделяют,
  *  его читает экранный диктор. */
 // Разворот — две такие полосы рядом. Строки в них стоят от верха, а не
 // посередине: короткая последняя страница главы иначе съехала бы вниз и не
 // совпала с холстом оборота.
 const figureOf=(line:Page[number],top:number,col:number,copy:boolean)=>{
  const pic=line.pic!,left=frame.left+col*(frame.width+frame.gap);
  const {at,from,edge,fade}=pictureAt(pic,line.rows,top,col);
  const lay={width:at.w/from.w,height:at.h/from.h,left:-from.x*at.w/from.w,top:-from.y*at.h/from.h};
  return <div className={'tt-reader-picture'+(edge?' is-edge':'')+(fade?' is-fade':'')} data-place={pic.place}
   style={{left:at.x-left,top:at.y-top,width:at.w,height:at.h}}>
   { }
   <img src={srcOf(pic)} alt={t('reader.picture')} draggable={false} decoding="sync"
    style={lay}/>
   {pic.live&&animated&&!copy&&<LivePicture key={pic.id} src={motionSrc(id,pic.id)} style={lay} held={held.get(pic.id)} id={pic.id} onNode={track}/>}</div>;};
 const topsOf=(lines:Page)=>{let y=frame.top;return lines.map(line=>{const at=y;y+=line.rows*frame.lead;return at;});};
 const sheetOf=(index:number,copy:boolean)=><>{Array.from({length:frame.cols},(_,c)=>{
  const lines=(pages[index]??[]).filter(line=>(line.col??0)===c),tops=topsOf(lines);return <div key={c} className={'tt-reader-page'+(copy?' is-copy':'')+(frame.cols>1?' is-spread':'')} ref={copy||c>0?undefined:sheetRef}
   style={{left:frame.left+c*(frame.width+frame.gap),width:frame.width,paddingTop:frame.pad}} aria-hidden={copy?true:undefined}>
   {lines.map((line,at)=>line.pic
    ?<div key={at} className="tt-reader-line is-pic" style={{height:line.rows*frame.lead}}>{figureOf(line,tops[at]!,c,copy)}</div>
    :<div key={at} className={'tt-reader-line is-'+line.kind+(justified(line)?' is-justify':'')+(line.center?' is-center':'')}
     style={{height:line.rows*frame.lead,font:shown.css(line.kind),lineHeight:line.rows*frame.lead+'px',
      ...(frame.book&&line.kind==='para'&&line.first?{paddingLeft:frame.indent}:{})}}>{line.text}</div>)}
  </div>;})}</>;

 return <div className={'tt-reader tt-reader-'+prefs.theme+(book?' is-book':'')} data-chrome={chrome?'on':'off'}
  style={{'--tt-reader-top':headerHeight+'px'} as CSSProperties}>
  <div className="tt-reader-stage" ref={stage} onPointerDown={down} onPointerMove={move} onPointerUp={up}
   onPointerCancel={e=>{
    if(touch.current?.pointerId!==e.pointerId)return;
    const now=live.current;touch.current=null;
    if(now)run(0,()=>land(now,false));}}
   onLostPointerCapture={e=>{
    if(touch.current?.pointerId!==e.pointerId)return;
    const now=live.current;touch.current=null;
    if(now)run(0,()=>land(now,false));}}>
   {/* Страница в покое. Во время оборота её место занимает холст: показывать
       обе сразу значило бы двойной текст на просвете. */}
   {!flip&&sheetOf(page,false)}
   {/* Холст изгиба стоит всегда: собирать программу шейдера на каждое нажатие
       — это подвисание на первом кадре оборота. Видим он только в обороте. */}
   <canvas className="tt-reader-gl" ref={glCanvas} aria-hidden="true"
    data-on={flip&&webgl?'yes':'no'}/>
   {/* Запасной оборот — там, где WebGL нет. Бумага там не гнётся: без шейдера
       это честнее, чем подделка. Уходящая страница просто съезжает и тает над
       новой.

       Раньше здесь был оборот из шестнадцати полос, и каждая полоса несла свою
       копию страницы со своими координатами. После того как страницы стали
       построчными, координаты копий перестали сходиться со сценой, и на экране
       получалась каша из кусков — ровно то, что владелец назвал «рушит всё по
       пикселям». Показывать сломанный запасной оборот хуже, чем показать
       простой и верный. */}
   {flip&&!webgl&&<>
    {sheetOf(flip.to,true)}
    <div className="tt-reader-slide" ref={slide} aria-hidden="true">{sheetOf(flip.from,true)}</div>
   </>}
   {/* Мерка полного экрана: по ней считается разбивка. См. story-reader.css. */}
   <span className="tt-reader-gauge" ref={fullGauge} aria-hidden="true"/>
   <span className="tt-reader-folio" data-over={frame.bleed&&(pages[page]??[]).some(line=>line.pic?.place==='page')||undefined}>{page+1}</span>
  </div>
  {/* Прогресс виден вместе с управлением; режим чтения скрывает его. */}
  <div className="tt-reader-progress" role="progressbar" aria-label={t('reader.progress')}
   aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(ratio*100)}>
   <span style={{transform:'scaleX('+ratio.toFixed(4)+')'}}/>
  </div>

  {/* Вуаль яркости лежит поверх всей читалки — вместе с панелями и листом
      настроек. Гасить только текст, оставляя панели яркими, незачем: глаза
      слепит именно светлое пятно на тёмном экране. Остального приложения она
      не касается: читалка — отдельный слой. */}
  {!prefs.autoDim&&prefs.dim>0&&<div className="tt-reader-dim" aria-hidden="true" style={{opacity:prefs.dim}}/>}

  <header className="tt-reader-top" ref={headerRef}>
   <button type="button" className="tt-reader-icon tt-pressable" aria-label={t('common.back')} onClick={onClose}><ArrowLeft size={20}/></button>
   <span className="tt-reader-heading">{title}</span>
   <button type="button" className="tt-reader-icon tt-pressable" aria-label={here?t('reader.removeBookmark'):t('reader.addBookmark')} aria-pressed={!!here} onClick={toggleMark}>{here?<BookmarkCheck size={20}/>:<Bookmark size={20}/>}</button>
   <button type="button" className="tt-reader-icon tt-pressable" aria-label={t('reader.bookmarks')} onClick={()=>{haptic();setSheet('marks');}}><List size={20}/>{marks.length>0&&<span className="tt-reader-count">{marks.length}</span>}</button>
   <button type="button" className="tt-reader-icon tt-pressable" aria-label={t('reader.settings')} onClick={()=>{haptic();setSheet('settings');}}><Settings2 size={20}/></button>
   {/* На ПК — крестик закрыть справа, как у окна (владелец, 13 октября);
       стрелка «назад» там прячется. На телефоне — прежняя стрелка. */}
   {book&&<button type="button" className="tt-reader-icon tt-reader-close tt-pressable" aria-label={t('confirm.close')} onClick={onClose}><X size={22}/></button>}
  </header>

  <footer className="tt-reader-bottom">
   <div className="tt-reader-seek" onPointerDown={e=>{
     if(!e.isPrimary||e.button!==0||total<2)return;
     e.preventDefault();seekPointer.current=e.pointerId;
     e.currentTarget.querySelector('input')?.focus({preventScroll:true});
     e.currentTarget.setPointerCapture(e.pointerId);seekAt(e.clientX,e.currentTarget);
    }} onPointerMove={e=>{if(seekPointer.current===e.pointerId)seekAt(e.clientX,e.currentTarget);}}
    onPointerUp={e=>{if(seekPointer.current===e.pointerId){seekAt(e.clientX,e.currentTarget);seekPointer.current=null;}}}
    onPointerCancel={()=>{seekPointer.current=null;}} onLostPointerCapture={()=>{seekPointer.current=null;}}>
    <div className="tt-reader-seek-rail" aria-hidden="true">
     <span className="tt-reader-seek-fill" style={{width:(ratio*100)+'%'}}/>
     <span className="tt-reader-seek-thumb" style={{left:(ratio*100)+'%'}}/>
    </div>
    <input type="range" min={0} max={Math.max(0,total-1)} step={1} value={page} disabled={total<2}
     aria-label={t('reader.page',{page:String(page+1),total:String(total)})}
     onChange={e=>seek(Number(e.target.value))}/>
   </div>
   <span className="tt-reader-page-count">{page+1} / {total}</span>
  </footer>

  {sheet!=='none'&&<div className="tt-reader-sheet" role="dialog" aria-modal="true">
   <div className="tt-reader-sheet-head">
    <strong>{sheet==='settings'?t('reader.settings'):t('reader.bookmarks')}</strong>
    <button type="button" className="tt-reader-icon tt-pressable" aria-label={t('common.cancel')} onClick={()=>setSheet('none')}><X size={19}/></button>
   </div>
   {sheet==='settings'?<div className="tt-reader-settings">
    <div className="tt-reader-row">
     <span>{t('reader.theme')}</span>
     <div className="tt-reader-themes">{THEMES.map(name=>
      <button key={name} type="button" className={'tt-reader-theme is-'+name+(prefs.theme===name?' is-active':'')}
       aria-label={t('reader.theme'+name[0].toUpperCase()+name.slice(1))} aria-pressed={prefs.theme===name}
       onClick={()=>{haptic();savePrefs({...prefs,theme:name});}}>Aa</button>)}</div>
    </div>
    <div className="tt-reader-row">
     <span>{t('reader.size')}</span>
     <div className="tt-reader-steps">
      <button type="button" className="tt-pressable" aria-label={t('reader.smaller')} onClick={()=>{const i=SIZES.indexOf(prefs.size);savePrefs({...prefs,size:SIZES[Math.max(0,i-1)]});}}><Minus size={17}/></button>
      <b>{prefs.size}</b>
      <button type="button" className="tt-pressable" aria-label={t('reader.bigger')} onClick={()=>{const i=SIZES.indexOf(prefs.size);savePrefs({...prefs,size:SIZES[Math.min(SIZES.length-1,i+1)]});}}><Plus size={17}/></button>
     </div>
    </div>
    <div className="tt-reader-row">
     <span>{t('reader.font')}</span>
     <div className="tt-reader-chips">
      <button type="button" className={prefs.serif?'is-active':''} onClick={()=>savePrefs({...prefs,serif:true})}>{t('reader.fontSerif')}</button>
      <button type="button" className={prefs.serif?'':'is-active'} onClick={()=>savePrefs({...prefs,serif:false})}>{t('reader.fontSans')}</button>
     </div>
    </div>
    {/* Боком: разворот из двух страниц или одна страница во всю ширину.
        Владелец: «идею двух колонок при повороте оставь и выведи отдельной
        опцией в настройках». */}
    {!book&&<div className="tt-reader-row">
     <span>{t('reader.landscape')}</span>
     <div className="tt-reader-chips">
      <button type="button" className={prefs.spread?'is-active':''} aria-pressed={prefs.spread} onClick={()=>{haptic();savePrefs({...prefs,spread:true});}}>{t('reader.spreadTwo')}</button>
      <button type="button" className={prefs.spread?'':'is-active'} aria-pressed={!prefs.spread} onClick={()=>{haptic();savePrefs({...prefs,spread:false});}}>{t('reader.spreadOne')}</button>
     </div>
    </div>}
    {/* Есть только у рассказа с живыми иллюстрациями. Просьба системы убавить
        движение сильнее: тогда выключатель стоит выключенным и не нажимается. */}
    {blocks.some(block=>block.pic?.live)&&<label className="tt-reader-row">
     <span>{t('reader.motion')}</span>
     <span className="tt-reader-switch">
      <input type="checkbox" checked={animated} disabled={calm}
       onChange={e=>{haptic('heavy');savePrefs({...prefs,motion:e.target.checked});}}/>
      <span className="tt-reader-switch-track" aria-hidden="true"/>
     </span>
    </label>}
    {/* Переключатель нарисован разметкой, а не свойством appearance: оно
        доходит не до каждого движка, и на телефоне владельца вместо тумблера
        оставалась системная галочка. Сам флажок спрятан, но остаётся
        настоящим — клавиатура и экранные дикторы работают как прежде. */}
    <label className="tt-reader-row">
     <span>{t('reader.systemBrightness')}</span>
     <span className="tt-reader-switch">
      <input type="checkbox" checked={prefs.autoDim}
       onChange={e=>{haptic('heavy');savePrefs({...prefs,autoDim:e.target.checked});}}/>
      <span className="tt-reader-switch-track" aria-hidden="true"/>
     </span>
    </label>
    <div className="tt-reader-row">
     <span>{t('reader.brightness')}</span>
     {/* Вправо — светлее. Хранится обратная величина — сила затемнения, —
         поэтому ползунок её переворачивает. */}
     <input className="tt-reader-slider" type="range" min={0} max={70} value={70-Math.round(prefs.dim*100)}
      disabled={prefs.autoDim} aria-label={t('reader.brightness')}
      onChange={e=>savePrefs({...prefs,dim:(70-Number(e.target.value))/100})}/>
    </div>
   </div>:<div className="tt-reader-marks">
    {/* Переход по закладке — сразу, без оборота.
        Через оборот он не работал вовсе: `go` только заводит лист, а страница
        меняется в конце доводки — и следом тут же прячется панель. Смена
        панелей пересчитывает полосу чтения, пересчёт гасит начатый оборот, и
        страница не менялась никогда. Со стороны это выглядело так, что
        закладки не работают. Прыжок ставит страницу сам и ничего не ждёт. */}
    {marks.length===0?<p className="tt-reader-note">{t('reader.noBookmarks')}</p>:marks.map(mark=>
     <button key={mark.at} type="button" className="tt-reader-mark tt-pressable" onClick={()=>{
      seek(Math.round(mark.ratio*(total-1)));setSheet('none');setChrome(false);}}>
      <b>{Math.round(mark.ratio*100)}%</b><span>{mark.text}</span>
      <i role="button" tabIndex={0} aria-label={t('reader.removeBookmark')}
       onClick={e=>{e.stopPropagation();saveMarks(marks.filter(m=>m!==mark),ratio);}}
       onKeyDown={e=>{if(e.key==='Enter'){e.stopPropagation();saveMarks(marks.filter(m=>m!==mark),ratio);}}}><Trash2 size={16}/></i>
     </button>)}
   </div>}
  </div>}
 </div>;
}
