import type {Metadata} from 'next';
import Link from 'next/link';
import {translate,type Locale} from '@/lib/i18n';
import {currentLocale} from '@/lib/i18n/server';
import {legalPack,partyReady,fill,privacyDoc,privacyLanguage,type LegalDoc,type LegalParty,type PrivacyLanguage} from '@/lib/legal';
import {setting} from '@/lib/server';
import {LegalBar} from './legal-bar';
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

export async function legalMetadata(kind: LegalKind, lang?: string | string[]): Promise<Metadata> {
  const {doc} = pick(kind, lang, await currentLocale());
  return {title: doc.title + ' — True Thrills', robots: {index: true, follow: true}};
}

type LegalKind = 'privacy' | 'rules';

/** Документ и его язык. Правил на английском нет — открываются на языке телефона. */
function pick(kind: LegalKind, lang: string | string[] | undefined, phone: Locale): {language: PrivacyLanguage; doc: LegalDoc} {
  const wanted = privacyLanguage(lang, phone);
  if (kind === 'privacy') return {language: wanted, doc: privacyDoc(wanted)};
  const language = wanted === 'en' ? phone : wanted;
  return {language, doc: legalPack(language).rules};
}

/** Подписи английской страницы: словаря интерфейса на английском нет. */
const ENGLISH: Record<string, string> = {
  'legal.back': 'Back',
  'legal.language': 'Language',
  'legal.tabPrivacy': 'Privacy',
  'legal.tabRules': 'Terms',
  'legal.draft': 'This document is not yet complete: the data controller and the contact address have not been filled in. Until then it is not in force, and the community stays switched off.',
};
const NAMES: Record<PrivacyLanguage, string> = {ru: 'Русский', uk: 'Українська', ro: 'Română', it: 'Italiano', en: 'English'};

export async function LegalPage({kind, lang}: {kind: LegalKind; lang?: string | string[]}) {
  const phone: Locale = await currentLocale();
  const {language, doc} = pick(kind, lang, phone);
  const who = await party();
  const ready = partyReady(who);
  const t = (key: string) => language === 'en' ? ENGLISH[key] : translate(language, key);
  const text = (value: string) => fill(value, who);
  const languages = (['ru', 'uk', 'ro', 'it', 'en'] as const).filter(code => kind === 'privacy' || code !== 'en')
    .map(code => ({code, name: NAMES[code], href: '/' + kind + '?lang=' + code}));
  // Выбранный язык переходит и на соседний документ; без выбора адрес чистый.
  const keep = language === phone ? '' : '?lang=' + language;
  return <main className="legal-page" lang={language}>
    <LegalBar back={t('legal.back')} label={t('legal.language')} current={language} languages={languages}/>
    <div className="legal-tabs">
      <Link href={'/privacy' + keep} replace aria-current={kind === 'privacy' ? 'page' : undefined}>{t('legal.tabPrivacy')}</Link>
      <Link href={language === 'en' ? '/rules' : '/rules' + keep} replace aria-current={kind === 'rules' ? 'page' : undefined}>{t('legal.tabRules')}
        {language === 'en' && <small lang={phone}>{NAMES[phone]}</small>}</Link>
    </div>
    <h1>{doc.title}</h1>
    {!ready && <p className="legal-draft" role="status">{t('legal.draft')}</p>}
    <p className="legal-intro">{text(doc.intro)}</p>
    {doc.sections.map(section => <section key={section.heading}>
      <h2>{section.heading}</h2>
      {(section.paragraphs ?? []).map(p => <p key={p}>{text(p)}</p>)}
      {!!section.bullets?.length && <ul>{section.bullets.map(b => <li key={b}>{text(b)}</li>)}</ul>}
    </section>)}
    <footer className="legal-foot">© {new Date().getFullYear()} True Thrills</footer>
  </main>;
}
