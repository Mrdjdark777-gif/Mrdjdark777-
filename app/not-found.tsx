import type {Metadata} from 'next';
import Link from 'next/link';
import {translate} from '@/lib/i18n';
import {currentLocale} from '@/lib/i18n/server';
import './not-found.css';

/**
 * Адрес, которого нет. Без этого файла Next.js показывает свою страницу:
 * белую, на английском и без выхода (владелец, 29 декабря). В приложении на
 * телефоне нет адресной строки, поэтому кнопка «На главную» здесь обязательна.
 */
export async function generateMetadata():Promise<Metadata>{
 return {title:translate(await currentLocale(),'notFound.title')+' — True Thrills'};
}
export default async function NotFound(){
 const locale=await currentLocale(),t=(key:string)=>translate(locale,key);
 return <main className="not-found">
  <img src="/brand/logo.png?v=0.4.1" width="88" height="88" alt="True Thrills"/>
  <h1>{t('notFound.title')}</h1>
  <p>{t('notFound.text')}</p>
  <Link href="/">{t('notFound.home')}</Link>
 </main>;
}
