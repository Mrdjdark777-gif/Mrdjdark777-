/**
 * Разбивка рассказа на строки и страницы.
 *
 * Зачем она своя, а не браузерная. Пока страницы делали колонки CSS, границы
 * знал только браузер: где кончается страница, было видно, но не сказано.
 * Изгиб листа в WebGL берёт страницу картинкой, а картинку надо нарисовать —
 * значит, состав страницы должен быть известен нам самим, строка за строкой.
 *
 * Здесь же считается и то, что показывает настоящий текст на экране: и строки
 * в разметке, и строки на холсте берутся из одного и того же разбора. Иначе на
 * первом же кадре оборота буквы дрогнули бы — на экране одно, на картинке
 * другое.
 *
 * Мерить ширину строки этот файл не умеет намеренно. Настоящую ширину знает
 * только тот, у кого есть шрифт: браузер или холст. Поэтому мерку передают
 * снаружи, а здесь остаётся чистый счёт — его можно проверить без браузера.
 *
 * Высота считается в строках сетки, а не в пикселях: вся читалка стоит на
 * сетке из строк, и целые числа не дают половине букв свисать за край страницы.
 */

import {isPictureLine, pictureOf} from '@/lib/story-pictures.mjs';

/** num и chapter — номер главы и её название; pic — иллюстрация;
 *  break — знак между сценами внутри главы. */
export type Kind = 'title' | 'intro' | 'num' | 'chapter' | 'para' | 'pic' | 'break';

/** Иллюстрация: размер известен заранее, из метки в тексте. */
export type Picture = {id: string; place: 'chapter' | 'page' | 'text'; w: number; h: number; live?: boolean};

/** Смысловой кусок рассказа: заголовок, вступление, глава, абзац, картинка. */
export type Block = {kind: Kind; text: string; pic?: Picture;
 /** С этого куска начинается глава: он открывает новую страницу. */
 opens?: boolean};

/** Готовая строка на странице. */
export type Line = {
 /** Текст строки — уже по месту, переносить его больше не нужно. */
 text: string;
 kind: Kind;
 /** Первая строка своего куска: по ней рисуется отступ первой строки абзаца. */
 first: boolean;
 /** Последняя строка своего куска: её не растягивают по ширине при выключке. */
 last?: boolean;
 /** Сколько строк сетки занимает эта строка. Заголовок — выше остальных. */
 rows: number;
 /** Строка стоит посередине полосы: глава и титульная страница. */
 center?: boolean;
 pic?: Picture;
 /** Столбец разворота: 0 — левая страница, 1 — правая. Боком читалка
  *  показывает две страницы рядом, как раскрытая книга. */
 col?: number;
};

export type Page = Line[];

export type Metrics = {
 /** Ширина полосы чтения в пикселях. */
 width: number;
 /** Сколько строк сетки помещается на страницу. */
 rows: number;
 /** Ширина куска текста в пикселях для своего вида. */
 measure: (text: string, kind: Kind) => number;
 /** Сколько строк сетки занимает одна строка своего вида. */
 height: (kind: Kind) => number;
 /** Сколько пустых строк сетки идёт после куска своего вида. */
 after: (kind: Kind) => number;
 /** Отступ первой строки абзаца в пикселях: на неё влезает меньше слов. */
 indent?: number;
 /** Сколько строк сетки занимает картинка. На всю страницу — не спрашивают. */
 picture?: (pic: Picture) => number;
};

/**
 * Режет один кусок на строки по настоящей ширине.
 *
 * Жадно: слово переносится, как только строка перестаёт влезать. Слово длиннее
 * всей полосы рвётся по буквам — иначе оно вылезло бы за край, и никакая
 * страница его не удержала бы.
 */
export function wrap(block: Block, metrics: Metrics): Line[] {
 const words = block.text.split(/\s+/).filter(Boolean);
 const rows = Math.max(1, Math.round(metrics.height(block.kind)));
 if (!words.length) return [];
 const lines: Line[] = [];
 let current = '';
 const room = (first: boolean) =>
  metrics.width - (first && block.kind === 'para' ? metrics.indent ?? 0 : 0);
 const push = (text: string) => {
  lines.push({text, kind: block.kind, first: lines.length === 0, rows});
 };
 const fits = (text: string) => metrics.measure(text, block.kind) <= room(!lines.length);
 for (const word of words) {
  const grown = current ? current + ' ' + word : word;
  if (fits(grown)) {current = grown; continue;}
  if (current) {push(current); current = '';}
  // Слово само по себе шире полосы: рвём его по буквам, пока куски не влезут.
  if (fits(word)) {current = word; continue;}
  let rest = word;
  while (rest && !fits(rest)) {
   let take = rest.length - 1;
   while (take > 1 && !fits(rest.slice(0, take))) take--;
   push(rest.slice(0, take));
   rest = rest.slice(take);
  }
  current = rest;
 }
 if (current) push(current);
 if (lines.length) lines[lines.length - 1].last = true;
 return lines;
}

/**
 * Собирает строки в страницы.
 *
 * Страница набирается до предела сетки. Абзац разрывать между страницами можно
 * — так набирают все книги, — а вот заголовок в одиночестве на дне страницы
 * оставлять нельзя: он обязан уйти на следующую вместе со своим текстом.
 *
 * Пустая строка после куска на дне страницы не тратится: место она занимает
 * только между кусками, а не в самом низу.
 *
 * Сама пустая строка возвращается обычной строкой без текста. Иначе она была
 * бы учтена в счёте, но не нарисована: абзацы слиплись бы, а низ страницы
 * остался бы пустым ровно на столько, сколько пустых строк проглотили. Так и
 * вышло на первом же снимке.
 *
 * Глава начинается с новой страницы. Картинка главы стоит над её названием.
 * Картинка на всю страницу и картинка среди текста не рвут абзац и не
 * оставляют под собой пустого места: не помещается здесь — текст дописывает
 * страницу до конца, а картинка встаёт в начало следующей. Так вклеивают
 * иллюстрации в печатных книгах.
 */
export function paginate(blocks: Block[], metrics: Metrics): Page[] {
 const limit = Math.max(1, Math.floor(metrics.rows));
 const pages: Page[] = [];
 let page: Page = [];
 let used = 0;
 let body = false;
 /** Картинки, которые ждут следующей страницы. */
 const waiting: Line[] = [];
 const put = (line: Line) => {page.push(line); used += line.rows;};
 const settle = () => {
  while (waiting.length) {
   const line = waiting[0];
   if (line.pic!.place === 'page') {
    if (page.length) return;
    waiting.shift(); pages.push([line]); continue;
   }
   if (used + line.rows > limit) return;
   waiting.shift(); put(line);
   if (used + 1 < limit) put({text: '', kind: 'pic', first: false, rows: 1});
  }
 };
 const close = () => {if (page.length) {pages.push(page); page = []; used = 0;} settle();};
 /** Дописать всё, что накопилось: дальше начинается глава или конец. */
 const finish = () => {close(); while (page.length || waiting.length) close();};
 for (let index = 0; index < blocks.length; index++) {
  const block = blocks[index];
  if (block.opens && (body || block.pic)) {
   // До первой главы на странице только название и вступление — это титульный
   // лист: ставим его посередине, а не строчкой под верхним краем.
   if (!body && page.length) {
    page = [{text: '', kind: 'title', first: false, rows: Math.max(1, Math.floor((limit - used) * 0.38))},
     ...page.map(line => ({...line, center: true}))];
   }
   finish();
   // Глава без картинки начинается чуть ниже верхнего края, как в книге.
   if (!block.pic && limit > 14) put({text: '', kind: 'chapter', first: false, rows: 2});
  }
  if (block.pic) {
   body = true;
   const place = block.pic.place;
   const rows = place === 'page' ? limit : Math.min(limit, Math.max(1, Math.round(metrics.picture?.(block.pic) ?? 1)));
   const line: Line = {text: '', kind: 'pic', first: true, last: true, rows, pic: block.pic};
   if (place === 'chapter') {
    put(line);
    const gap = Math.max(0, Math.round(metrics.after('pic')));
    if (gap && used + gap < limit) put({text: '', kind: 'pic', first: false, rows: gap});
   } else if (place === 'page') {
    if (page.length || waiting.length) waiting.push(line); else pages.push([line]);
   } else {
    const above = page.length && page[page.length - 1].text ? 1 : 0;
    if (waiting.length || used + above + rows > limit) waiting.push(line);
    else {
     if (above) put({text: '', kind: 'pic', first: false, rows: 1});
     put(line);
     if (used + 1 < limit) put({text: '', kind: 'pic', first: false, rows: 1}); else close();
    }
   }
   continue;
  }
  const lines = wrap(block, metrics);
  if (!lines.length) continue;
  if (block.kind === 'para') body = true;
  // Знак между сценами стоит на воздухе и сверху, и снизу. На ПК абзацы идут
  // без пустых строк, и без этой строки знак слипался бы с текстом над ним.
  if (block.kind === 'break' && page.length && page[page.length - 1].text) {
   if (used + 1 < limit) put({text: '', kind: 'break', first: false, rows: 1}); else close();
  }
  for (let at = 0; at < lines.length; at++) {
   const line = lines[at];
   while (page.length && used + line.rows > limit) close();
   // Заголовок не остаётся один на дне страницы: если за ним на этой странице
   // нет места ни для одной строки текста, он уходит целиком на следующую.
   if ((block.kind === 'title' || block.kind === 'chapter') && at === lines.length - 1 && used + line.rows >= limit) close();
   if (block.kind === 'chapter' || block.kind === 'num' || block.kind === 'break') line.center = true;
   put(line);
  }
  const gap = Math.max(0, Math.round(metrics.after(block.kind)));
  // Пустая строка нужна только если после неё на странице ещё что-то будет.
  // Если после неё места не остаётся, следующий кусок начинается с новой
  // страницы. Раньше пустую строку просто выбрасывали, а следующий абзац всё
  // равно вставал на ту же страницу — вплотную к предыдущему: внизу страницы
  // абзацы слипались.
  if (gap && index < blocks.length - 1) {
   if (used + gap < limit) put({text: '', kind: block.kind, first: false, rows: gap});
   else close();
  }
 }
 finish();
 return pages.length ? pages : [[]];
}

/**
 * Склеивает строки, разорванные жёстким переносом.
 *
 * Текст, скопированный из PDF, приходит с переносом в конце каждой строки
 * листа, и каждая такая строка становилась отдельным абзацем: «её можно» /
 * «видеть.» с пустой строкой между ними (снимок владельца, 13 октября).
 * Строку присоединяем к предыдущей, только если предложение явно не
 * закончилось: предыдущая не кончается знаком конца фразы, а эта начинается
 * со строчной буквы. Новый абзац со строчной буквы не начинают, так что
 * настоящие абзацы не сливаются; через пустую строку не склеивается никогда.
 * Сам текст в базе не меняется — только показ.
 */
export function reflow(lines: string[]): string[] {
 const out: string[] = [];
 for (const raw of lines) {
  const text = raw.trim();
  if (!text) continue;
  const prev = out[out.length - 1];
  if (prev !== undefined && !/[.!?…:;»"”)\]]$/.test(prev) && /^\p{Ll}/u.test(text)) {
   out[out.length - 1] = prev + ' ' + text;
   continue;
  }
  out.push(text);
 }
 return out;
}

/** Знак между сценами: «⁂», «***» или «* * *» отдельной строкой. Показываем его
 *  всегда тремя звёздочками в строку: «⁂» на телефоне выходил крупным, у левого
 *  края, и владелец принял его за снежинки. Сам текст в базе не меняется. */
const SCENE = /^(?:⁂|\*(?:\s*\*){2,})$/;
export const SCENE_BREAK = '* * *';

const ORDER='(?:[IVXLC]+|\\d{1,3}|перв\\S+|втор\\S+|трет\\S+|четв[её]рт\\S+|пят\\S+|шест\\S+|седьм\\S+|восьм\\S+|девят\\S+|десят\\S+)';
const NAMED = new RegExp('^((?:Глава|Часть|Розділ|Частина|Capitolul|Partea|Capitolo|Parte|Chapter|Part)\\s+' + ORDER + ')(?:\\s*[.:—–-]\\s*(.+))?$', 'i');
const SOLO = /^(?:Пролог|Эпилог|Епілог|Предисловие|Послесловие|Передмова|Післямова|Prolog|Epilog|Prologo|Epilogo)$/i;

/**
 * Заголовок главы — отдельная короткая строка: «I. Огни», «Глава 3»,
 * «Глава первая. Шторм», «Эпилог», «# Название». Обычная фраза сюда не
 * попадает: у заголовка нет точки на конце. Арабский номер без слова «Глава»
 * заголовком не считаем — так выглядит пункт списка.
 */
export function chapterOf(line: string): {num: string; title: string} | null {
 const text = line.trim();
 if (!text || text.length > 80) return null;
 const mark = /^#{1,3}\s+(.+)$/.exec(text);
 if (mark) return chapterOf(mark[1].replace(/^#+\s*/, '')) ?? {num: '', title: mark[1].trim()};
 if (SOLO.test(text)) return {num: '', title: text};
 const named = NAMED.exec(text);
 if (named) return named[2] ? {num: named[1], title: named[2].trim()} : {num: '', title: named[1]};
 if (/[.!?…,;:]$/.test(text)) return null;
 const roman = /^([IVXLC]{1,7})\.\s+(\S.*)$/.exec(text);
 return roman ? {num: roman[1], title: roman[2].trim()} : null;
}

/** Похоже на название без номера: «Огни», «Дальний берег». */
const bare = (line: string) => {
 const text = line.trim();
 return text.length <= 60 && /^[«"]?\p{Lu}/u.test(text) && !/[.!?…,;:]$/.test(text) && !/https?:|www\./i.test(text);
};

/**
 * Где в тексте стоят названия глав: номер строки → номер и название.
 *
 * Название — всегда отдельная строка между пустыми (метка картинки рядом не
 * мешает). Названия без номеров признаются, только если ни одна глава не
 * подписана явно и таких строк хотя бы две: одинокая строка без точки в конце
 * — скорее подпись или обрывок, чем глава.
 */
export function chapterLines(lines: string[]): Map<number, {num: string; title: string}> {
 const edge = (at: number) => at < 0 || at >= lines.length || !lines[at].trim() || isPictureLine(lines[at]);
 const alone = lines.map((line, at) => at).filter(at => !edge(at) && edge(at - 1) && edge(at + 1));
 const named = new Map<number, {num: string; title: string}>();
 for (const at of alone) {const found = chapterOf(lines[at]); if (found) named.set(at, found);}
 if (named.size) return named;
 const plain = alone.filter(at => bare(lines[at]));
 return plain.length > 1 ? new Map(plain.map(at => [at, {num: '', title: lines[at].trim()}])) : named;
}

/** Из чего состоит рассказ. Пустые строки делят текст на абзацы; строки,
 *  разорванные жёстким переносом посреди фразы, склеиваются (см. reflow).
 *  Строка-метка иллюстрации — отдельный кусок, где бы она ни стояла. */
export function blocksOf(title: string, description: string | undefined, body: string): Block[] {
 const blocks: Block[] = [];
 if (title.trim()) blocks.push({kind: 'title', text: title.trim()});
 if (description && description.trim()) blocks.push({kind: 'intro', text: description.trim()});
 const text = (lines: string[]) => {
  for (const para of reflow(lines)) blocks.push({kind: 'para', text: para});
 };
 // Пустая строка — абзац всегда. Склеиваются только строки внутри абзаца,
 // разорванные одиночным переносом.
 const all = body.split('\n'), chapters = chapterLines(all);
 let lines: string[] = [];
 all.forEach((line, at) => {
  const chapter = chapters.get(at);
  const scene = SCENE.test(line.trim());
  if (line.trim() && !chapter && !scene && !isPictureLine(line)) {lines.push(line); return;}
  text(lines); lines = [];
  if (scene) {blocks.push({kind: 'break', text: SCENE_BREAK}); return;}
  if (chapter) {
   if (chapter.num) blocks.push({kind: 'num', text: chapter.num, opens: true});
   blocks.push({kind: 'chapter', text: chapter.title, opens: !chapter.num});
   return;
  }
  const pic = pictureOf(line);
  if (pic) blocks.push({kind: 'pic', text: '', pic});
 });
 text(lines);
 // Картинка главы стоит над названием, даже если метку поставили под ним.
 // Рядом нет никакой главы — это обычная картинка среди текста.
 for (let at = 0; at < blocks.length; at++) {
  const block = blocks[at];
  if (block.pic?.place !== 'chapter') continue;
  let start = at;
  while (start > 0 && (blocks[start - 1].kind === 'chapter' || blocks[start - 1].kind === 'num')) start--;
  const head = start < at ? start : at + 1;
  if (!blocks[head]?.opens || blocks[head].pic) {block.pic = {...block.pic, place: 'text'}; continue;}
  blocks[head].opens = false;
  block.opens = true;
  if (start < at) {blocks.splice(at, 1); blocks.splice(start, 0, block);}
 }
 return blocks;
}
