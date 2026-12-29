'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {api,errorText} from '@/lib/client';
import {carry,FRESH,LEAD,parseScript,parseState,phraseStep,pick,resumeAt,timeline,timeNow,type PrompterState} from '@/lib/prompter';

export type ScriptRow={id:string;title:string;updatedAt:number};
export type Script=ScriptRow&{body:string};
type Cue={state:PrompterState;/** performance.now() в момент команды */base:number};

const KEY='tt-prompter';
/** Настройки и место переживают перезапуск программы, но сам текст после него не поедет. */
function saved():PrompterState{try{return {...parseState(JSON.parse(localStorage.getItem(KEY)??'null')),playing:false,lead:0};}catch{return FRESH;}}

/**
 * Суфлёр автора. Сценарии лежат на сервере, а ход текста целиком здесь:
 * связь нужна, только чтобы открыть или сохранить сценарий.
 */
export function usePrompter(){
 const [cue,setCue]=useState<Cue>(()=>({state:saved(),base:0}));
 const [scripts,setScripts]=useState<ScriptRow[]|null>(null),[script,setScript]=useState<Script|null>(null),[problem,setProblem]=useState('');
 const latest=useRef(cue);
 const send=useCallback((patch:Partial<PrompterState>)=>{
  const c={state:parseState({...latest.current.state,...patch}),base:performance.now()};
  latest.current=c;setCue(c);try{localStorage.setItem(KEY,JSON.stringify(c.state));}catch{}
 },[]);

 const refresh=useCallback(async()=>{const r=await api<{scripts:ScriptRow[]}>('prompter');setScripts(r.scripts);return r.scripts;},[]);
 useEffect(()=>{
  let on=true;
  api<{scripts:ScriptRow[]}>('prompter').then(r=>{
   if(!on)return;setScripts(r.scripts);
   // Выбранный раньше сценарий могли удалить: открываем последний из тех, что есть.
   if(!r.scripts.some(s=>s.id===latest.current.state.script))send({script:r.scripts[0]?.id??'',part:'all',at:0,lead:0,playing:false});
  }).catch(e=>{if(on)setProblem(errorText(e));});
  return()=>{on=false;};
 },[send]);

 const {script:id,part,wpm,stops}=cue.state;
 const listed=!!scripts?.some(s=>s.id===id),loaded=script?.id===id;
 useEffect(()=>{
  if(!listed||loaded)return;let on=true;
  api<{script:Script}>('prompter?id='+encodeURIComponent(id)).then(r=>{if(on){setScript(r.script);setProblem('');}}).catch(e=>{if(on)setProblem(errorText(e));});
  return()=>{on=false;};
 },[id,listed,loaded]);
 const current=loaded?script:null;
 const scenes=useMemo(()=>current?parseScript(current.body):[],[current]);
 const shown=useMemo(()=>pick(scenes,part),[scenes,part]);
 const line=useMemo(()=>timeline(shown,wpm,stops),[shown,wpm,stops]);

 // Команды читают последнее состояние, а не то, при котором их создали: колесо и
 // сразу пробел — две команды подряд, и вторая не должна отменять первую.
 const now=useCallback(()=>{const c=latest.current;return timeNow(c.state,c.base?(performance.now()-c.base)/1000:0,line);},[line]);
 /** Старт и пауза. После паузы — с начала фразы и с отсчётом, чтобы успеть вернуться к микрофону. */
 const toggle=useCallback(()=>{
  if(!line.words.length)return;const n=now();
  if(n.held)send({at:n.t+.02,lead:0,playing:true});
  else if(n.ended)send({at:0,lead:LEAD,playing:true});
  else if(latest.current.state.playing)send({at:n.t,lead:0,playing:false});
  else send({at:resumeAt(line,n.t),lead:LEAD,playing:true});
 },[line,now,send]);
 /** Остановить, не трогая место: суфлёр закрывают. */
 const pause=useCallback(()=>{if(latest.current.state.playing)send({at:now().t,lead:0,playing:false});},[now,send]);
 const seek=useCallback((t:number)=>{const n=now();send({at:Math.min(line.duration,Math.max(0,t)),lead:n.lead,playing:latest.current.state.playing&&!n.ended});},[line,now,send]);
 const step=useCallback((by:1|-1)=>seek(phraseStep(line,now().t,by)),[line,now,seek]);
 /** Темп и остановки меняются на ходу: слово остаётся тем же, меняется только время до следующих. */
 const pace=useCallback((patch:{wpm?:number;stops?:number})=>{
  const n=now(),next=parseState({...latest.current.state,...patch});
  send({...patch,at:carry(line,timeline(shown,next.wpm,next.stops),n.t),lead:n.lead});
 },[line,now,send,shown]);
 const option=useCallback((patch:{hold?:boolean;notes?:boolean})=>{const n=now();send({...patch,at:n.t,lead:n.lead});},[now,send]);
 const choose=useCallback((to:string,p:PrompterState['part']='all')=>send({script:to,part:p,at:0,lead:0,playing:false}),[send]);
 /** Сохранённый сценарий показываем сразу, не перечитывая с сервера. */
 const put=useCallback((s:Script,p:PrompterState['part']='all')=>{setScript(s);setScripts(rows=>[{id:s.id,title:s.title,updatedAt:s.updatedAt},...(rows??[]).filter(r=>r.id!==s.id)]);choose(s.id,p);},[choose]);
 return {state:cue.state,scripts,script:current,problem,scenes,shown,line,now,toggle,pause,seek,step,pace,option,choose,put,refresh};
}
export type Prompter=ReturnType<typeof usePrompter>;
