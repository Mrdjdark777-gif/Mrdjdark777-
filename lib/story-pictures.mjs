/**
 * Иллюстрации внутри текста истории.
 *
 * Картинка живёт в тексте отдельной строкой-меткой:
 *
 *   [[иллюстрация глава 0f8c…-uuid 1672x941]]
 *
 * Почему в самом тексте, а не отдельным списком. Место картинки — это место
 * среди абзацев. Список с номерами абзацев разъезжался бы при каждой правке
 * текста, а строку автор видит, вырезает и переносит вместе с абзацем.
 * Слово «живая» в конце — у картинки есть ещё и короткая петля движения.
 * Размер записан тут же: страницы считаются до того, как картинка скачана.
 *
 * Модуль на чистом JS: его читают и приложение, и скрипты обслуживания
 * сервера. Кто собирает ссылки на файлы, обязан спрашивать здесь — иначе
 * уборка сочтёт иллюстрации ничьими и удалит.
 */

/** Где стоит картинка: над названием главы, на всю страницу, среди текста. */
export const PICTURE_PLACES=/** @type {const} */(['chapter','page','text']);
const WORDS={глава:'chapter',страница:'page',текст:'text'};
const NAMES={chapter:'глава',page:'страница',text:'текст'};
const UUID='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const LINE=new RegExp('^\\s*\\[\\[иллюстрация (глава|страница|текст) ('+UUID+') (\\d{1,5})x(\\d{1,5})( живая)?\\]\\]\\s*$','i');
const ANY=new RegExp('\\[\\[иллюстрация (?:глава|страница|текст) ('+UUID+') \\d{1,5}x\\d{1,5}( живая)?','gi');
/** Сколько картинок может быть в одной истории. */
export const PICTURES_MAX=60;

/**
 * @param {string} line
 * @returns {{id:string,place:'chapter'|'page'|'text',w:number,h:number,live:boolean}|null}
 */
export function pictureOf(line){
 const m=LINE.exec(line);
 if(!m)return null;
 const w=Number(m[3]),h=Number(m[4]);
 if(!w||!h)return null;
 return {id:m[2].toLowerCase(),place:/** @type {'chapter'|'page'|'text'} */(WORDS[/** @type {keyof WORDS} */(m[1].toLowerCase())]),w,h,live:!!m[5]};
}
/** Служебная строка — верная или испорченная. Читателю её не показывают
 *  никогда. Без \b: границу слова у кириллицы JavaScript не видит.
 *  @param {string} line */
export const isPictureLine=line=>/^\s*\[\[иллюстрация/i.test(line);
/** @param {{id:string,place:'chapter'|'page'|'text',w:number,h:number,live?:boolean}} p */
export const pictureLine=p=>'[[иллюстрация '+NAMES[p.place]+' '+p.id+' '+Math.round(p.w)+'x'+Math.round(p.h)+(p.live?' живая':'')+']]';
/** Ключи файлов всех иллюстраций текста: рисунки, а у живых ещё и петли. @param {string|null|undefined} body @returns {string[]} */
export function pictureKeys(body){
 return body?[...new Set([...body.matchAll(ANY)].flatMap(m=>{const id=m[1].toLowerCase();return m[2]?['cover/'+id,'motion/'+id]:['cover/'+id];}))]:[];
}
/** Текст без служебных строк — для карточек и поиска. @param {string} body */
export const withoutPictures=body=>body.split('\n').filter(line=>!isPictureLine(line)).join('\n').replace(/^\s+/,'');
