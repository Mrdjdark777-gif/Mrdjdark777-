import {DEFAULT_LOCALE,isLocale,type Locale} from '@/lib/i18n';
import type {LegalPack,LegalParty} from './types';
import {ru} from './ru';
import {uk} from './uk';
import {ro} from './ro';
import {it} from './it';
import {en} from './en';

export type {LegalDoc,LegalSection,LegalPack,LegalParty} from './types';
export {fill} from './types';

const PACKS: Record<Locale,LegalPack> = {ru,uk,ro,it};
export function legalPack(locale: Locale): LegalPack { return PACKS[locale] ?? PACKS[DEFAULT_LOCALE]; }

/**
 * Язык политики конфиденциальности. По умолчанию — язык телефона, как у
 * всего сервиса. Явный ?lang=… сильнее: так открывается английская версия
 * (её просит Galaxy Store, а язык телефона её не выбирает — интерфейса на
 * английском нет) и так с английской можно вернуться на любой из четырёх.
 */
export type PrivacyLanguage = Locale | 'en';
export function privacyLanguage(param: string | string[] | undefined, phone: Locale): PrivacyLanguage {
  const wanted = Array.isArray(param) ? param[0] : param;
  if (wanted === 'en') return 'en';
  return isLocale(wanted) ? wanted : phone;
}
export function privacyDoc(language: PrivacyLanguage) {
  return language === 'en' ? {updated: en.updated, doc: en.privacy} : {updated: legalPack(language).updated, doc: legalPack(language).privacy};
}
export {en as englishPrivacy};

/**
 * Документ действителен только когда автор назвал себя и адрес для связи.
 * Пока их нет, страница обязана сказать это прямо: политика без ответственного
 * лица и без канала для запросов — не политика, а её макет.
 */
export function partyReady(party: LegalParty) { return !!party.controller.trim() && !!party.contact.trim(); }
