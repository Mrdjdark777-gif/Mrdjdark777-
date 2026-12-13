#!/usr/bin/env node
/**
 * Ночная копия на Google Диск (server/drive-backup.sh) и подключение Диска
 * (server/drive-setup.sh), 13 декабря.
 *
 * Google подменяется поддельным rclone: «Диск» — местная папка, журнал вызовов
 * — файл. Проверяется то, ради чего это всё: на Диск уходит самая свежая
 * проверенная копия, зашифрованная, и она открывается паролем владельца; копия
 * ложится только после сверки; место освобождается с самых старых, чужие файлы
 * не трогаются; во время эфира, без доступа, при испорченной закачке отметки
 * нет; ключ Google проверяется до того, как заменит прежний; ничего лишнего в
 * настройки не попадает.
 */
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {createHash, randomBytes} from 'node:crypto';
import {chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const work = mkdtempSync(path.join(tmpdir(), 'tt-drive-'));
const PASS = 'верный пароль копии 2026';
const SNAP = (day) => `TrueThrills-2026-12-${day}T04-00-00-000Z`;

// Поддельный rclone (tests/fixtures/fake-rclone.sh): «Диск» — местная папка.
const bin = path.join(work, 'bin');
mkdirSync(bin);
const fake = path.join(bin, 'rclone');
copyFileSync(path.join(root, 'tests/fixtures/fake-rclone.sh'), fake);

chmodSync(fake, 0o755);

// Снимки на сервере: два проверенных и один свежее, но без VERIFIED.json.
const backups = path.join(work, 'backups');
for (const [day, verified] of [['11', true], ['12', true], ['13', false]]) {
  const dir = path.join(backups, SNAP(day));
  mkdirSync(path.join(dir, 'storage'), {recursive: true});
  writeFileSync(path.join(dir, 'storage', 'episode.mp3'), randomBytes(200_000));
  writeFileSync(path.join(dir, 'truethrills.db'), 'база ' + day);
  if (verified) writeFileSync(path.join(dir, 'VERIFIED.json'), '{}');
}

// «Идёт ли эфир» — файлом: curl читает file://, а сервер в этом же процессе
// не ответил бы, пока spawnSync ждёт скрипт.
const liveFile = path.join(work, 'live.json');
const setLive = (live) => writeFileSync(liveFile, JSON.stringify({live}));
setLive(false);
const liveUrl = 'file://' + liveFile;

function env(over = {}) {
  return {...process.env, TT_APP_DIR: root, TT_BACKUP_DIR: backups, TT_RCLONE: fake, TT_LIVE_STATUS_URL: liveUrl,
    TT_DRIVE_LOCK: path.join(work, 'drive.lock'), TMPDIR: work, FAKE_LOG: path.join(work, 'rclone.log'), ...over};
}
// Скрипты требуют root: id подменяется, как в tests/unit/offsite.mjs.
function run(script, args, over, {input = '', uid = 0} = {}) {
  const r = spawnSync('bash', ['-c', `id(){ if [ "$1" = -u ]; then echo ${uid}; else return 1; fi; }; export -f id; bash "$0" "$@"`,
    path.join(root, 'server', script), ...args], {env: env(over), input, encoding: 'utf8'});
  return {code: r.status, out: r.stdout + r.stderr};
}
function place(name) {
  const drive = path.join(work, name), ops = path.join(work, name + '-ops'), store = path.join(work, name + '-store');
  mkdirSync(drive, {recursive: true}); mkdirSync(ops, {recursive: true}); mkdirSync(store, {recursive: true});
  return {drive, ops, store, over: {FAKE_DRIVE: drive, TT_OPERATIONS_DIR: ops, TT_DRIVE_DIR: store}};
}
function connect(store) {
  writeFileSync(path.join(store, 'rclone.conf'), '[gdrive]\ntype = drive\n', {mode: 0o600});
  writeFileSync(path.join(store, 'backup-passphrase'), PASS, {mode: 0o600});
}
const calls = () => (existsSync(path.join(work, 'rclone.log')) ? readFileSync(path.join(work, 'rclone.log'), 'utf8') : '');
const clearCalls = () => rmSync(path.join(work, 'rclone.log'), {force: true});
function open(file, pass = PASS) {
  const out = path.join(work, 'opened-' + path.basename(file) + '.tar.gz');
  try {
    execFileSync('openssl', ['enc', '-d', '-aes-256-cbc', '-pbkdf2', '-iter', '200000', '-md', 'sha256', '-in', file, '-out', out, '-pass', 'pass:' + pass], {stdio: 'pipe'});
    return execFileSync('tar', ['-tzf', out], {encoding: 'utf8', stdio: 'pipe'});
  } catch (e) {
    throw new assert.AssertionError({message: 'копия на Диске не открывается паролем ' + (pass === PASS ? 'владельца' : 'из проверки') +
      ' тем способом, что у TrueThrills-Restore.cmd: не зашифрована или зашифрована не так (' + String(e.stderr || e.message).trim().split('\n')[0] + ')'});
  }
}
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64');

try {
  // 1. Диск не подключён — тихо ничего не делать.
  {
    const s = place('none');
    const r = run('drive-backup.sh', [], s.over);
    assert.equal(r.code, 0, 'без подключённого Диска задача не должна падать каждую ночь:\n' + r.out);
    assert.match(r.out, /Google Диск не подключён: на компьютере TrueThrills-GoogleDrive\.cmd/);
    assert.equal(calls(), '', 'без подключения rclone не вызывается');
  }

  // 2. Обычная ночь: на Диске уже две старые копии, чужой файл и оборванная закачка.
  const s = place('main');
  connect(s.store);
  const old9 = SNAP('09') + '.tar.gz.enc', old10 = SNAP('10') + '.tar.gz.enc';
  writeFileSync(path.join(s.drive, old9), randomBytes(300_000));
  writeFileSync(path.join(s.drive, old10), randomBytes(300_000));
  writeFileSync(path.join(s.drive, 'notes.txt'), randomBytes(5_000_000));
  writeFileSync(path.join(s.drive, SNAP('08') + '.tar.gz.enc.partial'), randomBytes(1000));
  clearCalls();
  // Квота Диска — впритык: без освобождения места до закачки Google откажет.
  const quota = String(5_000_000 + 300_000 + 300_000 + 4096 + 150_000);
  let r = run('drive-backup.sh', [], {...s.over, DRIVE_BUDGET_BYTES: '700000', FAKE_QUOTA: quota});
  assert.equal(r.code, 0, 'обычная ночная копия упала:\n' + r.out);
  const name = SNAP('12') + '.tar.gz.enc';
  assert.deepEqual(readdirSync(s.drive).sort(), [old10, name, 'notes.txt'].sort(),
    'на Диске должны остаться новая копия, самая свежая старая и чужой файл; старая сверх бюджета и оборванная закачка — удалены:\n' + r.out);
  assert.match(r.out, new RegExp(`Копия ${SNAP('12')} ушла на Google Диск: .* проверена \\(MD5\\)\\. Копий на Диске: 2\\.`), 'итог не назван словами:\n' + r.out);
  assert.match(r.out, new RegExp(`Старая копия удалена с Диска: ${old9}`));
  assert.match(r.out, /Оборванная закачка удалена с Диска/);
  for (const line of calls().split('\n').filter((l) => l.includes(' deletefile ')))
    assert.match(line, /--drive-use-trash=false/, 'удалённая копия не должна лежать в корзине Google и занимать место: ' + line);
  assert.match(calls(), / rcat --bwlimit \S+ gdrive:TrueThrills-Backups\/\S+\.tar\.gz\.enc\.partial\n/, 'закачка должна идти под временным именем');
  // Копия открывается паролем владельца и содержит снимок целиком.
  const listing = open(path.join(s.drive, name));
  assert.match(listing, new RegExp(`^${SNAP('12')}/storage/episode\\.mp3$`, 'm'), 'в копии нет звука снимка');
  assert.match(listing, new RegExp(`^${SNAP('12')}/VERIFIED\\.json$`, 'm'));
  assert.doesNotMatch(listing, new RegExp(SNAP('13')), 'непроверенный снимок не должен уходить на Диск');
  assert.throws(() => open(path.join(s.drive, name), 'чужой пароль'), /не открывается/, 'копия должна быть зашифрована паролем владельца — чужой пароль её открыл');
  // Отметка — та самая копия, что на Диске.
  const mark = JSON.parse(readFileSync(path.join(s.ops, 'offsite-backup.json'), 'utf8'));
  assert.equal(mark.snapshot, SNAP('12'));
  assert.equal(mark.sha256, createHash('sha256').update(readFileSync(path.join(s.drive, name))).digest('hex'), 'отметка не совпадает с копией на Диске');

  // 3. Второй запуск той же ночью — ничего не закачивать.
  clearCalls();
  r = run('drive-backup.sh', [], s.over);
  assert.equal(r.code, 0);
  assert.match(r.out, new RegExp(`Копия ${SNAP('12')} уже на Google Диске`), 'повторная закачка той же копии:\n' + r.out);
  assert.doesNotMatch(calls(), / rcat /, 'копия, уже лежащая на Диске, закачана ещё раз');

  // 3б. Копия больше половины бюджета: старую удалить только после проверки новой.
  {
    const t = place('big');
    connect(t.store);
    writeFileSync(path.join(t.drive, old10), randomBytes(300_000));
    clearCalls();
    const b = run('drive-backup.sh', [], {...t.over, DRIVE_BUDGET_BYTES: '400000'});
    assert.equal(b.code, 0, b.out);
    assert.deepEqual(readdirSync(t.drive), [name], 'вдвоём копии не влезают в бюджет — после проверки новой старая должна уйти:\n' + b.out);
    const log = calls();
    assert.ok(log.indexOf(' moveto ') > 0 && log.indexOf(' deletefile ') > log.indexOf(' moveto '),
      'старая копия удалена раньше, чем новая проверена и легла под своим именем:\n' + log);
  }

  // 4. Эфир — отложить, ничего не трогая.
  {
    const t = place('live');
    connect(t.store);
    setLive(true);
    clearCalls();
    const l = run('drive-backup.sh', [], t.over);
    setLive(false);
    assert.equal(l.code, 75, 'во время эфира задача должна попросить повтор (код 75):\n' + l.out);
    assert.match(l.out, /Идёт эфир — копия на Диск отложена на час/);
    assert.equal(calls(), '', 'во время эфира на Диск ничего не отправляется');
  }

  // 5. Закачка испорчена — копии под настоящим именем нет, отметки нет.
  {
    const t = place('corrupt');
    connect(t.store);
    const c = run('drive-backup.sh', [], {...t.over, FAKE_CORRUPT: '1'});
    assert.notEqual(c.code, 0, 'испорченная закачка не должна считаться копией:\n' + c.out);
    assert.match(c.out, /Копия на Диске не совпала с отправленной \(MD5 [a-f0-9]{32} вместо [a-f0-9]{32}\) — удалена/);
    assert.deepEqual(readdirSync(t.drive), [], 'испорченная закачка должна быть удалена с Диска');
    assert.ok(!existsSync(path.join(t.ops, 'offsite-backup.json')), 'испорченная копия отмечена как ушедшая');
  }

  // 6. Google не принимает ключ — падение со словами rclone, без отметки.
  {
    const t = place('auth');
    connect(t.store);
    const a = run('drive-backup.sh', [], {...t.over, FAKE_AUTH_FAIL: '1'});
    assert.notEqual(a.code, 0);
    assert.match(a.out, /invalid_grant/, 'причина отказа Google не дошла до журнала:\n' + a.out);
    assert.ok(!existsSync(path.join(t.ops, 'offsite-backup.json')));
  }

  // 7. Без root — отказ.
  assert.match(run('drive-backup.sh', [], s.over, {uid: 1000}).out, /Run as root/);

  // 8. Подключение: четыре строки в base64, как их шлёт Windows PowerShell 5.1 —
  // с CRLF и меткой BOM в начале.
  const token = {access_token: 'ya29.test', token_type: 'Bearer', refresh_token: '1//refresh', expiry: '2026-12-13T10:00:00Z', extra: 'x\n[evil]\ntype = local'};
  const ID = '123456789-abcdefghij.apps.googleusercontent.com', SECRET = 'GOCSPX-test_Secret-1';
  const payload = (p = PASS, t = token, id = ID, secret = SECRET) =>
    '﻿' + [b64(p), b64(typeof t === 'string' ? t : JSON.stringify(t)), b64(id), b64(secret)].join('\r\n') + '\r\n';
  {
    const t = place('setup');
    const u = run('drive-setup.sh', [], t.over, {input: payload()});
    assert.equal(u.code, 0, 'подключение не удалось:\n' + u.out);
    assert.match(u.out, /Google Диск подключён\. Отправляю первую копию/);
    assert.match(u.out, /ушла на Google Диск/, 'после подключения первая копия должна уйти сразу:\n' + u.out);
    const conf = readFileSync(path.join(t.store, 'rclone.conf'), 'utf8');
    assert.equal(conf, `[gdrive]\ntype = drive\nclient_id = ${ID}\nclient_secret = ${SECRET}\nscope = drive.file\n` +
      'token = {"access_token":"ya29.test","token_type":"Bearer","refresh_token":"1//refresh","expiry":"2026-12-13T10:00:00Z"}\n',
      'в настройках rclone должно быть ровно это: свой ключ приложения, узкий доступ, ключ Google без лишних полей');
    assert.equal(readFileSync(path.join(t.store, 'backup-passphrase'), 'utf8'), PASS, 'пароль копии сохранён не байт в байт');
    for (const f of ['rclone.conf', 'backup-passphrase'])
      assert.equal(statSync(path.join(t.store, f)).mode & 0o777, 0o600, f + ' должен быть доступен только root');
    assert.equal(statSync(t.store).mode & 0o777, 0o700, 'папка с ключом — только для root');
    const sent = readdirSync(t.drive).find((n) => n.endsWith('.tar.gz.enc'));
    assert.ok(sent, 'первая копия не легла на Диск');
    open(path.join(t.drive, sent)); // открывается тем же паролем, что ввёл владелец

    // Отказы — с причиной, и прежние настройки не трогаются.
    const before = readFileSync(path.join(t.store, 'rclone.conf'), 'utf8');
    const refuse = (input, over, pattern, why) => {
      const x = run('drive-setup.sh', [], {...t.over, ...over}, {input});
      assert.notEqual(x.code, 0, why + ': подключение не должно было пройти');
      assert.match(x.out, pattern, why + ': причина не названа:\n' + x.out);
      assert.equal(readFileSync(path.join(t.store, 'rclone.conf'), 'utf8'), before, why + ': прежние настройки испорчены');
    };
    refuse(payload(PASS, {access_token: 'a', token_type: 'Bearer'}), {}, /нет refresh_token/, 'ключ без refresh_token');
    refuse(payload(PASS, 'не json'), {}, /не JSON/, 'испорченный ключ');
    refuse(payload('короткий'), {}, /короче 12 знаков/, 'короткий пароль');
    refuse(payload(PASS, token, 'evil.example.com'), {}, /Client ID не похож/, 'чужой Client ID');
    refuse(payload(PASS, token, ID, 'x y\nz'), {}, /Client secret не похож/, 'испорченный Client secret');
    refuse(payload().split('\r\n').slice(0, 2).join('\r\n'), {}, /Ожидаются четыре строки/, 'неполная передача');
    refuse(payload(), {FAKE_AUTH_FAIL: '1'}, /Google не принял ключ — настройки не изменены/, 'Google отказал');

    // Отключение.
    const d = run('drive-setup.sh', ['--disconnect'], t.over);
    assert.equal(d.code, 0);
    assert.match(d.out, /Google Диск отключён/);
    assert.ok(!existsSync(path.join(t.store, 'rclone.conf')) && !existsSync(path.join(t.store, 'backup-passphrase')), 'после отключения ключ и пароль остались на сервере');
    assert.ok(existsSync(path.join(t.drive, sent)), 'отключение не должно трогать копии на Диске');
  }
} finally {
  rmSync(work, {recursive: true, force: true});
}
console.log('PASS: ночная копия на Google Диск — уходит самая свежая проверенная, зашифрованная и сверенная; место освобождается с самых старых, чужое не трогается; эфир, отказ Google и испорченная закачка не дают ложной отметки; подключение проверяет ключ до замены и ничего лишнего не сохраняет');
