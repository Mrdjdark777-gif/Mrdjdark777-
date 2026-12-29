'use client';
import {useEffect,useRef,useState,type MouseEvent} from 'react';
import Link from 'next/link';
import {Check,ChevronDown,ChevronLeft,Globe} from 'lucide-react';

export type LegalLanguage={code:string;name:string;href:string};

/**
 * Верхняя строка документа: «Назад» и выбор языка.
 *
 * «Назад» возвращает туда, откуда человек пришёл, а не на главную (владелец,
 * 29 декабря: «меня выбрасывает на главный экран, а не обратно в настройки»).
 * Экран, с которого ушли, записывает в адрес студия (keepPlace в
 * app/studio.tsx). Открыли документ по прямой ссылке — возвращаться некуда, и
 * стрелка ведёт на главную.
 *
 * Язык — список ссылок: он есть в разметке и до загрузки скрипта. Переходы
 * заменяют запись в истории, иначе «Назад» перебирал бы все открытые языки.
 */
export function LegalBar({back,label,current,languages}:{back:string;label:string;current:string;languages:LegalLanguage[]}){
 const [open,setOpen]=useState(false),box=useRef<HTMLDivElement>(null),button=useRef<HTMLButtonElement>(null);
 useEffect(()=>{
  if(!open)return;
  const outside=(e:PointerEvent)=>{if(!box.current?.contains(e.target as Node))setOpen(false);};
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape'){setOpen(false);button.current?.focus();}};
  // Системная «Назад» на Android сперва закрывает список, а не страницу.
  const host=window as Window&{trueThrills?:{back:()=>boolean}};
  host.trueThrills={...host.trueThrills,back:()=>{setOpen(false);return true;}};
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',key);
  return()=>{delete host.trueThrills;document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key);};
 },[open]);
 const goBack=(e:MouseEvent)=>{
  if(history.length<2||!document.referrer||new URL(document.referrer).origin!==location.origin)return;
  e.preventDefault();history.back();
 };
 const name=languages.find(l=>l.code===current)?.name??'';
 return <nav className="legal-nav">
  <Link className="legal-back" href="/?mode=listen&view=home" onClick={goBack}><ChevronLeft size={22} aria-hidden="true"/>{back}</Link>
  <div className="legal-lang" ref={box}>
   <button ref={button} type="button" className="legal-lang-button" aria-expanded={open} aria-controls="legal-lang-list" onClick={()=>setOpen(v=>!v)}>
    <Globe size={19} aria-hidden="true"/><span><small>{label}: </small>{name}</span><ChevronDown size={18} aria-hidden="true"/></button>
   <ul id="legal-lang-list" className="legal-lang-list" hidden={!open}>{languages.map(l=><li key={l.code}>
    <Link href={l.href} replace hrefLang={l.code} lang={l.code} aria-current={l.code===current?'true':undefined} onClick={()=>setOpen(false)}>{l.name}{l.code===current&&<Check size={18} aria-hidden="true"/>}</Link></li>)}</ul>
  </div>
 </nav>;
}
