'use client';
import {useEffect,useLayoutEffect,useRef,type CSSProperties} from 'react';

/** Кадр, на котором движение застали в начале оборота, и его время. */
export type Held={frame:HTMLCanvasElement;time:number};

/**
 * Движение поверх рисунка. Рисунок под ним стоит всегда: он виден, пока петля
 * качается, и остаётся один, если петля не запустилась.
 *
 * Страницу могли потянуть и отпустить обратно. Тогда движение продолжается с
 * того кадра, на котором его застали (`held`), а не прыгает к началу.
 */
export function LivePicture({id,src,style,held,onNode}:{id:string;src:string;style:CSSProperties;held?:Held;onNode:(id:string,node:HTMLVideoElement|null)=>void}){
 const video=useRef<HTMLVideoElement>(null),still=useRef<HTMLCanvasElement>(null);
 const resume=useRef(held);
 useLayoutEffect(()=>{
  const from=resume.current,node=still.current;
  if(!from||!node)return;
  node.width=from.frame.width;node.height=from.frame.height;
  node.getContext('2d')?.drawImage(from.frame,0,0);
 },[]);
 useEffect(()=>{
  const node=video.current;if(!node)return;
  const play=()=>{if(!document.hidden)void node.play().catch(()=>{/* Браузер не дал — остаётся рисунок. */});};
  const ready=()=>{if(resume.current)node.currentTime=resume.current.time;play();};
  // Показываем только тогда, когда кадр действительно нарисован: иначе на
  // долю секунды вместо рисунка мелькнуло бы пустое место.
  const seen=()=>{node.dataset.on='yes';onNode(id,node);};
  const shown=()=>{if('requestVideoFrameCallback' in node)node.requestVideoFrameCallback(seen);else seen();};
  const away=()=>{if(document.hidden)node.pause();else play();};
  node.muted=true;
  node.addEventListener('loadedmetadata',ready,{once:true});
  node.addEventListener('playing',shown);
  document.addEventListener('visibilitychange',away);
  node.src=src;
  return()=>{
   node.removeEventListener('loadedmetadata',ready);node.removeEventListener('playing',shown);
   document.removeEventListener('visibilitychange',away);
   onNode(id,null);
   // Без этого браузер продолжал бы докачивать петлю закрытой страницы.
   node.pause();node.removeAttribute('src');node.load();};
 },[id,src,onNode]);
 return <>
  {held&&<canvas ref={still} style={style} aria-hidden="true"/>}
  <video ref={video} style={style} muted loop playsInline disablePictureInPicture disableRemotePlayback preload="auto" aria-hidden="true" tabIndex={-1}/>
 </>;
}
