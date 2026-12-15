#!/usr/bin/env node
/**
 * Одноразовая выгрузка ключа подписи (tools/dev/export-signing-key.sh,
 * 15 декабря). Ошибка здесь стоит дорого в обе стороны: ключ уходит открытым
 * или с паролем, который его не открывает, — либо владелец думает, что копия
 * есть, а её нет.
 *
 * Ключ — настоящий, но пробный (keytool), Telegram — местный сервер.
 * Проверяется: в Telegram уходит только зашифрованный файл; он открывается
 * паролем от бэкапов тем же способом, что и копии сервера (openssl, как у
 * TrueThrills-Restore.ps1); внутри — ключ, его пароль, который его открывает,
 * и отпечаток; без нужного пароля, с неверным паролем ключа или с коротким
 * паролем от бэкапов ничего не отправляется; секреты не печатаются.
 */
import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const work = mkdtempSync(path.join(tmpdir(), 'tt-signkey-'));
const KS_PASS = 'пробный-пароль-ключа-42';
const PASSPHRASE = 'пароль от бэкапов 2026';
const TOKEN = '1234567890:AAH' + 'x'.repeat(32);

const jks = path.join(work, 'test.jks');
execFileSync('keytool', ['-genkeypair', '-keystore', jks, '-storetype', 'JKS', '-alias', 'truethrills', '-keyalg', 'RSA',
  '-keysize', '2048', '-validity', '30', '-dname', 'CN=True Thrills test', '-storepass', KS_PASS, '-keypass', KS_PASS], {stdio: 'ignore'});
const KS_B64 = readFileSync(jks).toString('base64');
const fingerprint = execFileSync('keytool', ['-list', '-v', '-keystore', jks, '-storepass', KS_PASS, '-alias', 'truethrills'],
  {encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore']}).match(/SHA256:\s*(\S+)/)[1];

// Подставной Telegram: запоминает запросы целиком.
const requests = [];
let reply = {ok: true, result: {}};
const telegram = createServer((req, res) => {
  const chunks = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', () => { requests.push({url: req.url, body: Buffer.concat(chunks)}); res.end(JSON.stringify(reply)); });
});
await new Promise((done) => telegram.listen(0, '127.0.0.1', done));
const api = `http://127.0.0.1:${telegram.address().port}`;

function run(over = {}) {
  return new Promise((done) => {
    const env = {...process.env, TELEGRAM_API: api, EXPORT_DATE: '2026-12-15', ANDROID_KEYSTORE_BASE64: KS_B64,
      ANDROID_KEYSTORE_PASSWORD: KS_PASS, BACKUP_PASSPHRASE: PASSPHRASE, TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: '410699665', ...over};
    for (const [k, v] of Object.entries(env)) if (v === undefined) delete env[k];
    const child = spawn('bash', [path.join(root, 'tools/dev/export-signing-key.sh')], {env});
    let out = '';
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => done({code, out}));
  });
}
// Достать файл из multipart-запроса.
function document(body) {
  const text = body.toString('latin1');
  const head = text.indexOf('filename="');
  assert.ok(head > 0, 'в Telegram ушёл запрос без файла');
  const name = text.slice(head + 10, text.indexOf('"', head + 10));
  const start = text.indexOf('\r\n\r\n', head) + 4;
  const end = text.indexOf('\r\n--', start);
  return {name, bytes: body.subarray(start, end), text};
}
const noSecrets = (out, why) => {
  for (const [label, secret] of [['пароль ключа', KS_PASS], ['пароль от бэкапов', PASSPHRASE], ['токен бота', TOKEN], ['ключ', KS_B64.slice(0, 40)]])
    assert.ok(!out.includes(secret), why + ': в выводе ' + label);
};

try {
  // 1. Обычная выгрузка.
  let r = await run();
  assert.equal(r.code, 0, 'выгрузка упала:\n' + r.out);
  assert.equal(requests.length, 1, 'в Telegram должен уйти ровно один запрос');
  assert.equal(requests[0].url, `/bot${TOKEN}/sendDocument`, 'файл ушёл не тем методом Telegram');
  const doc = document(requests[0].body);
  assert.equal(doc.name, 'TrueThrills-signing-key-2026-12-15.tar.gz.enc');
  assert.match(doc.text, /name="chat_id"\r\n\r\n410699665\r\n/, 'файл ушёл не в чат владельца');
  assert.ok(doc.bytes.subarray(0, 8).equals(Buffer.from('Salted__')), 'в Telegram ушёл не зашифрованный openssl файл');
  assert.ok(!doc.bytes.includes(readFileSync(jks).subarray(0, 64)) && !requests[0].body.toString('utf8').includes(KS_PASS),
    'в запросе к Telegram виден ключ или его пароль открытым текстом');
  noSecrets(r.out, 'обычная выгрузка');
  assert.match(r.out, new RegExp(`Отправлено в Telegram: ${doc.name}, \\d+ байт, SHA-256 [a-f0-9]{64}\\.`), 'итог не назван:\n' + r.out);
  assert.ok(r.out.includes(fingerprint), 'в итоге нет отпечатка сертификата');

  // Открывается паролем от бэкапов — тем же способом, что копии сервера.
  const enc = path.join(work, doc.name);
  writeFileSync(enc, doc.bytes);
  const tgz = path.join(work, 'opened.tar.gz');
  try {
    execFileSync('openssl', ['enc', '-d', '-aes-256-cbc', '-pbkdf2', '-iter', '200000', '-md', 'sha256', '-in', enc, '-out', tgz,
      '-pass', 'pass:' + PASSPHRASE], {stdio: 'pipe'});
  } catch (e) {
    assert.fail('файл не открывается паролем от бэкапов так, как его открывает TrueThrills-Restore: ' + String(e.stderr).split('\n')[0]);
  }
  assert.throws(() => execFileSync('openssl', ['enc', '-d', '-aes-256-cbc', '-pbkdf2', '-iter', '200000', '-md', 'sha256', '-in', enc,
    '-out', path.join(work, 'x'), '-pass', 'pass:чужой пароль'], {stdio: 'pipe'}), undefined, 'файл открылся чужим паролем');
  const out = path.join(work, 'out');
  execFileSync('mkdir', ['-p', out]);
  execFileSync('tar', ['-xzf', tgz, '-C', out]);
  assert.deepEqual(execFileSync('ls', [out], {encoding: 'utf8'}).trim().split('\n').sort(),
    ['README.txt', 'keystore-password.txt', 'truethrills-release.jks'], 'в архиве не те файлы');
  assert.ok(readFileSync(path.join(out, 'truethrills-release.jks')).equals(readFileSync(jks)), 'в архиве не тот файл ключа');
  const pass = readFileSync(path.join(out, 'keystore-password.txt'), 'utf8').replace(/\r?\n$/, '');
  assert.equal(pass, KS_PASS, 'в архиве не тот пароль ключа');
  execFileSync('keytool', ['-list', '-keystore', path.join(out, 'truethrills-release.jks'), '-storepass', pass, '-alias', 'truethrills'], {stdio: 'ignore'});
  const readme = readFileSync(path.join(out, 'README.txt'), 'utf8');
  assert.ok(readme.includes(fingerprint) && readme.includes('alias): truethrills'), 'в README нет отпечатка или имени ключа');

  // 1б. Пароль вставлен в GitHub с переводом строки — файл всё равно
  // открывается паролем, который владелец знает.
  requests.length = 0;
  r = await run({BACKUP_PASSPHRASE: PASSPHRASE + '\r\n', TELEGRAM_CHAT_ID: '410699665\n'});
  assert.equal(r.code, 0, 'выгрузка с переводом строки в конце секрета упала:\n' + r.out);
  writeFileSync(enc, document(requests[0].body).bytes);
  try {
    execFileSync('openssl', ['enc', '-d', '-aes-256-cbc', '-pbkdf2', '-iter', '200000', '-md', 'sha256', '-in', enc, '-out', tgz,
      '-pass', 'pass:' + PASSPHRASE], {stdio: 'pipe'});
  } catch {
    assert.fail('перевод строки в конце пароля в GitHub попал в шифрование: файл не открывается паролем владельца');
  }

  // 2. Отказы: ничего не уходит, причина названа, секреты не печатаются.
  const refuse = async (over, pattern, why) => {
    requests.length = 0;
    const x = await run(over);
    assert.notEqual(x.code, 0, why + ': выгрузка не должна была пройти');
    assert.match(x.out, pattern, why + ': причина не названа:\n' + x.out);
    assert.equal(requests.length, 0, why + ': в Telegram всё равно что-то ушло');
    noSecrets(x.out, why);
  };
  await refuse({ANDROID_KEYSTORE_PASSWORD: 'неверный-пароль-1'}, /не открывается паролем ANDROID_KEYSTORE_PASSWORD/, 'неверный пароль ключа');
  await refuse({BACKUP_PASSPHRASE: 'короткий'}, /короче 12 знаков/, 'короткий пароль от бэкапов');
  await refuse({BACKUP_PASSPHRASE: undefined, TELEGRAM_CHAT_ID: undefined}, /Не заданы секреты: BACKUP_PASSPHRASE TELEGRAM_CHAT_ID/, 'нет секретов');
  await refuse({TELEGRAM_CHAT_ID: '@channel'}, /не номер чата/, 'чужой адрес чата');
  await refuse({ANDROID_KEYSTORE_BASE64: 'это не ключ'}, /не раскодировался|не открывается паролем/, 'испорченный ключ');

  // 3. Telegram отказал — выгрузка не считается сделанной.
  reply = {ok: false, description: 'Bad Request: chat not found'};
  requests.length = 0;
  r = await run();
  assert.notEqual(r.code, 0, 'отказ Telegram не должен выглядеть успехом');
  assert.match(r.out, /Telegram отказал: Bad Request: chat not found/);
  assert.doesNotMatch(r.out, /Отправлено в Telegram/);
  noSecrets(r.out, 'отказ Telegram');
} finally {
  telegram.close();
  rmSync(work, {recursive: true, force: true});
}
console.log('PASS: ключ подписи уходит в Telegram только зашифрованным паролем от бэкапов, открывается как копии сервера, внутри ключ, рабочий пароль и отпечаток; при неверном пароле ключа, коротком пароле, без секретов и при отказе Telegram ничего не считается отправленным; секреты не печатаются');
