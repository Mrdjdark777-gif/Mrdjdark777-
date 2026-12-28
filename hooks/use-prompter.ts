'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {api} from '@/lib/client';
import {carry,FRESH,LEAD,parseScript,parseState,phraseStep,pick,resumeAt,timeline,timeNow,type PrompterState} from '@/lib/prompter';

export type ScriptRow={id:string;title:string;updatedAt:number};
export type Script=ScriptRow&{body:string};
type Cue={state:PrompterState;/** performance.now() в момент команды */base:number};
type Relay={rev:number;state:PrompterState;from:string;passed:number;others:number};

const KEY='tt-prompter';
/** Сервер отвечает не позже чем через 20 секунд; дольше — значит, соединение умерло. */
const POLL_MS=26_000;
// Имя этого экрана: по нему он узнаёт собственную команду, вернувшуюся с сервера.
const ME=typeof window==='undefined'?'':Math.random().toString(36).slice(2,12).padEnd(6,'0');
function saved():PrompterState{try{return {...parseState(JSON.parse(localStorage.getItem(KEY)??'null')),playing:false,lead:0};}catch{return FRESH;}}

/**
 * Суфлёр на этом экране. Команда сначала срабатывает здесь и только потом
 * уходит на сервер, поэтому чтение не ждёт сеть, а если связь пропала —
 * продолжается; второй экран догонит, когда она вернётся.
 */
export function usePrompter(){
 const [cue,setCue]=useState<Cue>(()=>({state:saved(),base:0}));
 const [scripts,setScripts]=useState<ScriptRow[]|null>(null),[script,setScript]=useState<Script|null>(null),[missing,setMissing]=useState(false);
 const [others,setOthers]=useState(0),[linked,setLinked]=useState(true);
 const latest=useRef(cue),outbox=useRef<{busy:boolean;next:Cue|null}>({busy:false,next:null});
 const apply=useCallback((c:Cue)=>{latest.current=c;setCue(c);try{localStorage.setItem(KEY,JSON.stringify(c.state));}catch{}},[]);

 // Команды уходят по одной: две одновременно могли бы прийти в обратном порядке.
 const post=useCallback(async(c:Cue)=>{
  const box=outbox.current;box.next=c;if(box.busy)return;
  box.busy=true;
  try{while(box.next){const n=box.next;box.next=null;await api('prompter',{action:'state',state:n.state,from:ME,age:(performance.now()-n.base)/1000});}setLinked(true);}
  catch{setLinked(false);}
  finally{box.busy=false;}
 },[]);

 useEffect(()=>{
  let on=true,call=new AbortController();
  // Сеть пропала, вернулась или планшет проснулся: висящий запрос уже ничего
  // не принесёт, а сам об этом не скажет, — начинаем новый.
  const again=()=>{if(!navigator.onLine)setLinked(false);if(document.visibilityState==='visible')call.abort();};
  for(const e of ['offline','online'])window.addEventListener(e,again);
  document.addEventListener('visibilitychange',again);
  void (async()=>{
   for(let rev=0,first=true,lost=false;on;){
    call=new AbortController();const limit=setTimeout(()=>call.abort(),POLL_MS);
    try{
     // После обрыва спрашиваем с нуля: ответ придёт сразу, и видно, что связь есть.
     const r=await api<Relay>(`prompter?since=${lost?0:rev}&from=${ME}`,undefined,{signal:call.signal});
     if(!on)return;
     setLinked(true);setOthers(r.others);
     if(r.rev!==rev){
      // Команд на сервере ещё не было (он перезапустился): возвращаем ему своё место.
      if(!r.from){if(latest.current.state.script)void post(latest.current);}
      else if(first||r.from!==ME)apply({state:parseState(r.state),base:performance.now()-r.passed*1000});
      rev=r.rev;
     }
     first=lost=false;
    }catch{
     if(!on)return;
     lost=true;
     if(!call.signal.aborted||!navigator.onLine){setLinked(false);await new Promise(done=>setTimeout(done,1000));}
    }finally{clearTimeout(limit);}
   }
  })();
  return()=>{on=false;for(const e of ['offline','online'])window.removeEventListener(e,again);document.removeEventListener('visibilitychange',again);call.abort();};
 },[apply,post]);

 const refresh=useCallback(async()=>{const r=await api<{scripts:ScriptRow[]}>('prompter');setScripts(r.scripts);return r.scripts;},[]);
 useEffect(()=>{let on=true;api<{scripts:ScriptRow[]}>('prompter').then(r=>{if(on)setScripts(r.scripts);}).catch(()=>{});return()=>{on=false;};},[]);

 const {script:id,edition,part,wpm,stops}=cue.state;
 useEffect(()=>{
  if(!id)return;let on=true;
  api<{script:Script}>('prompter?id='+encodeURIComponent(id)).then(r=>{if(on){setScript(r.script);setMissing(false);}}).catch(()=>{if(on)setMissing(true);});
  return()=>{on=false;};
 },[id,edition]);
 const current=script?.id===id?script:null;
 const scenes=useMemo(()=>current?parseScript(current.body):[],[current]);
 const shown=useMemo(()=>pick(scenes,part),[scenes,part]);
 const line=useMemo(()=>timeline(shown,wpm,stops),[shown,wpm,stops]);

 const now=useCallback(()=>timeNow(cue.state,cue.base?(performance.now()-cue.base)/1000:0,line),[cue,line]);
 const send=useCallback((patch:Partial<PrompterState>)=>{
  const c={state:parseState({...latest.current.state,...patch}),base:performance.now()};
  apply(c);void post(c);
 },[apply,post]);

 /** Старт и пауза. После паузы — с начала фразы и с отсчётом, чтобы успеть вернуться к микрофону. */
 const toggle=useCallback(()=>{
  if(!line.words.length)return;const n=now();
  if(n.held)send({at:n.t+.02,lead:0,playing:true});
  else if(n.ended)send({at:0,lead:LEAD,playing:true});
  else if(cue.state.playing)send({at:n.t,lead:0,playing:false});
  else send({at:resumeAt(line,n.t),lead:LEAD,playing:true});
 },[cue,line,now,send]);
 const seek=useCallback((t:number)=>{const n=now();send({at:Math.min(line.duration,Math.max(0,t)),lead:n.lead,playing:cue.state.playing&&!n.ended});},[cue,line,now,send]);
 const step=useCallback((by:1|-1)=>seek(phraseStep(line,now().t,by)),[line,now,seek]);
 /** Темп и остановки меняются на ходу: слово остаётся тем же, меняется только время до следующих. */
 const pace=useCallback((patch:{wpm?:number;stops?:number})=>{
  const n=now(),next=parseState({...cue.state,...patch});
  send({...patch,at:carry(line,timeline(shown,next.wpm,next.stops),n.t),lead:n.lead});
 },[cue,line,now,send,shown]);
 const option=useCallback((patch:{hold?:boolean;notes?:boolean})=>{const n=now();send({...patch,at:n.t,lead:n.lead});},[now,send]);
 const choose=useCallback((s:{id:string;updatedAt:number},p:PrompterState['part']='all')=>send({script:s.id,edition:s.updatedAt,part:p,at:0,lead:0,playing:false}),[send]);
 return {state:cue.state,scripts,script:current,missing,scenes,shown,line,others,linked,now,toggle,seek,step,pace,option,choose,refresh};
}
export type Prompter=ReturnType<typeof usePrompter>;
