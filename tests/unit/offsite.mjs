#!/usr/bin/env node
/**
 * Копия вне сервера (13 декабря): отметка о скачанной копии
 * (server/offsite-mark.sh) и напоминание монитора (server/offsite.mjs).
 *
 * Ошибка в одну сторону — автокопия тихо ломается, и владелец узнаёт об этом
 * в день, когда Oracle уже забрал сервер. В другую — напоминание каждые пять
 * минут, и его перестают читать.
 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {MAX_DAYS, offsiteNotice} from '../../server/offsite.mjs';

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
assert.match(missing.message ?? '', /нет ни одной.*TrueThrills-AutoBackup\.cmd/s, 'копии нет дольше срока — напоминание, что делать');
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

console.log('PASS: копия вне сервера — отметка пишется только верная, напоминание о старой или отсутствующей копии раз в сутки');
