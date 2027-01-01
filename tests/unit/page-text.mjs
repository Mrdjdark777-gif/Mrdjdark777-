#!/usr/bin/env node
/**
 * Разбивка рассказа на строки и страницы — без браузера.
 *
 * Мерка здесь поддельная и потому точная: каждая буква ровно десять пикселей,
 * пробел тоже. Значит, можно считать на пальцах, сколько слов обязано остаться
 * в строке и сколько строк — на странице, и сверять с этим, а не с догадкой.
 */
import {build} from 'esbuild';
import assert from 'node:assert/strict';
import path from 'node:path';

const root = process.cwd();
const {outputFiles} = await build({entryPoints: [path.join(root, 'lib/page-text.ts')],
 bundle: true, write: false, format: 'esm', platform: 'node'});
const {wrap, paginate, blocksOf, reflow} = await import(
 'data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'));

/** Десять пикселей на знак. Заголовок вдвое крупнее и занимает две строки. */
const metrics = (width, rows, extra = {}) => ({
 width, rows,
 measure: (text, kind) => text.length * (kind === 'title' ? 20 : 10),
 height: kind => (kind === 'title' ? 2 : 1),
 after: () => 1,
 ...extra,
});

// 1. Перенос по словам. В полосе сто пикселей — десять знаков.
{
 // «один два» — восемь знаков, ровно восемьдесят пикселей; «один два три» уже
 // сто двадцать и не влезает. Дальше «три четыре» — ровно сто, то есть впору.
 const lines = wrap({kind: 'para', text: 'один два три четыре пять'}, metrics(100, 10));
 assert.deepEqual(lines.map(l => l.text), ['один два', 'три четыре', 'пять'],
  'строки должны набираться жадно и обрываться на пробеле');
 assert.equal(lines[0].first, true, 'первая строка куска должна быть отмечена');
 assert.equal(lines[1].first, false, 'вторая строка куска первой не является');
}

// 2. Отступ первой строки съедает место именно у первой строки.
{
 const lines = wrap({kind: 'para', text: 'один два три'}, metrics(100, 10, {indent: 30}));
 assert.deepEqual(lines.map(l => l.text), ['один', 'два три'],
  'на первую строку с отступом влезает меньше слов, чем на следующие');
}

// 3. Слово шире полосы рвётся по буквам, а не вылезает за край.
{
 const lines = wrap({kind: 'para', text: 'сверхдлинноеслово да'}, metrics(100, 10));
 for (const line of lines)
  assert.ok(line.text.length <= 10,
   'ни одна строка не имеет права быть шире полосы: «' + line.text + '»');
 const letters = text => text.replace(/\s+/g, '');
 assert.equal(letters(lines.map(l => l.text).join('')), letters('сверхдлинноеслово да'),
  'при разрыве по буквам ни одна буква не должна потеряться');
}

// 4. Пустой кусок строк не даёт.
assert.deepEqual(wrap({kind: 'para', text: '   '}, metrics(100, 10)), [],
 'из пробелов строка получаться не должна');

// 5. Страницы набираются до предела сетки и ни на строку больше.
{
 const blocks = Array.from({length: 12}, (_, i) => ({kind: 'para', text: 'абзац' + i}));
 const pages = paginate(blocks, metrics(100, 4));
 for (const page of pages) {
  const rows = page.reduce((sum, line) => sum + line.rows, 0);
  assert.ok(rows <= 4, 'на странице не может быть больше строк, чем помещается: ' + rows);
 }
 const all = pages.flat().map(l => l.text).filter(Boolean);
 assert.equal(all.length, 12, 'ни один абзац не должен пропасть при разбивке');
 assert.deepEqual(all, blocks.map(b => b.text), 'порядок абзацев обязан сохраниться');
 // Пустая строка между абзацами возвращается настоящей строкой без текста.
 // Пока её только считали, но не возвращали, абзацы на экране слипались, а низ
 // страницы оставался пустым — это было видно на первом же снимке.
 assert.ok(pages.flat().some(line => line.text === '' && line.rows > 0),
  'пустая строка между абзацами должна вернуться строкой, а не остаться в счёте');
 assert.ok(pages.length >= 4, 'двенадцать абзацев с пустыми строками не влезают в три страницы по четыре');
}

// 6. Длинный абзац разрывается между страницами — так набирают книги.
{
 const pages = paginate([{kind: 'para', text: 'раз два три четыре пять шесть'}], metrics(100, 2));
 assert.ok(pages.length > 1, 'абзац длиннее страницы обязан продолжиться на следующей');
 assert.equal(pages.flat().map(l => l.text).join(' '), 'раз два три четыре пять шесть',
  'при разрыве абзаца текст не должен измениться');
}

// 7. Заголовок не остаётся один на дне страницы.
{
 // Страница в три строки, пустых строк между кусками нет. Одна строка уже
 // занята, заголовок занимает две — по месту он на дне помещается ровно, но
 // тогда под ним не встанет ни одной строки текста. Такой заголовок обязан
 // уйти на следующую страницу целиком, а не висеть над пустотой.
 //
 // Пустые строки здесь нарочно убраны: с ними заголовок и так не влезал по
 // пределу страницы, и правило про одиночество не выполнялось ни разу —
 // проверка проходила и с выломанным правилом.
 const pages = paginate([
  {kind: 'para', text: 'начало'},
  {kind: 'title', text: 'Глава'},
  {kind: 'para', text: 'дальше'},
 ], metrics(100, 3, {after: () => 0}));
 const where = pages.findIndex(page => page.some(line => line.kind === 'title'));
 assert.ok(where >= 0, 'заголовок обязан оказаться на какой-то странице');
 const page = pages[where];
 const last = page[page.length - 1];
 assert.notEqual(last.kind, 'title',
  'заголовок не имеет права быть последней строкой страницы: под ним обязан идти его текст');
}

// 7б. Абзацы не слипаются внизу страницы. Пустая строка, которой не хватило
//     места, раньше выбрасывалась, а следующий абзац вставал на ту же страницу
//     вплотную к предыдущему — владелец видел это в читалке. Внутри страницы
//     перед первой строкой нового абзаца всегда стоит пустая строка.
{
 for (const rows of [3, 4, 5, 6, 7]) {
  const blocks = Array.from({length: 9}, (_, i) => ({kind: 'para', text: i % 3 ? 'короткий' : 'длинный абзац на две'}));
  const pages = paginate(blocks, metrics(100, rows));
  for (const page of pages) for (let i = 1; i < page.length; i++) {
   if (page[i].first && page[i].text) assert.equal(page[i - 1].text, '',
    'на странице в ' + rows + ' строк абзац «' + page[i].text + '» прилип к предыдущему без пустой строки');
  }
  assert.equal(pages.flat().filter(l => l.first).length, 9, 'ни один абзац не должен пропасть');
 }
}

// 8. Состав рассказа: название, вступление, абзацы.
{
 const blocks = blocksOf('Название', 'Вступление', 'первый\n\nвторой\n\n\nтретий');
 assert.deepEqual(blocks.map(b => b.kind), ['title', 'intro', 'para', 'para', 'para'],
  'название и вступление обязаны стать своими кусками, а пустые строки — делить абзацы');
 assert.deepEqual(blocksOf('', undefined, 'один').map(b => b.kind), ['para'],
  'без названия и вступления остаются только абзацы');
}

// 9. Пустой рассказ даёт одну пустую страницу, а не ноль: читалке нечего было
//    бы показать, и номер страницы стал бы нулём из нуля.
assert.deepEqual(paginate([], metrics(100, 4)), [[]],
 'из пустого рассказа должна получаться одна пустая страница');

// Жёсткие переносы из PDF (снимок владельца, 13 октября): строка, разорванная
// посреди фразы, склеивается с предыдущей; конец фразы, заглавная буква и
// пустая строка абзацы не сливают. Последняя строка абзаца помечена.
{
 const pdf = 'Представь, что после этого нужно повернуться к своим вещам и продолжить\nдень. Проверить снаряжение.\nА затем снова остаётся океан.\n\nрыба клюёт';
 const paras = blocksOf('', undefined, pdf).map(b => b.text);
 assert.deepEqual(paras, ['Представь, что после этого нужно повернуться к своим вещам и продолжить день. Проверить снаряжение.', 'А затем снова остаётся океан.', 'рыба клюёт'],
  'строки, разорванные переносом посреди фразы, не склеились — или склеились настоящие абзацы: ' + JSON.stringify(paras));
 assert.deepEqual(reflow(['Конец фразы.', 'начало строчной']), ['Конец фразы.', 'начало строчной'], 'после конца фразы строка со строчной буквы склеилась');
 assert.deepEqual(reflow(['Ружьё ломается, его', 'приходится чинить']), ['Ружьё ломается, его приходится чинить'], 'фраза через перенос не склеилась');
 const lines = wrap({kind: 'para', text: 'один два три четыре'}, metrics(100, 10));
 assert.ok(lines[lines.length - 1].last && !lines[0].last, 'последняя строка абзаца не помечена — выключка растянула бы и её');
}
// Главы и иллюстрации. Метка картинки — отдельная строка текста.
{
 const ID = '0f8c1d2e-1111-4222-8333-444455556666', mark = (place, more = '') => `[[иллюстрация ${place} ${ID} 1600x900${more}]]`;
 const kinds = body => blocksOf('', undefined, body).map(b => b.kind);
 assert.deepEqual(kinds('I. Огни\n\nТекст.\n\nII. Вода\n\nТекст.'), ['num', 'chapter', 'para', 'num', 'chapter', 'para'], 'глава с римским номером не узнана');
 assert.deepEqual(kinds('Огни\n\nТекст.\n\nВода\n\nТекст.'), ['chapter', 'para', 'chapter', 'para'], 'главы без номеров не узнаны');
 assert.deepEqual(kinds('Текст.\n\nСергей Ветров\n\nТекст.'), ['para', 'para', 'para'], 'одинокая строка без точки принята за главу');
 assert.deepEqual(kinds('1. Вода\n\n2. Рыба.\n\n— Кто там\n\nТекст.'), ['para', 'para', 'para', 'para'], 'пункт списка или реплика приняты за главу');
 assert.deepEqual(kinds('Глава первая. Шторм\n\nТекст.\n\nСигнал\n\nПлот\n\nТекст.'), ['num', 'chapter', 'para', 'para', 'para', 'para'], 'при подписанных главах строка без точки не глава');

 // Испорченную метку читатель не видит, но и картинкой она не становится.
 assert.deepEqual(kinds('Текст.\n[[иллюстрация глава сломано]]\nЕщё.\n\n[[иллюстрация'), ['para', 'para'], 'испорченная метка попала к читателю');
 // Метка внутри абзаца делит его, но не теряет ни слова.
 assert.deepEqual(blocksOf('', undefined, `Один.\n${mark('текст')}\nДва.`).map(b => b.text), ['Один.', '', 'Два.'], 'метка съела соседний текст');
 const under = blocksOf('', undefined, `I. Огни\n\n${mark('глава')}\n\nТекст.`);
 assert.deepEqual(under.map(b => b.kind), ['pic', 'num', 'chapter', 'para'], 'картинка главы под названием не поднялась над ним');
 assert.equal(under[0].opens && !under[1].opens, true, 'страницу обязана открывать картинка главы, а не название под ней');
 assert.equal(blocksOf('', undefined, `Текст.\n\n${mark('глава')}\n\nТекст.`)[1].pic.place, 'text', 'картинка главы без главы рядом не стала обычной');
 assert.equal(blocksOf('', undefined, mark('страница', ' живая'))[0].pic.live, true, 'слово «живая» потерялось');

 const m = metrics(100, 10, {picture: () => 4, after: kind => (kind === 'num' ? 0 : 1)});
 const pages = body => paginate(blocksOf('Имя', undefined, body), m);
 const words = list => list.flat().map(l => l.text).filter(Boolean).join(' ');
 const long = Array.from({length: 40}, (_, i) => 'слово' + i).join(' ');
 for (const place of ['страница', 'текст']) {
  const made = pages(`I. Раз\n\n${long}\n\n${mark(place)}\n\n${long}\n\nII. Два\n\n${long}`);
  assert.equal(made.flat().filter(l => l.pic).length, 1, place + ': картинка потерялась или удвоилась');
  assert.equal(words(made), `Имя I Раз ${long} ${long} II Два ${long}`, place + ': текст потерян или переставлен');
  for (const page of made) {
   assert.ok(page.reduce((n, l) => n + l.rows, 0) <= 10, place + ': страница переполнена');
   if (page.some(l => l.pic?.place === 'page')) assert.equal(page.length, 1, 'рядом с картинкой на всю страницу стоит текст');
  }
  // Перед картинкой страница дописана до конца, а не оборвана.
  const at = made.findIndex(page => page.some(l => l.pic)), before = made[at - 1];
  assert.ok(before.reduce((n, l) => n + l.rows, 0) >= 9, place + ': перед картинкой осталась пустая половина страницы');
  const two = made.find(page => page.some(l => l.text === 'Два'));
  assert.equal(two.find(l => l.text).text, 'II', 'глава началась не с новой страницы');
 }
 // Картинка в самом конце и перед главой не теряется.
 assert.equal(pages(`I. Раз\n\n${long}\n\n${mark('страница')}`).at(-1)[0].pic.id, ID, 'картинка в конце истории потерялась');
 const head = pages(`${mark('глава')}\n\nI. Раз\n\n${long}`);
 assert.equal(head[0].find(l => l.text).center, true, 'титульный лист не отделён от главы с картинкой');
 assert.deepEqual(head[1].filter(l => l.pic || l.text).slice(0, 3).map(l => l.kind), ['pic', 'num', 'chapter'], 'над главой нет её картинки');
}

// Знак между сценами: любой из трёх видов — три звёздочки по центру, с пустой
// строкой сверху и снизу, даже когда абзацы идут без пустых строк (ПК).
for (const sign of ['⁂', '***', '* * *']) {
 const blocks = blocksOf('', undefined, `Раз.\n\n${sign}\n\nДва.`);
 assert.deepEqual(blocks.map(b => [b.kind, b.text]), [['para', 'Раз.'], ['break', '* * *'], ['para', 'Два.']],
  'знак между сценами «' + sign + '» не распознан');
 const [page] = paginate(blocks, metrics(100, 10, {after: kind => kind === 'para' ? 0 : 1}));
 assert.deepEqual(page.map(l => l.text), ['Раз.', '', '* * *', '', 'Два.'], 'знак между сценами слипся с текстом');
 assert.equal(page[2].center, true, 'знак между сценами стоит не по центру');
 // Один перенос строки тоже отделяет знак от текста.
 assert.equal(blocksOf('', undefined, `Раз.\n${sign}\nДва.`)[1].kind, 'break', 'знак прилип к соседней строке');
}
// Звёздочка внутри фразы и сноска знаком между сценами не становятся.
for (const line of ['* Примечание.', '**', 'Плот * вода * небо'])
 assert.equal(blocksOf('', undefined, line)[0].kind, 'para', '«' + line + '» принято за знак между сценами');
// На тесной странице знак не выходит за сетку и ничего не теряется.
for (let rows = 1; rows < 8; rows++) {
 const pages = paginate(blocksOf('', undefined, 'раз два три четыре\n\n⁂\n\nпять шесть семь'), metrics(100, rows));
 for (const page of pages) assert.ok(page.reduce((sum, l) => sum + l.rows, 0) <= rows, 'знак между сценами вытолкнул страницу за сетку');
 assert.equal(pages.flat().map(l => l.text).filter(Boolean).join(' '), 'раз два три четыре * * * пять шесть семь', 'возле знака между сценами потерялся текст');
}

// Редактор: картинку ставят, переносят и убирают, текст автора остаётся целым.
{
 const {outputFiles: made} = await build({stdin: {contents: "export * from './lib/story-edit.ts';export * from './lib/story-pictures.mjs';", resolveDir: root}, bundle: true, write: false, format: 'esm', platform: 'node'});
 const edit = await import('data:text/javascript;base64,' + Buffer.from(made[0].text).toString('base64'));
 const text = 'I. Огни\n\nПервый абзац.\n\nВторой абзац.\n\nII. Вода\n\nТретий абзац.', pic = {id: '0f8c1d2e-1111-4222-8333-444455556666', w: 1600, h: 900, live: true};
 assert.deepEqual(edit.chaptersIn(text), [{line: 0, label: 'I. Огни'}, {line: 6, label: 'II. Вода'}]);
 let now = edit.insertPicture(text, {...pic, place: 'chapter'}, 6);
 assert.equal(edit.picturesIn(now)[0].near, 'II. Вода', 'картинка встала не к той главе');
 assert.deepEqual(edit.pictureKeys(now), ['cover/' + pic.id, 'motion/' + pic.id], 'у живой иллюстрации два файла');
 assert.equal(edit.withoutPictures(now).includes('[['), false, 'метка попала бы в карточку истории');
 now = edit.movePicture(now, edit.picturesIn(now)[0], 'chapter', 0);
 assert.equal(edit.picturesIn(now)[0].near, 'I. Огни', 'картинка не перешла к другой главе');
 now = edit.movePicture(now, edit.picturesIn(now)[0], 'page', now.split('\n').indexOf('Второй абзац.'));
 assert.equal(edit.picturesIn(now).length, 1, 'при переносе картинка удвоилась');
 assert.equal(edit.picturesIn(now)[0].near, 'Второй абзац.', 'картинка встала не после того абзаца');
 assert.equal(edit.picturesIn(now)[0].pic.live, true, 'при переносе живая иллюстрация стала обычной');
 assert.equal(edit.removePicture(now, edit.picturesIn(now)[0].line), text, 'после вставки, переносов и удаления текст автора изменился');
 assert.equal(edit.removePicture(text, 2), text, 'удаление картинки стёрло строку текста');
}
console.log('PASS: строки набираются жадно и не шире полосы, длинное слово рвётся без потерь, страницы не перебирают сетку, абзац переносится, заголовок не висит один на дне; главы и иллюстрации встают на свои места, не теряя текста');
