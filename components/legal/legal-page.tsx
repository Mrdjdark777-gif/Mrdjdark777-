import type {Metadata} from 'next';
import Link from 'next/link';
import {translate,type Locale} from '@/lib/i18n';
import {currentLocale} from '@/lib/i18n/server';
import {legalPack,partyReady,fill,privacyDoc,privacyLanguage,type LegalDoc,type LegalParty,type PrivacyLanguage} from '@/lib/legal';
import {setting} from '@/lib/server';
import './legal.css';

/**
 * Одна страница на оба документа: политику и правила. Различаются они только
 * текстом, а всё остальное — язык, подстановки, предупреждение о незаполненном
 * документе — устроено одинаково, и разводить это по двум файлам значило бы
 * чинить потом в двух местах.
 */
async function party(): Promise<LegalParty> {
  const [controller, contact] = await Promise.all([setting('legalName'), setting('legalContact')]);
  const site = (process.env.PUBLIC_SITE_URL || '').replace(/\/+$/, '');
  return {controller, contact, site};
}

export async function legalMetadata(kind: 'privacy' | 'rules', lang?: string | string[]): Promise<Metadata> {
  const locale = await currentLocale();
  const title = kind === 'privacy' ? privacyDoc(privacyLanguage(lang, locale)).doc.title : legalPack(locale).rules.title;
  return {title: title + ' — True Thrills', robots: {index: true, follow: true}};
}

/** Подписи английской страницы: словаря интерфейса на английском нет. */
const ENGLISH = {
  updated: 'Last updated',
  draft: 'This document is not yet complete: the data controller and the contact address have not been filled in. Until then it is not in force, and the community stays switched off.',
  rules: 'Terms of use (in Russian, Ukrainian, Romanian and Italian)',
};
/** Ссылки с английской политики обратно — на каждый из четырёх языков. */
const OTHER_LANGUAGES: [string, string][] = [['ru', 'Русский'], ['uk', 'Українська'], ['ro', 'Română'], ['it', 'Italiano']];

export async function LegalPage({kind, lang}: {kind: 'privacy' | 'rules'; lang?: string | string[]}) {
  const locale: Locale = await currentLocale();
  const pack = legalPack(locale);
  // Английский бывает только у политики и только по явному ?lang=en.
  const language: PrivacyLanguage = kind === 'privacy' ? privacyLanguage(lang, locale) : locale;
  const english = language === 'en';
  const shown = kind === 'privacy' ? privacyDoc(language) : {updated: pack.updated, doc: pack.rules};
  const doc: LegalDoc = shown.doc;
  const who = await party();
  const ready = partyReady(who);
  const t = (key: string) => translate(locale, key);
  const text = (value: string) => fill(value, who);
  return <main className="legal-page" lang={english ? 'en' : undefined}>
    <nav className="legal-nav"><Link href="/?mode=listen&view=home">← True Thrills</Link>
      <Link href={kind === 'privacy' ? '/rules' : '/privacy'}>{english ? ENGLISH.rules : pack[kind === 'privacy' ? 'rules' : 'privacy'].title}</Link>
      {kind === 'privacy' && !english && <Link href="/privacy?lang=en" hrefLang="en" lang="en">English</Link>}
      {english && OTHER_LANGUAGES.map(([code, name]) => <Link key={code} href={'/privacy?lang=' + code} hrefLang={code} lang={code}>{name}</Link>)}</nav>
    <h1>{doc.title}</h1>
    <p className="legal-updated">{english ? ENGLISH.updated : t('legal.updated')}: {shown.updated}</p>
    {!ready && <p className="legal-draft" role="status">{english ? ENGLISH.draft : t('legal.draft')}</p>}
    <p className="legal-intro">{text(doc.intro)}</p>
    {doc.sections.map(section => <section key={section.heading}>
      <h2>{section.heading}</h2>
      {(section.paragraphs ?? []).map(p => <p key={p}>{text(p)}</p>)}
      {!!section.bullets?.length && <ul>{section.bullets.map(b => <li key={b}>{text(b)}</li>)}</ul>}
    </section>)}
    <footer className="legal-foot">© {new Date().getFullYear()} True Thrills</footer>
  </main>;
}
