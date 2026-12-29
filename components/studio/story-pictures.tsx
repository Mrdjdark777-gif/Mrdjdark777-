'use client';
import {useEffect,useRef,useState,type RefObject} from 'react';
import {ImagePlus,Loader2,Trash2} from 'lucide-react';
import {toast} from 'sonner';
import {useT} from '@/components/i18n-provider';
import {pictureSrc} from '@/lib/client';
import type {Picture} from '@/lib/page-text';
import {chapterAt,chaptersIn,insertPicture,lineAt,movePicture,picturesIn,removePicture,type Placed} from '@/lib/story-edit';
import {PICTURE_PLACES} from '@/lib/story-pictures.mjs';
import './story-pictures.css';

type Uploaded={id:string;w:number;h:number;live:boolean};

/** Размер картинки, как её покажет браузер: с учётом поворота от камеры. */
const measure=(file:File)=>new Promise<{w:number;h:number}>((resolve,reject)=>{
 const url=URL.createObjectURL(file),image=new Image();
 image.onload=()=>{URL.revokeObjectURL(url);resolve({w:image.naturalWidth,h:image.naturalHeight});};
 image.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('err.coverInvalid'));};
 image.src=url;});

/**
 * Иллюстрации истории в редакторе: добавить, выбрать место, убрать.
 *
 * Место хранится строкой в самом тексте (lib/story-pictures.mjs), поэтому
 * список здесь всегда собран из текста и разойтись с ним не может.
 */
export function StoryPictures({post,body,area,disabled,onChange,onBusy,uploadCover}:{
 post:string;body:string;area:RefObject<HTMLTextAreaElement|null>;disabled:boolean;
 onChange:(change:(body:string)=>string)=>void;onBusy:(busy:boolean)=>void;
 uploadCover:(file:File)=>Promise<string>;
}){
 const {t}=useT();
 const input=useRef<HTMLInputElement>(null);
 // Где стоял курсор, когда из текста ушли: кнопка забирает фокус себе, а
 // после правки извне браузер и вовсе переставляет курсор в конец.
 const left=useRef<number|null>(null);
 useEffect(()=>{const node=area.current;if(!node)return;
  const save=()=>{left.current=node.selectionStart;};
  node.addEventListener('blur',save);return()=>node.removeEventListener('blur',save);},[area]);
 const cursorNow=()=>{const node=area.current;return node&&document.activeElement===node?node.selectionStart:left.current;};
 /** Правка текста, за которой едет и запомненное место курсора. */
 const apply=(edit:(text:string)=>string)=>{
  const at=cursorNow();
  onChange(text=>{const next=edit(text);let same=0;
   while(same<text.length&&text[same]===next[same])same++;
   left.current=at===null||same>=at?at:Math.max(same,at+next.length-text.length);
   return next;});};
 const [busy,setBusy]=useState<''|'picture'|'clip'>('');
 const chapters=chaptersIn(body),placed=picturesIn(body);

 async function upload(file:File):Promise<Uploaded>{
  if(!file.type.startsWith('video/')&&file.type!=='image/gif'){
   const size=await measure(file).catch(()=>{throw new Error(t('err.coverInvalid'));});
   return {id:(await uploadCover(file)).replace('cover/',''),...size,live:false};
  }
  const r=await fetch('/api/motion',{method:'POST',headers:{'Content-Type':file.type,'X-Upload-Size':String(file.size)},body:file});
  const d=await r.json().catch(()=>({})) as {error?:string;key?:string;w?:number;h?:number};
  if(!r.ok||!d.key||!d.w||!d.h)throw new Error(t(d.error?.replace(/^#/,'')||'capture.uploadFailed'));
  return {id:d.key.replace('cover/',''),w:d.w,h:d.h,live:true};
 }

 /** Куда поставить новую картинку, пока автор не решил сам. Горизонтальная —
  *  над главой, у которой картинки ещё нет; вертикальная — на всю страницу. */
 const settle=(text:string,made:Uploaded,cursor:number|null)=>{
  const heads=chaptersIn(text),taken=new Set(picturesIn(text).filter(item=>item.pic.place==='chapter').map(item=>item.near));
  const at=cursor===null?null:lineAt(text,cursor);
  const free=heads.filter(head=>!taken.has(head.label));
  const own=at===null?undefined:chapterAt(heads,at);
  const head=own&&!taken.has(own.label)?own:free[0];
  if(made.w>=made.h&&head)return insertPicture(text,{...made,place:'chapter'},head.line);
  const place:Picture['place']=made.w>=made.h?'text':'page';
  return insertPicture(text,{...made,place},at??(free[0]?free[0].line+2:text.split('\n').length-1));
 };
 async function add(file:File){
  const kind=file.type.startsWith('video/')||file.type==='image/gif'?'clip':'picture';
  setBusy(kind);onBusy(true);
  try{const made=await upload(file);const cursor=cursorNow();apply(text=>settle(text,made,cursor));toast.success(t(kind==='clip'?'pictures.clipAdded':'pictures.added'));}
  catch(e){toast.error(e instanceof Error?e.message:t('capture.uploadFailed'));}
  finally{setBusy('');onBusy(false);}
 }

 const change=(item:Placed,place:Picture['place'])=>apply(text=>{
  const head=chapterAt(chaptersIn(text),item.line);
  // С места на место внутри той же главы: над название или сразу под него.
  if(place==='chapter')return head?movePicture(text,item,place,head.line):text;
  return movePicture(text,item,place,item.pic.place==='chapter'?Math.max(item.line,(chaptersIn(text).find(c=>c.label===item.near)?.line??item.line)+2):item.line-1);});

 return <div className="field story-pictures">
  <span>{t('pictures.title')}</span>
  {placed.length>0&&<ul>{placed.map(item=>{
   return <li key={item.line}><img src={pictureSrc(post,item.pic.id,320)} alt="" loading="lazy"/>
    <div className="story-picture-copy">
     <select aria-label={t('pictures.place')} value={item.pic.place} disabled={disabled} onChange={e=>change(item,e.target.value as Picture['place'])}>
      {PICTURE_PLACES.map(place=><option key={place} value={place} disabled={place==='chapter'&&!chapters.length}>{t('pictures.place.'+place)}</option>)}
     </select>
     {item.pic.place==='chapter'
      ?<select aria-label={t('pictures.chapter')} disabled={disabled} value={String(chapters.find(c=>c.label===item.near)?.line??'')}
        onChange={e=>apply(text=>movePicture(text,item,'chapter',Number(e.target.value)))}>
        {!item.near&&<option value="">{t('pictures.noChapter')}</option>}
        {chapters.map(chapter=><option key={chapter.line} value={String(chapter.line)}>{chapter.label}</option>)}
       </select>
      :<p>{item.near?t('pictures.after',{text:item.near}):t('pictures.first')}</p>}
     <div className="story-picture-actions">
      {item.pic.live&&<small>{t('pictures.live')}</small>}
      {item.pic.place!=='chapter'&&<button type="button" className="quiet-button" disabled={disabled}
       onClick={()=>{const at=cursorNow();if(at===null){toast.error(t('pictures.needCursor'));return;}apply(text=>movePicture(text,item,item.pic.place,lineAt(text,at)));}}>{t('pictures.toCursor')}</button>}
      <button type="button" className="quiet-button" disabled={disabled} aria-label={t('pictures.remove')} title={t('pictures.remove')}
       onClick={()=>apply(text=>removePicture(text,item.line))}><Trash2 size={17}/></button>
     </div>
    </div></li>;})}</ul>}
  <button type="button" className="secondary-button" disabled={disabled||!!busy} onClick={()=>input.current?.click()}>
   {busy?<Loader2 className="spin" size={16}/>:<ImagePlus size={16}/>}{busy?t(busy==='clip'?'pictures.clipBusy':'pictures.busy'):t('pictures.add')}</button>
  <input type="file" hidden ref={input} accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
   onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void add(file);}}/>
  <small className="editor-hint">{t(placed.length?'pictures.hintPlaced':'pictures.hint')}</small>
 </div>;
}
