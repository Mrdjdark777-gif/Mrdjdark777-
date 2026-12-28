'use client';
import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from 'react';
import {AArrowDown,AArrowUp,FlipHorizontal2,Maximize,Pause,Play,SkipBack,SkipForward,X,Minus,Plus,Loader2} from 'lucide-react';
import {clock} from '@/lib/client';
import {isDesktopApp,sendDesktopCommand} from '@/lib/desktop-shell';
import {BACK_OVERLAY,pushBackLayer} from '@/lib/back-stack';
import {path,spoken,timeAtY,tokens,yAt,wordAt,WPM_MAX,WPM_MIN,type Knot} from '@/lib/prompter';
import type {Prompter} from '@/hooks/use-prompter';
import {useT} from '@/components/i18n-provider';

const FONT_KEY='tt-prompter-screen',FONT_MIN=28,FONT_MAX=120;
/** Высота строки чтения: выше середины, чтобы впереди было видно больше, чем позади. */
const GUIDE=.36,LINE=1.42;
type Look={font:number;mirror:boolean};
function savedLook():Look{
 try{const d=JSON.parse(localStorage.getItem(FONT_KEY)??'null') as Partial<Look>|null;if(d&&typeof d.font==='number')return {font:Math.min(FONT_MAX,Math.max(FONT_MIN,d.font)),mirror:d.mirror===true};}catch{}
 return {font:innerWidth<700?34:58,mirror:false};
}
type Phase='idle'|'lead'|'run'|'held'|'ended';

/** Кнопки хода. Одни и те же на экране чтения и на пульте в разделе. */
export function Transport({p}:{p:Prompter}){
 const {t}=useT(),off=!p.line.words.length;
 return <div className="tt-pr-transport">
  <button type="button" className="tt-pr-key" onClick={()=>p.step(-1)} disabled={off} aria-label={t('prompter.back')} title={t('prompter.back')}><SkipBack size={20}/></button>
  <button type="button" className="tt-pr-key tt-pr-play" onClick={p.toggle} disabled={off} aria-label={p.state.playing?t('prompter.pause'):t('prompter.start')} title={p.state.playing?t('prompter.pause'):t('prompter.start')}>{p.state.playing?<Pause size={24}/>:<Play size={24}/>}</button>
  <button type="button" className="tt-pr-key" onClick={()=>p.step(1)} disabled={off} aria-label={t('prompter.forward')} title={t('prompter.forward')}><SkipForward size={20}/></button>
 </div>;
}
export function Elapsed({p}:{p:Prompter}){
 const [at,setAt]=useState(0),{now}=p;
 useEffect(()=>{const tick=()=>setAt(now().t);const first=setTimeout(tick,0),timer=setInterval(tick,250);return()=>{clearTimeout(first);clearInterval(timer);};},[now]);
 return <span className="tt-pr-clock">{clock(at)} / {clock(p.line.duration)}</span>;
}

/**
 * Экран чтения. Место текста считается из общего времени, а не из прокрутки,
 * поэтому монитор и планшет с разным размером букв стоят на одном слове.
 */
export function PrompterReader({p,onClose}:{p:Prompter;onClose:()=>void}){
 const {t}=useT(),{line,now,toggle,step,seek,shown}=p;
 const stage=useRef<HTMLDivElement|null>(null),roll=useRef<HTMLDivElement|null>(null);
 const knots=useRef<Knot[]>([]),drag=useRef<{y:number;from:number;moved:boolean}|null>(null),hand=useRef<number|null>(null),wheel=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 const [look,setLook]=useState<Look>(savedLook),[phase,setPhase]=useState<Phase>('idle'),[lead,setLead]=useState(0),[scene,setScene]=useState(0),[quiet,setQuiet]=useState(false);
 const change=(next:Look)=>{setLook(next);try{localStorage.setItem(FONT_KEY,JSON.stringify(next));}catch{}};
 const resize=useCallback((by:number)=>setLook(old=>{const next={...old,font:Math.min(FONT_MAX,Math.max(FONT_MIN,old.font+by))};try{localStorage.setItem(FONT_KEY,JSON.stringify(next));}catch{}return next;}),[]);

 // Где какое слово стоит. Перемеряем, когда меняется текст, буквы или окно.
 useLayoutEffect(()=>{
  const box=stage.current,text=roll.current;if(!box||!text)return;
  const measure=()=>{
   const rows=[...text.querySelectorAll<HTMLElement>('[data-w]')].map(el=>({top:el.offsetTop,height:look.font*LINE}));
   knots.current=rows.length===line.words.length?path(line,rows):[];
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
  const draw=()=>{
   const n=now(),box=stage.current,text=roll.current;
   if(box&&text){
    // Четверть строки: строка входит чуть ниже метки и уходит чуть выше неё.
    const y=hand.current??yAt(knots.current,n.t);
    text.style.transform=`translate3d(0,${(box.clientHeight*GUIDE-y-look.font*LINE/4).toFixed(2)}px,0)`;
    const at=line.words.length?(hand.current!==null?wordAt(line,timeAtY(knots.current,hand.current)):wordAt(line,n.t)):0;
    if(at!==read){
     for(let i=Math.min(read,at);i<Math.max(read,at);i++)words[i]?.classList.toggle('is-read',i<at);
     read=at;
    }
    setScene(line.words[at]?.scene??0);
   }
   setPhase(n.held?'held':n.ended?'ended':!p.state.playing?'idle':n.lead>0?'lead':'run');setLead(Math.ceil(n.lead));
   frame=requestAnimationFrame(draw);
  };
  frame=requestAnimationFrame(draw);return()=>cancelAnimationFrame(frame);
 },[line,now,look,p.state.playing,p.state.notes]);

 // Клавиши: пробел и стрелки, а ещё PageUp/PageDown — их шлёт пульт для презентаций.
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{
   if(e.ctrlKey||e.altKey||e.metaKey)return;
   const act=({' ':()=>{if(!e.repeat)toggle();},ArrowUp:()=>step(-1),ArrowLeft:()=>step(-1),PageUp:()=>step(-1),ArrowDown:()=>step(1),ArrowRight:()=>step(1),PageDown:()=>step(1),Home:()=>seek(0),'+':()=>resize(4),'=':()=>resize(4),'-':()=>resize(-4),Escape:onClose} as Record<string,()=>void>)[e.key];
   if(!act)return;e.preventDefault();e.stopPropagation();act();
  };
  window.addEventListener('keydown',key,true);return()=>window.removeEventListener('keydown',key,true);
 },[toggle,step,seek,resize,onClose]);
 useEffect(()=>pushBackLayer(BACK_OVERLAY,()=>{onClose();return true;}),[onClose]);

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

 const release=()=>{const y=hand.current;if(y===null)return;seek(timeAtY(knots.current,y));hand.current=null;};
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

 const waiting=!p.state.script||p.missing,here=shown[scene];
 return <div className={'tt-prompter'+(quiet?' is-quiet':'')} role="dialog" aria-modal="true" aria-label={t('nav.prompter')} data-phase={phase}>
  <div ref={stage} className="tt-pr-stage" style={{fontSize:look.font,lineHeight:LINE,transform:look.mirror?'scaleX(-1)':undefined}}
   onPointerDown={e=>{if(e.button!==0)return;e.currentTarget.setPointerCapture(e.pointerId);drag.current={y:e.clientY,from:yAt(knots.current,now().t),moved:false};}}
   onPointerMove={e=>{const d=drag.current;if(!d)return;if(Math.abs(e.clientY-d.y)>8)d.moved=true;if(d.moved)hand.current=bound(d.from-(e.clientY-d.y));}}
   onPointerUp={()=>{const d=drag.current;drag.current=null;if(!d)return;if(d.moved)release();else toggle();}}
   onPointerCancel={()=>{drag.current=null;release();}}
   onWheel={e=>{hand.current=bound((hand.current??yAt(knots.current,now().t))+e.deltaY);clearTimeout(wheel.current);wheel.current=setTimeout(release,160);}}>
   <div ref={roll} className="tt-pr-roll">{text}</div>
   <span className="tt-pr-guide" style={{top:`${GUIDE*100}%`}} aria-hidden="true"/>
  </div>
  {waiting?<p className="tt-pr-note">{t(p.missing?'prompter.gone':'prompter.waiting')}</p>:!p.script&&<p className="tt-pr-note"><Loader2 className="spin"/></p>}
  {phase==='lead'&&<span className="tt-pr-lead" key={lead} aria-live="assertive">{lead}</span>}
  {(phase==='held'||phase==='ended')&&!waiting&&<p className="tt-pr-stop" role="status">{t(phase==='held'?'prompter.held':'prompter.ended')}</p>}
  <div className="tt-pr-top"><span>{here?here.n+(here.title?' · '+here.title:''):''}</span>{!p.linked&&<span className="tt-pr-offline" role="status">{t('prompter.offline')}</span>}<Elapsed p={p}/>
   <button type="button" className="tt-pr-key" onClick={onClose} aria-label={t('prompter.close')} title={t('prompter.close')}><X size={22}/></button></div>
  <div className="tt-pr-bar">
   <div className="tt-pr-group"><button type="button" className="tt-pr-key" onClick={()=>p.pace({wpm:p.state.wpm-5})} disabled={p.state.wpm<=WPM_MIN} aria-label={t('prompter.slower')} title={t('prompter.slower')}><Minus size={20}/></button>
    <span className="tt-pr-value">{t('prompter.wpm',{n:p.state.wpm})}</span>
    <button type="button" className="tt-pr-key" onClick={()=>p.pace({wpm:p.state.wpm+5})} disabled={p.state.wpm>=WPM_MAX} aria-label={t('prompter.faster')} title={t('prompter.faster')}><Plus size={20}/></button></div>
   <Transport p={p}/>
   <div className="tt-pr-group"><button type="button" className="tt-pr-key" onClick={()=>resize(-4)} aria-label={t('prompter.smaller')} title={t('prompter.smaller')}><AArrowDown size={20}/></button>
    <button type="button" className="tt-pr-key" onClick={()=>resize(4)} aria-label={t('prompter.larger')} title={t('prompter.larger')}><AArrowUp size={20}/></button>
    <button type="button" className="tt-pr-key" aria-pressed={look.mirror} onClick={()=>change({...look,mirror:!look.mirror})} aria-label={t('prompter.mirror')} title={t('prompter.mirror')}><FlipHorizontal2 size={20}/></button>
    <button type="button" className="tt-pr-key" onClick={full} aria-label={t('prompter.full')} title={t('prompter.full')}><Maximize size={20}/></button></div>
  </div>
 </div>;
}
