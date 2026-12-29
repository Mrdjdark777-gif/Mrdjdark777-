import type {Locale} from '@/lib/i18n';
import type {LegalPack,LegalParty} from './types';
import {ru} from './ru';
import {uk} from './uk';
import {ro} from './ro';
import {it} from './it';
import {en} from './en';

export type {LegalDoc,LegalSection,LegalPack,LegalParty} from './types';
export {fill} from './types';

/** Языки документов: четыре языка интерфейса и английский. */
export const DOC_LANGUAGES = ['ru', 'uk', 'ro', 'it', 'en'] as const;
export type DocLanguage = (typeof DOC_LANGUAGES)[number];
const PACKS: Record<DocLanguage, LegalPack> = {ru, uk, ro, it, en};
export function legalPack(language: DocLanguage): LegalPack { return PACKS[language]; }

/**
 * Язык документа. По умолчанию — язык телефона, как у всего сервиса. Явный
 * ?lang=… сильнее: так работает кнопка «Язык», и только так открывается
 * английский — язык телефона его не выбирает, интерфейса на английском нет.
 */
export function docLanguage(param: string | string[] | undefined, phone: Locale): DocLanguage {
  const wanted = Array.isArray(param) ? param[0] : param;
  return DOC_LANGUAGES.find(language => language === wanted) ?? phone;
}

/**
 * Документ действителен только когда автор назвал себя и адрес для связи.
 * Пока их нет, страница обязана сказать это прямо: политика без ответственного
 * лица и без канала для запросов — не политика, а её макет.
 */
export function partyReady(party: LegalParty) { return !!party.controller.trim() && !!party.contact.trim(); }
