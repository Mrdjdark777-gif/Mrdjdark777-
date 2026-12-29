'use client';
import './home-soft.css';
import {useEffect,useRef,useState} from 'react';
import {BookOpen,ChevronRight,Clock,EyeOff,Play,MoreHorizontal,X} from 'lucide-react';
import {Dialog,DialogContent,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {pushBackLayer,BACK_MENU} from '@/lib/back-stack';
import {homeScene,heroPicture,type ScenePost} from '@/lib/home-scene';
import {kindTagKey} from '@/lib/audio-category';
import {useTilt} from '@/hooks/use-tilt';
import {useDrum} from '@/hooks/use-drum';
import {hideResume,readProgress,readResumeHidden} from '@/lib/listening-progress';
import {readSeen,readHidden,hideHighlight} from '@/lib/seen-posts';
import {useT} from '@/components/i18n-provider';
import {clock,haptic,coverSrc} from '@/lib/client';
import {Artwork} from './artwork';

/** Главная по эталону владельца: кадр с надписью сверху и кнопкой снизу,
 * карусель свежего, строка архива, карточка поддержки с площадками.
 * Навигация, плеер и видимость публикаций работают как раньше.
 */
const HOLD_MS=500;
type Live={id:string;title:string;cover:boolean};
const coverOf=(p:ScenePost)=>coverSrc(p);
/**
 * Обложка плитки карусели.
 *
 * Плитка на телефоне — около 145 точек по ширине. При тройной плотности экрана
 * это 435 настоящих точек, и 480 с запасом их покрывает. Оригинал в 1080×1350
 * здесь не нужен ни одним пикселем, а распаковывать его браузер обязан целиком
 * — на это и вставала лента при быстром броске.
 */
const tileCover=(p:ScenePost)=>coverSrc(p,480);

export function HomeSceneView<T extends ScenePost>({posts,live,onOpen,onOpenLive,liveAction,archive,support,links,appLink,pinned,poster,noHero}:{
 posts:T[];live:Live|null;onOpen:(post:T,resume?:boolean)=>void;onOpenLive:()=>void;liveAction:string;
 archive?:React.ReactNode;support:React.ReactNode;links?:React.ReactNode;appLink?:React.ReactNode;pinned?:string|null;
 /** Постер главной и выпуск, для которого он загружен. */
 poster?:{post:string;src:string}|null;
 /** Публикации, которые не встают в кадр сами: записи эфиров. */
 noHero?:string[];
}){
 const {t}=useT();
 const [device,setDevice]=useState<{progress:ReturnType<typeof readProgress>;seen:string[];hidden:string[]}>({progress:[],seen:[],hidden:[]});
 const [menu,setMenu]=useState<{id:string;title:string}|null>(null);
 const hold=useRef<ReturnType<typeof setTimeout>|null>(null),held=useRef(false);
 // Прогресс, открытые и убранные карточки лежат в хранилище устройства,
 // поэтому читаются после первой отрисовки: на сервере localStorage нет.
 useEffect(()=>{
  const update=()=>{const off=readResumeHidden();
   setDevice({progress:readProgress().filter(p=>!off.includes(p.id)),seen:readSeen(),hidden:readHidden().map(h=>h.id)});};
  const timer=setTimeout(update,0);
  for(const event of ['tt-progress','tt-seen','tt-hidden'])window.addEventListener(event,update);
  return()=>{clearTimeout(timer);for(const event of ['tt-progress','tt-seen','tt-hidden'])window.removeEventListener(event,update);};
 },[]);
 useEffect(()=>()=>{if(hold.current)clearTimeout(hold.current);},[]);
 useEffect(()=>menu?pushBackLayer(BACK_MENU,()=>{setMenu(null);return true;}):undefined,[menu]);

 // Лента свежего — барабан на Embla; всё про бросок, круг и выделение
 // середины живёт в hooks/use-drum.ts.
 const {setView,view:reel}=useDrum();

 // Карточки живут вслед за рукой. Сдвиг пишется один раз в кадр на всю полосу,
 // карточки наследуют его переменными — см. hooks/use-tilt.ts.
 //
 // Второй довод обязателен. Подписка на датчик ставится в эффекте, а эффект
 // без него срабатывал один раз — при первом рисовании экрана. Карусели в тот
 // момент ещё нет: выпуски приходят с сервера позже. Подписка не находила, к
 // чему прицепиться, и больше не повторялась — наклон не работал вовсе, и
 // владелец это увидел. Теперь довод меняется, когда выпуски пришли, и эффект
 // повторяется уже по готовой карусели.
 useTilt(reel,posts.length>0);

 const picked=homeScene({posts,progress:device.progress,seen:device.seen,hidden:device.hidden,pinned,noHero});

 // homeScene отдаёт свой узкий тип; открывать нужно исходную публикацию со
 // всеми полями, поэтому находим её по id.
 const hero=picked.hero?posts.find(p=>p.id===picked.hero!.id)??null:null;
 const resume=picked.resume?{...picked.resume,post:posts.find(p=>p.id===picked.resume!.post.id)!}:null;
 // Свежее — то, чего ещё нет в кадре и в строке «Продолжить»: повторять
 // один и тот же выпуск в двух местах подряд незачем.
 const shown=new Set([hero?.id,resume?.post.id].filter(Boolean) as string[]);
 const latest=posts.filter(p=>p.published===1&&!shown.has(p.id)&&!device.hidden.includes(p.id))
  .sort((a,b)=>b.createdAt-a.createdAt).slice(0,12);
 // Лента барабана: при малом числе выпусков — повторы по кругу, не меньше
 // шестнадцати карточек. Шестнадцать карточек шире любого окна приложения
 // (лежачий телефон ~915, планшет боком ~790, колонка на мониторе 980) с
 // запасом на перестановку. Один выпуск крутить незачем — он стоит один.
 const copies=latest.length>=8||latest.length<2?1:Math.ceil(16/latest.length);
 const tiles=Array.from({length:copies},(_,copy)=>latest.map(p=>({p,copy}))).flat();
  const heroCover=hero?heroPicture(hero.id,poster,coverOf(hero)):'';
 const heroResume=resume?.post.id===hero?.id?resume:null;
 const heroAction=heroResume?t('home.continue'):hero?.kind==='podcast'?t('post.listen'):hero?.kind==='video'?t('post.watch'):t('post.read');
 // Надстрочная надпись в кадре — вид публикации, а у аудио — его тип из
 // данных записи (lib/audio-category.ts). Выдумывать «тему» нельзя.
 const heroKind=hero?t(kindTagKey(hero)):'';
 // Полоса под кнопкой показывает настоящее место в выпуске, а не оформление:
 // нет длительности — нет и полосы.
 const press=hero?{
  onPointerDown:(e:React.PointerEvent)=>{if(e.button!==0)return;held.current=false;if(hold.current)clearTimeout(hold.current);hold.current=setTimeout(()=>{held.current=true;haptic();setMenu({id:hero.id,title:hero.title});},HOLD_MS);},
  onPointerUp:()=>{if(hold.current)clearTimeout(hold.current);},
  onPointerLeave:()=>{if(hold.current)clearTimeout(hold.current);},
  onPointerCancel:()=>{if(hold.current)clearTimeout(hold.current);held.current=true;},
  onContextMenu:(e:React.MouseEvent)=>e.preventDefault(),
 }:{};
 return <div className="immersion tt-soft-home">
  {/* Нажатие на сам постер открывает то, что автор к нему привязал, — как
      кнопка под ним. Долгое нажатие по-прежнему открывает меню выпуска, и
      после него обычное нажатие не срабатывает. */}
  <section className={'scene'+(heroCover?'':' scene-fallback')+(hero?' is-tappable':'')} {...press}
   onClick={hero?()=>{if(held.current){held.current=false;return;}haptic();onOpen(hero,!!heroResume);}:undefined}>
   <Artwork className="scene-photo" src={heroCover} referrerPolicy="no-referrer" fallback={<img className="scene-mark" src="/brand/logo.png?v=0.4.1" alt="" width="132" height="132"/>}/>
   <div className="scene-shade" aria-hidden="true"/>
   {hero?<>
    <button type="button" className="scene-menu tt-pressable" aria-label={t('player.menu')} onPointerDown={e=>e.stopPropagation()} onClick={e=>{e.stopPropagation();haptic();setMenu({id:hero.id,title:hero.title});}}><MoreHorizontal size={20}/></button>
    {/* На постере название уже нарисовано — своё мы поверх не кладём. Оно
        остаётся в разметке для экранных дикторов и для проверок, но не
        показывается. Видна только надстрочная подпись: по ней понятно,
        история это, видео или аудио. */}
    <div className="scene-copy">
     <span className="soft-eyebrow">{heroKind}</span>
     <h2 className="scene-title is-hidden-text">{hero.title}</h2>
    </div>
   </>:<div className="scene-copy"><h2 className="scene-title">{t('home.emptyTitle')}</h2><p className="scene-meta">{t('home.emptyNote')}</p></div>}
  </section>
  {/* Полосы прогресса под кнопкой больше нет — владелец убрал её («что это
      за полоса… почему её нельзя убрать»). Место остановки видно в самой
      кнопке: «Продолжить · 1:29».
      Кнопка стоит ПОД постером, а не на нём: на афише внизу своя надпись, и
      кнопка её закрывала. Долгое нажатие обрабатывается и здесь: выйдя из
      кадра, кнопка перестала открывать меню выпуска, потому что обработчик
      висел только на кадре. */}
  {hero&&<div className="soft-hero-foot" {...press}>
   <button type="button" className={'scene-action'+(heroResume?' has-reset':'')} onClick={()=>{if(held.current){held.current=false;return;}haptic();onOpen(hero,!!heroResume);}}>{hero.kind==='story'?<BookOpen size={19}/>:<Play size={19} fill="currentColor"/>}{heroAction}{heroResume&&heroResume.position>0&&<span className="scene-action-time">· {clock(heroResume.position)}</span>}</button>
   {/* Крестик внутри плашки «Продолжить»: убирает место остановки, и
       кнопка снова «Слушать» с начала (14 октября владелец). */}
   {heroResume&&<button type="button" className="scene-action-reset tt-pressable" aria-label={t('home.resumeReset')} title={t('home.resumeReset')}
    onClick={()=>{haptic();hideResume(hero.id);}}><X size={16}/></button>}
  </div>}

  {/* Всё, что не кадр, собрано в одну обёртку. На телефоне она прозрачна
      (display:contents) и порядок блоков ровно тот же, что был. На мониторе
      она становится правой колонкой рядом с кадром: сеткой это не собиралось
      — правых блоков переменное число, и растянутый на все строки кадр
      наплодил бы пустых строк с промежутками между ними. */}
  <div className="scene-side">
  {/* Описание канала на мониторе живёт здесь, а не поверх фотографии: там оно
      мелкое и лежит на снимке, а правая колонка на небольшом канале пустует. */}
  <p className="side-intro">{t('home.channelIntro')}</p>
  {/* Под кадром — одна строка, а не стопка. Идёт эфир — он и стоит здесь, он
      важнее и заканчивается; нет эфира — строка «Продолжить». Раньше сюда
      сходились обе сразу, и экран превращался в лестницу из плашек. */}
  {live?<button type="button" className="live-strip tt-pressable" onClick={()=>{haptic();onOpenLive();}}>
   <span className="live-dot" aria-hidden="true"/><span className="live-strip-copy"><strong>{live.title}</strong><span>{t('live.authorOnAir')}</span></span>
   <span className="live-strip-action">{liveAction}<ChevronRight size={17}/></span>
  </button>:resume&&!heroResume?<div className="resume-wrap">
   <button type="button" className="resume-row tt-pressable" onClick={()=>{haptic();onOpen(resume.post,true);}}>
    <Clock size={18}/><span className="resume-copy"><span className="resume-label">{t('home.continue')}</span>
    <span className="resume-sep" aria-hidden="true">·</span><span className="resume-time">{clock(resume.position)}</span></span>
   </button>
   {/* Строку можно убрать: выпуск могли включить случайно или больше к нему не
       возвращаться, а деться от неё было некуда. */}
   <button type="button" className="resume-close tt-pressable" aria-label={t('home.continueHide')} title={t('home.continueHide')}
    onClick={()=>{haptic();hideResume(resume.post.id);}}><X size={17}/></button>
  </div>:null}

  {latest.length>0&&<section className="soft-catalog" aria-label={t('home.freshList')}>
   <div className="soft-catalog-head">
    <h3>{t('home.freshList')}</h3>
   </div>
   {/* Барабан: Embla двигает ленту переносом и переставляет крайние карточки
       на другой конец, поэтому края нет. Круг Embla включает, только когда
       карточек больше, чем помещается в окно с запасом. У владельца их
       четыре-пять, и на лежачем экране круг молча выключался: лента вставала
       с пустотой сбоку и не центровалась (его видео с поворотом). Поэтому
       при малом числе выпусков лента повторяет их по кругу: повторы — те же
       кнопки, но скрыты от экранного диктора и клавиатуры. */}
   <div className="soft-carousel" ref={setView} role="region" aria-roledescription="carousel" aria-label={t('home.freshList')}>
   <ul className="soft-reel">
    {tiles.map(({p,copy})=>{const kindLabel=t(kindTagKey(p));
     return <li key={p.id+':'+copy} aria-hidden={copy?true:undefined}>
      <button type="button" className="soft-episode tt-pressable" title={kindLabel+' · '+p.title} tabIndex={copy?-1:undefined} onClick={()=>{haptic();onOpen(p);}}>
      <span className="soft-art">
       {/* Без обложки — знак канала. */}
       <Artwork src={tileCover(p)} loading="lazy" decoding="async" referrerPolicy="no-referrer" fallback={<img className="soft-mark" src="/brand/logo.png?v=0.4.1" alt="" width="72" height="72"/>}/>
       {/* Вид публикации — словом вверху обложки. Значок владелец отверг:
           наушники и камера читаются хуже, чем «АУДИО» и «ВИДЕО». Кнопки
           воспроизведения на карточке нет — вся карточка и есть кнопка. */}
       <span className="soft-kind">{kindLabel}</span>
      </span>
      <strong>{p.title}</strong>
     </button></li>;})}
   </ul>
   </div>
  </section>}
  {/* Архив эфиров — вход в раздел, а не выпуск. Карточкой в карусели он
      выглядел как публикация, которую можно включить; строкой во всю ширину
      он читается тем, чем является. */}
  {archive&&<div className="soft-archive-row">{archive}</div>}
  {appLink&&<div className="soft-app-link">{appLink}</div>}
  {/* Последний блок содержимого; глобальный плеер и вкладки живут снаружи. */}
  <section className="soft-support">
   {support}
   {links&&<div className="soft-socials"><span className="soft-socials-label">{t('home.socialsLabel')}</span>{links}</div>}
  </section>
  </div>

  <Dialog open={!!menu} onOpenChange={open=>{if(!open)setMenu(null);}}>
   <DialogContent aria-describedby={undefined}>
    <DialogHeader><DialogTitle>{menu?.title}</DialogTitle></DialogHeader>
    <button className="card-menu-action" onClick={()=>{if(menu)hideHighlight(menu.id,0);setMenu(null);}}><EyeOff size={18}/>{t('home.hideCard')}</button>
    <button className="quiet-button" onClick={()=>setMenu(null)}>{t('common.cancel')}</button>
   </DialogContent>
  </Dialog>
 </div>;
}
