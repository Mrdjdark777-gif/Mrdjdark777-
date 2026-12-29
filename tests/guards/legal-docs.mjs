#!/usr/bin/env node
/**
 * Политика и правила выходят на четырёх языках, и это один документ, а не
 * четыре разных. Перевод, в котором потерялся абзац про удаление данных или
 * пункт про детей, — это другое обещание другому человеку, и заметить такое
 * глазами нельзя: страницы никто не читает целиком.
 *
 * Поэтому здесь сверяется не текст, а его устройство: одинаковые разделы,
 * одинаковое число пунктов, одинаковые подстановки. И отдельно — что документ
 * не притворяется действующим, пока автор не назвал себя и адрес для связи.
 */
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {readFileSync} from 'node:fs';
// Модули пользуются алиасом @/ и импортами без расширения — собираем их так
// же, как это делает приложение, а не изображаем сборку руками.
const {outputFiles}=await build({stdin:{contents:"export {LOCALES} from './lib/i18n';export * from './lib/legal';",resolveDir:process.cwd()},
 bundle:true,write:false,format:'esm',platform:'node',alias:{'@':process.cwd()}});
const {LOCALES,legalPack,partyReady,fill,englishPrivacy,privacyDoc,privacyLanguage}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));

const shape=doc=>({
 sections:doc.sections.length,
 headings:doc.sections.map(s=>s.heading.length>0),
 paragraphs:doc.sections.map(s=>(s.paragraphs??[]).length),
 bullets:doc.sections.map(s=>(s.bullets??[]).length),
});
const marks=doc=>[...JSON.stringify(doc).matchAll(/\{(controller|contact|site)\}/g)].map(m=>m[1]).sort().join(',');

const NO_DATE=/вверху страницы|вгорі сторінки|partea de sus a paginii|cima alla pagina|top of the page/i;
const base=legalPack('ru');
for(const locale of LOCALES){
 const pack=legalPack(locale);
 for(const kind of ['privacy','rules']){
  assert.deepEqual(shape(pack[kind]),shape(base[kind]),`${locale}: «${kind}» расходится по устройству с русским`);
  assert.equal(marks(pack[kind]),marks(base[kind]),`${locale}: «${kind}» расходится по подстановкам`);
  assert.ok(pack[kind].title.trim().length>3,`${locale}: у «${kind}» нет заголовка`);
  assert.ok(pack[kind].intro.trim().length>40,`${locale}: у «${kind}» нет вступления`);
  for(const section of pack[kind].sections){
   assert.ok((section.paragraphs?.length??0)+(section.bullets?.length??0)>0,`${locale}: раздел «${section.heading}» пуст`);
   for(const line of [...(section.paragraphs??[]),...(section.bullets??[])])
    assert.ok(line.trim().length>10,`${locale}: слишком короткая строка в «${section.heading}»: ${line}`);
  }
 }
 // Даты изменения на страницах нет (владелец, 29 декабря), и документ не
 // должен отсылать к ней: обещание показать то, чего нет, — ложь.
 assert.doesNotMatch(JSON.stringify(pack),NO_DATE,`${locale}: документ отсылает к дате изменения, которой на странице нет`);
}

// Подстановки заполняются, а незаполненные остаются видимыми: лучше заметная
// дыра, чем документ, который выглядит готовым и называет пустоту.
const party={controller:'Кто-то',contact:'a@b.c',site:'https://example.org'};
assert.equal(fill('Ответственный — {controller}, адрес {contact}.',party),'Ответственный — Кто-то, адрес a@b.c.');
assert.equal(fill('Пишите на {contact}.',{controller:'',contact:'',site:''}),'Пишите на {contact}.');
assert.equal(partyReady(party),true);
assert.equal(partyReady({controller:'',contact:'a@b.c',site:''}),false,'без ответственного документ не действителен');
assert.equal(partyReady({controller:'Кто-то',contact:'  ',site:''}),false,'без адреса для связи документ не действителен');

// Обещания, которые проверяются кодом, обязаны стоять в документе на всех
// языках: тридцать дней хранения комментариев и право на удаление профиля.
for(const locale of LOCALES){
 const text=JSON.stringify(legalPack(locale).privacy);
 assert.match(text,/30|тридцат|трид|treizeci|trenta/i,`${locale}: в политике не назван срок хранения комментариев`);
 assert.match(text,/{contact}/,`${locale}: в политике нет адреса для запросов`);
}
// Политика — по ст. 13 GDPR (14 октября): на всех языках названы основания
// обработки, все получатели данных, передача за границу и право на жалобу.
// Если перевод потерял получателя или основание, человек на этом языке
// получает неполную политику, — это ловится здесь, а не глазами.
for(const locale of LOCALES){
 const text=JSON.stringify(legalPack(locale).privacy);
 for(const must of ['GDPR','6(1)(a)','6(1)(f)','Firebase','Oracle','youtube-nocookie','Data Privacy Framework','{controller}','{site}'])
  assert.ok(text.includes(must)||text.includes(must.replace('6(1)(','6 alin. (1) lit. (')),`${locale}: в политике нет обязательного «${must}»`);
 assert.ok(legalPack(locale).privacy.sections.length>=15,`${locale}: в политике меньше пятнадцати разделов ст. 13 GDPR`);
}
// Английская политика (12 декабря, для Galaxy Store) — перевод той же
// политики, а не отдельный текст: те же разделы и пункты, те же подстановки,
// те же обязательные получатели и основания. Правил на английском
// нет, и английский открывается только явно — по ?lang=en.
{
 const en=englishPrivacy.privacy,ruPrivacy=base.privacy;
 assert.deepEqual(shape(en),shape(ruPrivacy),'en: политика расходится по устройству с русской');
 assert.equal(marks(en),marks(ruPrivacy),'en: политика расходится по подстановкам');
 assert.doesNotMatch(JSON.stringify(en),NO_DATE,'en: документ отсылает к дате изменения, которой на странице нет');
 assert.deepEqual(en.sections.map(s=>s.heading.split('.')[0]),ruPrivacy.sections.map(s=>s.heading.split('.')[0]),'en: нумерация разделов разошлась с русской');
 assert.ok(en.title.trim().length>3&&en.intro.trim().length>40,'en: нет заголовка или вступления');
 for(const section of en.sections)for(const line of [...(section.paragraphs??[]),...(section.bullets??[])])
  assert.ok(line.trim().length>10,`en: слишком короткая строка в «${section.heading}»: ${line}`);
 const text=JSON.stringify(en);
 for(const must of ['GDPR','6(1)(a)','6(1)(f)','Firebase','Oracle','youtube-nocookie','Data Privacy Framework','{controller}','{site}','{contact}'])
  assert.ok(text.includes(must),`en: в политике нет обязательного «${must}»`);
 assert.match(text,/thirty|30/i,'en: в политике не назван срок хранения комментариев');
 assert.doesNotMatch(text,/[А-Яа-яЁё]/,'en: в английской политике осталась кириллица');
 // Выбор языка: явный ?lang= сильнее телефона, неизвестный — не в счёт.
 assert.equal(privacyLanguage('en','ru'),'en','по ?lang=en должна открываться английская политика — эту ссылку даём Galaxy Store');
 assert.equal(privacyLanguage(['en','ru'],'it'),'en','повторённый ?lang= — берётся первый');
 assert.equal(privacyLanguage('it','ru'),'it','с английской страницы можно вернуться на любой из четырёх языков');
 assert.equal(privacyLanguage(undefined,'uk'),'uk','без ?lang= — язык телефона, как раньше');
 assert.equal(privacyLanguage('de','ro'),'ro','неизвестный язык не ломает страницу');
 assert.equal(privacyDoc('en'),en,'по английскому языку показывается не английская политика');
 assert.equal(privacyDoc('ru'),ruPrivacy,'по русскому языку показывается не русская политика');
}
console.log('PASS: политика и правила совпадают по устройству на всех четырёх языках; незаполненные подстановки остаются видимыми, а документ без ответственного и адреса не считается действующим');

/**
 * Обещание о резервных копиях сверяется с тем, что делает сервер.
 *
 * Политика обещала «последние тридцать зашифрованных копий», а сервер хранил
 * пять, и на нём они не шифруются — разошлось, и никто не заметил, потому что
 * текст и код живут в разных местах. Число копий берётся из
 * server/backup-service.sh и должно быть названо словом в строке о копиях на
 * каждом языке; старое «тридцать» там появиться не должно.
 */
{
 const service=readFileSync('server/backup-service.sh','utf8');
 const kept=service.match(/prune-backups\.mjs[^\n]*--keep\s+(\d+)/);
 assert.ok(kept,'server/backup-service.sh больше не задаёт --keep для prune-backups.mjs — проверка смотрит не туда');
 const keep=Number(kept[1]);
 const words={
  ru:{line:/Резервные копии — [^"]*/,n:['одна','две','три','четыре','пять','шесть','семь','восемь','девять','десять']},
  uk:{line:/Резервні копії — [^"]*/,n:['одна','дві','три','чотири','п’ять','шість','сім','вісім','дев’ять','десять']},
  ro:{line:/Copiile de rezervă — [^"]*/,n:['una','două','trei','patru','cinci','șase','șapte','opt','nouă','zece']},
  it:{line:/Copie di backup — [^"]*/,n:['una','due','tre','quattro','cinque','sei','sette','otto','nove','dieci']},
  en:{line:/Backups — [^"]*/,n:['one','two','three','four','five','six','seven','eight','nine','ten']},
 };
 assert.ok(keep>=1&&keep<=10,'сервер хранит '+keep+' копий — допиши слово для этого числа в проверку');
 for(const [locale,{line,n}] of Object.entries(words)){
  const source=readFileSync(`lib/legal/${locale}.ts`,'utf8');
  const found=source.match(line);
  assert.ok(found,`${locale}: в политике нет строки о резервных копиях`);
  assert.ok(new RegExp(`(^|[^\\p{L}’])${n[keep-1]}([^\\p{L}’]|$)`,'u').test(found[0]),
   `${locale}: политика не называет число копий, которое хранит сервер (${keep}, «${n[keep-1]}»): ${found[0]}`);
  assert.doesNotMatch(found[0],/тридцат|тридцят|treizeci|trenta|thirty/i,`${locale}: в строке о копиях снова «тридцать»: ${found[0]}`);
 }
 console.log('PASS: политика на всех языках (и английская) называет столько резервных копий, сколько хранит сервер ('+keep+')');
}
