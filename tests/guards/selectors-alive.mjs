#!/usr/bin/env node
/**
 * Проверка, которая ищет то, чего в продукте уже нет, — это не проверка.
 *
 * Так ломались четыре проверки подряд: разметку переписывали, класс получал
 * новое имя, а прогон продолжал искать прежнее, ничего не находил и оставался
 * зелёным. Молча перестали работать симметрия кнопок площадок, вход в студию
 * с телефона, запрет оформления студии у слушателя и счёт шейдерных кругов —
 * блестящие кнопки после этого спокойно доехали до телефона владельца.
 *
 * Здесь собираются все классы и data-атрибуты, которые прогоны ищут на
 * странице, и сверяются с исходниками. Если селектор больше ничего не может
 * найти — прогон падает и называет файл и строку.
 *
 * Исключения перечислены поимённо и с причиной. Их два вида: имена, которые
 * рисует чужая библиотека, и надгробия — проверки вида «этого больше нет».
 * Надгробие живёт, пока кто-то не вернёт старое имя; добавлять новое можно,
 * но это осознанное действие, а не случайность.
 */
import assert from 'node:assert/strict';
import {readFileSync,readdirSync,statSync} from 'node:fs';
import path from 'node:path';

const root=path.resolve(import.meta.dirname,'..','..');

/** Имена, которых в наших исходниках нет и быть не должно. */
const ALLOWED=new Map([
 ['data-sonner-toast','рисует sonner во время работы'],
 ['lucide-book-open','имя значка ставит сама библиотека lucide-react'],
 ['lucide-play','имя значка ставит сама библиотека lucide-react'],
 ['voice-columns','надгробие: строку разделов из каталога убрали'],
 ['catalog-scope','надгробие: переключатель записей эфиров из каталога убрали'],
 ['live-spectrum','надгробие: полосу спектра с экрана эфира убрали'],
 ['player-support','надгробие: широкую плашку поддержки из плеера убрали'],
 ['footer-build','надгробие: штамп сборки из подвала убрали, проверка сторожит, что он не вернулся'],
 ['player-menu-button','надгробие: меню «…» в плеере убрали, его команды стоят кнопками в ряду'],
 ['scene-menu','надгробие: меню «Убрать с главной» убрали (владелец, 1 января), проверки сторожат, что слушатель не может убрать постер'],
 ['desk-support','надгробие: карточку поддержки из бокового меню ПК убрали (владелец, 9 октября), проверка сторожит, что она не вернулась'],
 ['desk-support-button','надгробие: кнопку «Поддержать» из бокового меню ПК убрали вместе с карточкой'],
 ['desk-tile-share','надгробие: «Поделиться» на плитках ПК убрали (владелец, 13 октября: «смотрится грязно»), проверка сторожит, что оно не вернулось'],
 ['scene-intro','надгробие: подпись поверх кадра главной убрали, обходы сторожат, что она не вернулась'],
 ['voice-card','надгробие: карточку «новый эпизод» в «Аудио» владелец убрал, проверки сторожат, что она не вернулась'],
 ['desk-feature','надгробие: крупную карточку «Последнее» из разделов ПК убрали (владелец: 13 октября — «Аудио», 14 октября — «Видео» и «Истории», «убрать отовсюду»), проверки сторожат, что она не вернулась'],
 ['desk-rail','надгробие: боковое меню сайта на ПК убрали (владелец, 13 октября: «колонка пустая, смотрится тупо»), проверки сторожат, что оно не вернулось'],
 ['is-para','класс строки абзаца в читалке: собирается как \'is-\'+line.kind в components/studio/story-reader.tsx, буквально в исходниках его нет'],
 ['soft-all','надгробие: кнопку «Все» у карусели убрали по просьбе владельца, обход телефонов сторожит, что она не вернулась'],
]);

function walk(dir,out=[]){
 for(const name of readdirSync(dir)){
  const full=path.join(dir,name);
  if(statSync(full).isDirectory()){if(!['node_modules','.next','.git','outputs','dist'].includes(name))walk(full,out);}
  else out.push(full);
 }
 return out;
}

const sources=['app','components','lib'].flatMap(d=>walk(path.join(root,d)))
 .filter(f=>/\.(tsx|ts|css)$/.test(f));
assert.ok(sources.length>30,'исходники не прочитаны: '+sources.length);
const words=new Set();
for(const file of sources)
 for(const word of readFileSync(file,'utf8').matchAll(/[a-zA-Z0-9_-]+/g))words.add(word[0]);

// Селекторы узнаём по месту вызова: querySelector, locator и их родня.
const CALLS=/(?:querySelectorAll|querySelector|locator|closest|matches|\$\$eval|\$eval|\$\$|\$)\(\s*(['"`])([^'"`]+)\1/g;
// classList.contains('x') — тот же поиск класса, только без точки впереди.
const CLASSES=/classList\.contains\(\s*(['"`])([a-z][a-z0-9-]*)\1/gi;
const dead=[];
let checked=0;
// Проверки лежат по папкам tests/<вид>/ — обходим все, кроме fixtures.
const testFiles=readdirSync(path.join(root,'tests'),{recursive:true}).map(f=>String(f).split(path.sep).join('/')).filter(f=>f.endsWith('.mjs')&&!f.startsWith('fixtures/'));
for(const file of testFiles){
 const lines=readFileSync(path.join(root,'tests',file),'utf8').split('\n');
 lines.forEach((line,index)=>{
  for(const call of line.matchAll(CALLS)){
   const selector=call[2];
   if(!/^[.#[a-zA-Z]/.test(selector))continue;
   const names=[...selector.matchAll(/\.([a-z][a-z0-9-]*)/gi)].map(m=>m[1])
    .concat([...selector.matchAll(/\[(data-[a-z-]+)/gi)].map(m=>m[1]));
   for(const name of names){
    checked++;
    if(words.has(name)||ALLOWED.has(name))continue;
    dead.push(`${file}:${index+1} — «${name}» из селектора «${selector}» в продукте не встречается`);
   }
  }
  for(const call of line.matchAll(CLASSES)){
   checked++;
   if(words.has(call[2])||ALLOWED.has(call[2]))continue;
   dead.push(`${file}:${index+1} — класс «${call[2]}» из classList.contains в продукте не встречается`);
  }
 });
}
assert.ok(checked>150,'селекторы не собраны: '+checked);
assert.deepEqual(dead,[],'проверки ищут то, чего в продукте нет:\n'+dead.join('\n'));

// Надгробие без проверки — мусор: если имя больше нигде не ищут, строку из
// списка исключений нужно убрать, иначе список зарастёт.
// Себя из выборки исключаем: иначе каждое имя нашлось бы в собственном
// списке исключений и проверка всегда была бы довольна.
const allTests=testFiles.filter(f=>f!=='guards/selectors-alive.mjs')
 .map(f=>readFileSync(path.join(root,'tests',f),'utf8')).join('\n');
const stale=[...ALLOWED.keys()].filter(name=>!allTests.includes(name));
assert.deepEqual(stale,[],'исключения, которые никто не ищет — их пора убрать из списка:\n'+stale.join('\n'));

console.log('PASS: все '+checked+' селекторов в проверках ещё могут что-то найти; исключений '+ALLOWED.size+', и каждое названо по имени');
