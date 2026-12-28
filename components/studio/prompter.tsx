'use client';
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {FileUp,Maximize2,Pencil,Plus,Tablet,Trash2} from 'lucide-react';
import {toast} from 'sonner';
import {Dialog,DialogContent,DialogDescription,DialogHeader,DialogTitle} from '@/components/ui/dialog';
import {AlertDialog,AlertDialogAction,AlertDialogCancel,AlertDialogContent,AlertDialogDescription,AlertDialogFooter,AlertDialogHeader,AlertDialogTitle} from '@/components/ui/alert-dialog';
import {AppQr} from '@/components/studio/app-qr';
import {Elapsed,PrompterReader,Transport} from '@/components/studio/prompter-reader';
import {usePrompter,type Script} from '@/hooks/use-prompter';
import {api,clock,errorText} from '@/lib/client';
import {importScript,parseScript,pick,timeline,wordCount,SCRIPT_MAX,STOPS,WPM_MAX,WPM_MIN,type Part} from '@/lib/prompter';
import {useT} from '@/components/i18n-provider';
import '@/components/studio/prompter.css';

/** Адрес второго экрана: планшет сразу открывает текст и слушает ПК. */
const SCREEN='/?view=prompter&screen=1';
const FILE_MAX=5*1024*1024;
const STOP_KEYS=['prompter.stopsShort','prompter.stopsPlain','prompter.stopsLong'] as const;

/** Раздел «Суфлёр» в студии автора: сценарии, что читать, темп и второй экран. */
export function PrompterSection({screen,onReading}:{screen:boolean;onReading:(open:boolean)=>void}){
 const {t}=useT(),p=usePrompter(),{state,script,scenes}=p;
 const [reading,setReading]=useState(screen),[draft,setDraft]=useState<{id?:string;title:string;body:string;dirty:boolean}|null>(null),[busy,setBusy]=useState(false),[remove,setRemove]=useState(false);
 const file=useRef<HTMLInputElement|null>(null);
 const close=useCallback(()=>setReading(false),[]);
 useEffect(()=>{onReading(reading);return()=>onReading(false);},[reading,onReading]);
 const parts=useMemo(()=>{
  const time=(part:Part)=>timeline(pick(scenes,part),state.wpm,state.stops).duration;
  return [{part:'all' as Part,name:t('prompter.all'),time:time('all')},...(scenes.some(s=>s.lines.some(l=>l.kind==='host'))?[{part:'host' as Part,name:t('prompter.host'),time:time('host')}]:[]),
   ...(scenes.length>1?scenes.map((s,i)=>({part:`s${i}` as Part,name:s.n+(s.title?' · '+s.title:''),time:time(`s${i}`)})):[])];
 },[scenes,state.wpm,state.stops,t]);
 const words=useMemo(()=>wordCount(p.shown),[p.shown]),silent=state.part==='all'?p.shown.reduce((n,s)=>n+s.silent,0):0;

 async function save(d:{id?:string;title:string;body:string}){
  setBusy(true);
  try{
   const {script:s}=await api<{script:Script}>('prompter',{action:'save',...d});
   // Правка того же сценария оставляет выбранную сцену, новый открывается с начала.
   p.choose(s,d.id===state.script?state.part:'all');setDraft(null);await p.refresh();toast.success(t('prompter.saved'));
  }catch(e){toast.error(errorText(e));}finally{setBusy(false);}
 }
 async function take(f:File){
  if(f.size>FILE_MAX){toast.error(t('err.scriptTooLong'));return;}
  const got=importScript(await f.text());
  if(!got){toast.error(t('prompter.badFile'));return;}
  await save({title:(got.title||f.name.replace(/\.[^.]+$/,'')).slice(0,160),body:got.body});
 }
 async function drop(){
  if(!script)return;
  try{await api('prompter',{action:'delete',id:script.id});const rest=await p.refresh();p.choose(rest[0]??{id:'',updatedAt:0});toast.success(t('confirm.deleted'));}catch(e){toast.error(errorText(e));}
 }
 const ready=!!draft&&!!draft.title.trim()&&!!draft.body.trim()&&draft.body.length<=SCRIPT_MAX;
 return <div className="tt-pr-section">
  <section className="settings-panel tt-pr-scripts">
   <h2>{t('prompter.scripts')}</h2>
   {p.scripts&&!p.scripts.length&&<p>{t('prompter.empty')}</p>}
   <ul>{p.scripts?.map(s=><li key={s.id}><button type="button" aria-pressed={s.id===state.script} onClick={()=>{if(s.id!==state.script)p.choose(s);}}>{s.title}</button></li>)}</ul>
   <div className="settings-actions"><button type="button" className="secondary-button" disabled={busy} onClick={()=>file.current?.click()}><FileUp size={16}/>{t('prompter.import')}</button>
    <button type="button" className="secondary-button" onClick={()=>setDraft({title:'',body:'',dirty:false})}><Plus size={16}/>{t('prompter.new')}</button></div>
   <input type="file" accept=".html,.htm,.txt,.md,text/html,text/plain,text/markdown" ref={file} hidden onChange={e=>{const f=e.target.files?.[0];if(f)void take(f);e.target.value='';}}/>
   <p className="tt-pr-hint">{t('prompter.private')}</p>
  </section>
  {script&&<section className="settings-panel tt-pr-main">
   <div className="tt-pr-head"><h2>{script.title}</h2>
    <button type="button" className="quiet-button" aria-label={t('prompter.edit')} title={t('prompter.edit')} onClick={()=>setDraft({id:script.id,title:script.title,body:script.body,dirty:false})}><Pencil size={17}/></button>
    <button type="button" className="quiet-button" aria-label={t('post.delete')} title={t('post.delete')} onClick={()=>setRemove(true)}><Trash2 size={17}/></button></div>
   <p>{t('prompter.stats',{words,time:clock(p.line.duration)})}{silent>0?' '+t('prompter.withSilence',{time:clock(p.line.duration+silent)}):''}</p>
   <button type="button" className="primary-button tt-pr-open" onClick={()=>setReading(true)}><Maximize2 size={18}/>{t('prompter.open')}</button>
   <div className="tt-pr-remote"><Transport p={p}/><Elapsed p={p}/></div>
   <div className="field"><label htmlFor="tt-pr-wpm">{t('prompter.pace')} <b>{t('prompter.wpm',{n:state.wpm})}</b></label>
    <input id="tt-pr-wpm" type="range" min={WPM_MIN} max={WPM_MAX} step={5} value={state.wpm} onChange={e=>p.pace({wpm:Number(e.target.value)})}/></div>
   <div className="field"><span id="tt-pr-stops">{t('prompter.stops')}</span><div className="tt-pr-choice" role="group" aria-labelledby="tt-pr-stops">{STOPS.map((v,i)=><button type="button" key={v} aria-pressed={state.stops===v} onClick={()=>p.pace({stops:v})}>{t(STOP_KEYS[i])}</button>)}</div></div>
   <label className="tt-pr-check"><input type="checkbox" checked={state.hold} onChange={e=>p.option({hold:e.target.checked})}/>{t('prompter.hold')}</label>
   <label className="tt-pr-check"><input type="checkbox" checked={state.notes} onChange={e=>p.option({notes:e.target.checked})}/>{t('prompter.notes')}</label>
   <p className="tt-pr-hint">{t('prompter.keys')}</p>
  </section>}
  {script&&<section className="settings-panel tt-pr-parts"><h2>{t('prompter.what')}</h2>
   <ul>{parts.map(x=><li key={x.part}><button type="button" aria-pressed={state.part===x.part} onClick={()=>p.choose(script,x.part)}><span>{x.name}</span><span>{clock(x.time)}</span></button></li>)}</ul></section>}
  {script&&<section className="settings-panel tt-pr-second"><h2><Tablet size={18}/> {t('prompter.tablet')}</h2>
   <p>{t('prompter.tabletText')}</p><AppQr href={SCREEN} label={t('prompter.tabletQr')} className="tt-pr-qr"/>
   <p className={'tt-pr-link'+(p.others?' is-on':'')} role="status">{!p.linked?t('prompter.offline'):p.others?t('prompter.tabletOn'):t('prompter.tabletOff')}</p></section>}

  {reading&&createPortal(<PrompterReader p={p} onClose={close}/>,document.body)}
  <Dialog open={!!draft} onOpenChange={o=>{if(!o&&!busy)setDraft(null);}}><DialogContent className="editor-dialog" onInteractOutside={e=>{if(draft?.dirty||busy)e.preventDefault();}} onEscapeKeyDown={e=>{if(draft?.dirty||busy)e.preventDefault();}}>
   <DialogHeader><DialogTitle>{t(draft?.id?'prompter.edit':'prompter.new')}</DialogTitle><DialogDescription className="wrap-lines">{t('prompter.format')}</DialogDescription></DialogHeader>
   {draft&&<><label className="field">{t('editor.title')}<input value={draft.title} maxLength={160} onChange={e=>setDraft({...draft,title:e.target.value,dirty:true})}/></label>
    <label className="field">{t('prompter.text')}<textarea className="tt-pr-source" value={draft.body} maxLength={SCRIPT_MAX} spellCheck={false} onChange={e=>setDraft({...draft,body:e.target.value,dirty:true})}/></label>
    <p className="tt-pr-hint">{t('prompter.stats',{words:wordCount(pick(parseScript(draft.body),'all')),time:clock(timeline(pick(parseScript(draft.body),'all'),state.wpm,state.stops).duration)})}</p>
    <div className="editor-actions"><button type="button" className="secondary-button" disabled={busy} onClick={()=>setDraft(null)}>{t('common.cancel')}</button>
     <button type="button" className="primary-button" disabled={busy||!ready} onClick={()=>void save({id:draft.id,title:draft.title,body:draft.body})}>{t('prompter.save')}</button></div></>}
  </DialogContent></Dialog>
  <AlertDialog open={remove} onOpenChange={setRemove}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>{t('confirm.deleteTitle',{title:script?.title??''})}</AlertDialogTitle><AlertDialogDescription>{t('prompter.deleteText')}</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel><AlertDialogAction onClick={()=>void drop()}>{t('post.delete')}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
 </div>;
}
