#!/usr/bin/env node
/**
 * Копия вне сервера (13 декабря): отметка о скачанной копии
 * (server/offsite-mark.sh) и напоминание монитора (server/offsite.mjs).
 *
 * Ошибка в одну сторону — ночная копия на Google Диск тихо ломается, и владелец узнаёт об этом
 * в день, когда Oracle уже забрал сервер. В другую — напоминание каждые пять
 * минут, и его перестают читать.
 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {MAX_DAYS, driveRetention, offsiteNotice} from '../../server/offsite.mjs';

const root = path.resolve(import.meta.dirname, '..', '..');
const DAY = 86400000, now = Date.UTC(2026, 11, 13, 9, 0);
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d+Z$/, 'Z');

// Свежая копия — молчим.
let r = offsiteNotice({at: iso(now - DAY)}, {}, now);
assert.equal(r.message, null, 'копия суточной давности — напоминать не о чем');

// Старая копия — напоминаем, со сроком и датой.
r = offsiteNotice({at: iso(now - 5 * DAY)}, {}, now);
assert.match(r.message ?? '', /не обновлялась 5 дн\. \(последняя — 2026-12-08\)/, 'копия пятидневной давности — напоминание со сроком: ' + r.message);
assert.equal(r.state.notifiedAt, now);
// Через час — тишина, через сутки — снова.
assert.equal(offsiteNotice({at: iso(now - 5 * DAY)}, r.state, now + 3600000).message, null, 'напоминать чаще раза в сутки нельзя');
assert.ok(offsiteNotice({at: iso(now - 5 * DAY)}, r.state, now + DAY + 1).message, 'через сутки, если копии так и нет, — напомнить снова');
// Копия пришла — память о напоминании сбрасывается.
assert.deepEqual(offsiteNotice({at: iso(now)}, r.state, now + 1).state, {}, 'свежая копия — забыть о напоминаниях');

// Ни одной копии: сначала даём время настроить, потом напоминаем.
r = offsiteNotice(null, {}, now);
assert.equal(r.message, null, 'в первый день без копии не тревожить — её ещё настраивают');
assert.equal(r.state.missingSince, now, 'запомнить, с какого момента копии нет');
assert.equal(offsiteNotice(null, r.state, now + MAX_DAYS * DAY - 1).message, null);
const missing = offsiteNotice(null, r.state, now + MAX_DAYS * DAY + 1);
assert.match(missing.message ?? '', /нет ни одной.*TrueThrills-GoogleDrive\.cmd/s, 'копии нет дольше срока — напоминание, что делать');
// Испорченная отметка — как её отсутствие, монитор не падает.
for (const junk of [{at: 'вчера'}, {at: 5}, {}, 'x']) {
  assert.equal(offsiteNotice(junk, {}, now).message, null, 'испорченная отметка не должна сразу тревожить: ' + JSON.stringify(junk));
}

// Отметку пишет server/offsite-mark.sh. На сервере он работает под sudo;
// здесь id и chown подменены, а папка — временная.
const dir = mkdtempSync(path.join(tmpdir(), 'tt-offsite-'));
const mark = (...args) => execFileSync('bash', ['-c', 'id(){ if [ "$1" = -u ]; then echo 0; else return 1; fi; }; export -f id; bash server/offsite-mark.sh "$@"', 'mark', ...args],
  {cwd: root, env: {...process.env, TT_OPERATIONS_DIR: dir}, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe']});
try {
  const sha = 'a'.repeat(64), snapshot = 'TrueThrills-2026-12-13T09-00-34-182Z';
  mark(sha, snapshot);
  const file = path.join(dir, 'offsite-backup.json');
  const saved = JSON.parse(readFileSync(file, 'utf8'));
  assert.equal(saved.sha256, sha);
  assert.equal(saved.snapshot, snapshot);
  assert.ok(Math.abs(Date.parse(saved.at) - Date.now()) < 60000, 'время отметки — сейчас');
  assert.equal(statSync(file).mode & 0o777, 0o600, 'отметка — только для владельца файла');
  assert.equal(offsiteNotice(saved, {}, Date.now()).message, null, 'монитор должен принять только что записанную отметку как свежую');
  for (const [badSha, badSnapshot, why] of [
    ['A'.repeat(64), snapshot, 'SHA-256 не того вида'],
    [sha, '../../etc/passwd', 'имя снимка с путём'],
    [sha, 'TrueThrills-2026-12-13T09-00-34-182Z"}', 'имя снимка с кавычкой'],
    ['', '', 'пустые аргументы'],
  ]) {
    assert.throws(() => mark(badSha, badSnapshot), undefined, 'отметка не должна записываться: ' + why);
  }
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).sha256, sha, 'неверный вызов не должен портить прежнюю отметку');
  // Без прав root скрипт не работает вовсе.
  assert.throws(() => execFileSync('bash', ['-c', 'id(){ if [ "$1" = -u ]; then echo 1000; else return 1; fi; }; export -f id; bash server/offsite-mark.sh "$@"', 'mark', sha, 'TrueThrills-2026-12-14T09-00-00-000Z'],
    {cwd: root, env: {...process.env, TT_OPERATIONS_DIR: dir}, stdio: 'pipe'}), /Run with sudo/, 'без sudo отметка не должна писаться');
  assert.equal(JSON.parse(readFileSync(file, 'utf8')).snapshot, snapshot, 'вызов без sudo не должен менять отметку');
} finally {
  rmSync(dir, {recursive: true, force: true});
}

// Сколько копий держать на Google Диске (driveRetention).
{
  const G = 1e9, copy = (day, size) => ({Name: `TrueThrills-2026-12-${day}T04-00-00-000Z.tar.gz.enc`, Size: size});
  const names = (list) => list.map((f) => f.Name);
  const four = [copy(10, 3 * G), copy(11, 3 * G), copy(12, 3 * G), copy(13, 3 * G)];
  // Перед закачкой новой (3 ГБ) в 12 ГБ влезают три свежих: самая старая уходит.
  assert.deepEqual(driveRetention(four, 12 * G, 3 * G), names(four.slice(0, 1)), 'перед закачкой освободить место под новую копию, удаляя с самой старой');
  // После закачки бюджет без запаса: все четыре по 3 ГБ влезают в 12.
  assert.deepEqual(driveRetention(four, 12 * G), [], 'копии, которые влезают в бюджет, не трогать');
  // Порядок списка не важен — свежесть по имени (в нём время снимка).
  assert.deepEqual(driveRetention([...four].reverse(), 12 * G, 3 * G), names(four.slice(0, 1)), 'свежесть — по времени в имени, а не по порядку в списке');
  // Копия больше бюджета: самая свежая старая остаётся до проверки новой.
  const big = [copy(11, 8 * G), copy(12, 8 * G)];
  assert.deepEqual(driveRetention(big, 12 * G, 8 * G), names(big.slice(0, 1)), 'самую свежую старую копию не удалять до закачки новой, даже сверх бюджета');
  assert.deepEqual(driveRetention(big, 12 * G), names(big.slice(0, 1)), 'после закачки — оставить только новую, если вдвоём не влезают');
  // Удаляются только свои копии подряд от старых; чужие файлы и папки — никогда.
  const mixed = [copy(10, 3 * G), {Name: 'notes.txt', Size: 50 * G}, {Name: 'TrueThrills-2026-12-09T04-00-00-000Z.tar.gz.enc', Size: 1, IsDir: true},
    {Name: 'TrueThrills-2026-12-11T04-00-00-000Z.tar.gz.enc.partial', Size: 9 * G}, copy(12, 5 * G), copy(13, 5 * G)];
  assert.deepEqual(driveRetention(mixed, 12 * G), names([copy(10, 0)]), 'чужие файлы, папки и оборванные закачки не считаются и не удаляются');
  // Держатся только самые свежие подряд: маленькую старую за большой не оставлять.
  assert.deepEqual(driveRetention([copy(10, 1 * G), copy(11, 9 * G), copy(12, 9 * G)], 12 * G), names([copy(10, 0), copy(11, 0)]),
    'после первой не влезшей копии удаляются все более старые, даже маленькие');
  assert.deepEqual(driveRetention(null, 12 * G), [], 'пустой или испорченный список — удалять нечего');
}

console.log('PASS: копия вне сервера — отметка пишется только верная, напоминание о старой или отсутствующей копии раз в сутки, на Google Диске держатся свежие копии в пределах бюджета');
