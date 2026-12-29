'use client';
import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode} from 'react';
import {AArrowDown,AArrowUp,FlipHorizontal2,Maximize,Pause,Play,SkipBack,SkipForward,X,Minus,Plus} from 'lucide-react';
import {clock} from '@/lib/client';
import {isDesktopApp,sendDesktopCommand} from '@/lib/desktop-shell';
import {BACK_OVERLAY,pushBackLayer} from '@/lib/back-stack';
import {path,spoken,timeAtY,tokens,yAt,wordAt,WPM_MAX,WPM_MIN,type Knot} from '@/lib/prompter';
import type {Prompter} from '@/hooks/use-prompter';
import {useT} from '@/components/i18n-provider';
// Кольца кнопок — те же, что у иконок студии, но без живого блика: здесь важны кадры текста.
import '@/components/ui/liquid-metal-button.css';

const LOOK_KEY='tt-prompter-look',SCALE_MIN=60,SCALE_MAX=150;
/** Высота строки чтения: выше середины, чтобы впереди было видно больше, чем позади. */
const GUIDE=.36;
/** scale — поправка к размеру, который экран подобрал сам, в процентах. */
type Look={scale:number;mirror:boolean};
const bounded=(n:number)=>Math.min(SCALE_MAX,Math.max(SCALE_MIN,n));
function savedLook():Look{
 try{const d=JSON.parse(localStorage.getItem(LOOK_KEY)??'null') as Partial<Look>|null;if(d&&typeof d.scale==='number'&&Number.isFinite(d.scale))return {scale:bounded(d.scale),mirror:d.mirror===true};}catch{}
 return {scale:100,mirror:false};
}
type Phase='idle'|'lead'|'run'|'held'|'ended';

function Ring({label,onClick,children,size=46,teal=false,disabled=false,pressed}:{label:string;onClick:()=>void;children:ReactNode;size?:number;teal?:boolean;disabled?:boolean;pressed?:boolean}){
 return <button type="button" className={'tt-metal tt-metal-icon'+(teal?' tt-metal-teal':'')} style={{'--tt-metal-size':size+'px'} as CSSProperties} onClick={onClick} disabled={disabled} aria-label={label} title={label} aria-pressed={pressed}><span className="tt-metal-fill" aria-hidden="true"/><span className="tt-metal-content">{children}</span></button>;
}
export function Elapsed({p}:{p:Prompter}){
 const [at,setAt]=useState(0),{now}=p;
 useEffect(()=>{const tick=()=>setAt(now().t);const first=setTimeout(tick,0),timer=setInterval(tick,250);return()=>{clearTimeout(first);clearInterval(timer);};},[now]);
 return <span className="tt-pr-clock"><b>{clock(at)}</b> / {clock(p.line.duration)}</span>;
}

/**
 * Экран чтения. Место текста считается из времени, а не из прокрутки, поэтому
 * оно не теряется, когда меняются размер букв, окно или темп.
 *
 * Размер букв подбирает сам экран: он задан в долях окна (prompter.css,
 * .tt-pr-text), а кнопки «меньше» и «больше» — поправка к нему в процентах.
 */
export function PrompterReader({p,onClose}:{p:Prompter;onClose:()=>void}){
 const {t}=useT(),{line,now,toggle,step,seek,shown}=p;
 const root=useRef<HTMLDivElement|null>(null),stage=useRef<HTMLDivElement|null>(null),roll=useRef<HTMLDivElement|null>(null),bar=useRef<HTMLSpanElement|null>(null);
 const knots=useRef<Knot[]>([]),row=useRef(0),place=useRef<()=>void>(()=>{}),drag=useRef<{y:number;from:number;moved:boolean}|null>(null),hand=useRef<number|null>(null),wheel=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const [look,setLook]=useState<Look>(savedLook),[phase,setPhase]=useState<Phase>('idle'),[lead,setLead]=useState(0),[scene,setScene]=useState(0),[quiet,setQuiet]=useState(false);
 const change=useCallback((patch:(old:Look)=>Partial<Look>)=>setLook(old=>{const next={...old,...patch(old)};try{localStorage.setItem(LOOK_KEY,JSON.stringify(next));}catch{}return next;}),[]);
 const resize=useCallback((by:number)=>change(old=>({scale:bounded(old.scale+by)})),[change]);
 const refit=useCallback(()=>change(()=>({scale:100})),[change]);

 // Где какое слово стоит. Перемеряем, когда меняется текст, буквы или окно, и
 // сразу ставим текст на место: иначе один кадр он стоял бы по старым меркам.
 useLayoutEffect(()=>{
  const box=stage.current,text=roll.current;if(!box||!text)return;
  const measure=()=>{
   row.current=parseFloat(getComputedStyle(text).lineHeight)||0;
   const rows=[...text.querySelectorAll<HTMLElement>('[data-w]')].map(el=>({top:el.offsetTop,height:row.current}));
   knots.current=rows.length===line.words.length?path(line,rows):[];
   place.current();
  };
  measure();const watch=new ResizeObserver(measure);watch.observe(box);watch.observe(text);
  void document.fonts?.ready.then(measure);
  return()=>watch.disconnect();
 },[line,look,p.state.notes]);

 useEffect(()=>{
  // Пометки прочитанного не сбрасываем: при смене темпа текст вспыхивал на кадр.
  const words=roll.current?[...roll.current.querySelectorAll<HTMLElement>('[data-w]')]:[],fresh=words.findIndex(w=>!w.classList.contains('is-read'));
  let frame=0,read=fresh<0?words.length:fresh;
  for(const w of words.slice(read))w.classList.remove('is-read');
  const put=()=>{
   const box=stage.current,text=roll.current,t=now().t;if(!box||!text)return;
   // Четверть строки: строка входит чуть ниже метки и уходит чуть выше неё.
   text.style.transform=`translate3d(0,${(box.clientHeight*GUIDE-(hand.current??yAt(knots.current,t))-row.current/4).toFixed(2)}px,0)`;
   if(bar.current)bar.current.style.transform=`scaleX(${line.duration?(t/line.duration).toFixed(4):0})`;
  };
  place.current=put;
  const draw=()=>{
   const n=now();put();
   const at=line.words.length?(hand.current!==null?wordAt(line,timeAtY(knots.current,hand.current)):wordAt(line,n.t)):0;
   if(at!==read){
    for(let i=Math.min(read,at);i<Math.max(read,at);i++)words[i]?.classList.toggle('is-read',i<at);
    read=at;
   }
   setScene(line.words[at]?.scene??0);
   setPhase(n.held?'held':n.ended?'ended':!p.state.playing?'idle':n.lead>0?'lead':'run');setLead(Math.ceil(n.lead));
   frame=requestAnimationFrame(draw);
  };
  frame=requestAnimationFrame(draw);return()=>cancelAnimationFrame(frame);
 },[line,now,p.state.playing,p.state.notes]);

 /** Текст двигали рукой — место становится настоящим. */
 const release=useCallback(()=>{clearTimeout(wheel.current);const y=hand.current;if(y===null)return;seek(timeAtY(knots.current,y));hand.current=null;},[seek]);
 useEffect(()=>()=>clearTimeout(wheel.current),[]);

 // Клавиши: пробел и стрелки, а ещё PageUp/PageDown — их шлёт пульт для презентаций.
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{
   if(e.ctrlKey||e.altKey||e.metaKey)return;
   const act=({' ':()=>{if(!e.repeat)toggle();},ArrowUp:()=>step(-1),ArrowLeft:()=>step(-1),PageUp:()=>step(-1),ArrowDown:()=>step(1),ArrowRight:()=>step(1),PageDown:()=>step(1),Home:()=>seek(0),'+':()=>resize(10),'=':()=>resize(10),'-':()=>resize(-10),'0':refit,Escape:onClose} as Record<string,()=>void>)[e.key];
   if(!act)return;e.preventDefault();e.stopPropagation();release();act();
  };
  window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true);
 },[toggle,step,seek,resize,refit,release,onClose]);
 useEffect(()=>pushBackLayer(BACK_OVERLAY,()=>{onClose();return true;}),[onClose]);

 // Студия под суфлёром не ловит Tab, а после закрытия курсор возвращается на свою кнопку.
 useEffect(()=>{
  const shell=document.querySelector<HTMLElement>('.app-shell'),from=document.activeElement as HTMLElement|null;
  if(shell)shell.inert=true;root.current?.focus();
  return()=>{if(shell)shell.inert=false;from?.focus?.();if(document.fullscreenElement)void document.exitFullscreen().catch(()=>{});};
 },[]);
 // Экран не гаснет, пока открыт суфлёр. Система снимает запрет, когда вкладку прячут.
 useEffect(()=>{
  let lock:WakeLockSentinel|null=null,on=true;
  const hold=async()=>{if(document.visibilityState!=='visible'||!('wakeLock'in navigator))return;try{const got=await navigator.wakeLock.request('screen');if(on)lock=got;else void got.release();}catch{}};
  void hold();document.addEventListener('visibilitychange',hold);
  return()=>{on=false;document.removeEventListener('visibilitychange',hold);void lock?.release().catch(()=>{});};
 },[]);
 // Пока текст идёт, кнопки уходят: рядом с читаемой строкой не должно быть ничего лишнего.
 useEffect(()=>{
  const running=phase==='run'||phase==='lead';let timer:ReturnType<typeof setTimeout>;
  const wake=()=>{setQuiet(false);clearTimeout(timer);if(running)timer=setTimeout(()=>setQuiet(true),2200);};
  const first=setTimeout(wake,0);window.addEventListener('pointermove',wake);window.addEventListener('pointerdown',wake);
  return()=>{clearTimeout(first);clearTimeout(timer);window.removeEventListener('pointermove',wake);window.removeEventListener('pointerdown',wake);};
 },[phase]);

 const bound=(y:number)=>{const k=knots.current;return k.length?Math.min(k[k.length-1].y,Math.max(k[0].y,y)):0;};
 const full=()=>{if(isDesktopApp()){sendDesktopCommand('fullscreen');return;}if(document.fullscreenElement)void document.exitFullscreen();else void document.documentElement.requestFullscreen?.().catch(()=>{});};

 // Текст рисуется один раз: ход меняет только сдвиг и пометку прочитанного.
 const text=useMemo(()=>shown.map((s,si)=><section key={si}>
  <h2 className="tt-pr-scene">{s.n}{s.title?' · '+s.title:''}</h2>
  {s.lines.map((l,li)=>spoken(l)?<p key={li} className={'tt-pr-line is-'+l.kind}>{tokens(l.text).map((x,i)=>x.type==='word'
    ?<span key={i}><span data-w className={x.strong?'is-strong':undefined}>{x.text}</span>{' '}</span>
    :<span key={i} className="tt-pr-rest" aria-hidden="true">{x.long?'//':'/'} </span>)}</p>
   :p.state.notes?<p key={li} className={'tt-pr-line is-'+l.kind}>{l.text.replace(/\*\*/g,'')}</p>:null)}
 </section>),[shown,p.state.notes]);

 const here=shown[scene],off=!line.words.length;
 return <div ref={root} tabIndex={-1} className={'tt-prompter'+(quiet?' is-quiet':'')} role="dialog" aria-modal="true" aria-label={t('nav.prompter')} data-phase={phase}>
  <div className="tt-pr-card">
   <div className="tt-pr-top">
    <span className="tt-metal tt-metal-icon tt-pr-mark" style={{'--tt-metal-size':'44px'} as CSSProperties} aria-hidden="true"><span className="tt-metal-fill"/><span className="tt-metal-content"><img src="/brand/logo.png?v=0.4.1" width="38" height="38" alt=""/></span></span>
    <strong className="tt-pr-title">{here?here.n+(here.title?' · '+here.title:''):''}</strong><Elapsed p={p}/>
    <Ring label={t('prompter.close')} onClick={onClose} size={42}><X size={19}/></Ring>
    <span className="tt-pr-progress" aria-hidden="true"><span ref={bar}/></span>
   </div>
   <div ref={stage} className="tt-pr-stage" style={{'--tt-pr-scale':look.scale/100,transform:look.mirror?'scaleX(-1)':undefined} as CSSProperties}
    onPointerDown={e=>{if(e.button!==0)return;e.currentTarget.setPointerCapture(e.pointerId);drag.current={y:e.clientY,from:yAt(knots.current,now().t),moved:false};}}
    onPointerMove={e=>{const d=drag.current;if(!d)return;if(Math.abs(e.clientY-d.y)>8)d.moved=true;if(d.moved)hand.current=bound(d.from-(e.clientY-d.y));}}
    onPointerUp={()=>{const d=drag.current;drag.current=null;if(!d)return;if(d.moved)release();else toggle();}}
    onPointerCancel={()=>{drag.current=null;release();}}
    onWheel={e=>{hand.current=bound((hand.current??yAt(knots.current,now().t))+e.deltaY);clearTimeout(wheel.current);wheel.current=setTimeout(release,160);}}>
    <div className="tt-pr-text"><div ref={roll} className="tt-pr-roll">{text}</div>
     <span className="tt-pr-guide" style={{top:`${GUIDE*100}%`}} aria-hidden="true"/></div>
   </div>
   {phase==='lead'&&<div className="tt-pr-lead" aria-live="assertive"><span key={lead}>{lead}</span></div>}
   {(phase==='held'||phase==='ended')&&<p className="tt-pr-stop" role="status">{t(phase==='held'?'prompter.held':'prompter.ended')}</p>}
   <div className="tt-pr-bar">
    <div className="tt-pr-group"><Ring label={t('prompter.slower')} onClick={()=>p.pace({wpm:p.state.wpm-5})} disabled={p.state.wpm<=WPM_MIN}><Minus size={19}/></Ring>
     <span className="tt-pr-value">{t('prompter.wpm',{n:p.state.wpm})}</span>
     <Ring label={t('prompter.faster')} onClick={()=>p.pace({wpm:p.state.wpm+5})} disabled={p.state.wpm>=WPM_MAX}><Plus size={19}/></Ring></div>
    <div className="tt-pr-group"><Ring label={t('prompter.back')} onClick={()=>step(-1)} disabled={off}><SkipBack size={19}/></Ring>
     <Ring label={p.state.playing?t('prompter.pause'):t('prompter.start')} onClick={toggle} disabled={off} size={64} teal>{p.state.playing?<Pause size={26}/>:<Play size={26}/>}</Ring>
     <Ring label={t('prompter.forward')} onClick={()=>step(1)} disabled={off}><SkipForward size={19}/></Ring></div>
    <div className="tt-pr-group"><Ring label={t('prompter.smaller')} onClick={()=>resize(-10)} disabled={look.scale<=SCALE_MIN}><AArrowDown size={20}/></Ring>
     <button type="button" className="tt-pr-value tt-pr-fit" onClick={refit} title={t('prompter.fit')} aria-label={t('prompter.fit')}>{look.scale}%</button>
     <Ring label={t('prompter.larger')} onClick={()=>resize(10)} disabled={look.scale>=SCALE_MAX}><AArrowUp size={20}/></Ring></div>
    <div className="tt-pr-group"><Ring label={t('prompter.mirror')} onClick={()=>change(old=>({mirror:!old.mirror}))} pressed={look.mirror}><FlipHorizontal2 size={19}/></Ring>
     <Ring label={t('prompter.full')} onClick={full}><Maximize size={19}/></Ring></div>
   </div>
  </div>
 </div>;
}
