#!/usr/bin/env node
/**
 * Копия, уезжающая с сервера, должна быть зашифрована — и открываться.
 *
 * В архиве лежат .env, приватные ключи push-подписок и персональные данные
 * подписчиков. За пределами сервера он обязан быть закрыт. Но копия, которую
 * нельзя открыть без доустановки программ, — это не копия, а ловушка,
 * поэтому формат проверяется на открываемость средствами, которые есть в
 * Windows сами по себе: PBKDF2 и AES из .NET, без openssl и 7-Zip.
 *
 * Здесь проверяется ровно это: реальный openssl шифрует файл, а расшифровка
 * идёт независимой реализацией — тем же способом, каким это делает
 * tools/windows/TrueThrills-Restore.ps1. Сам PowerShell отсюда запустить нельзя,
 * поэтому дополнительно сверяются параметры: разойдись они хоть в одном
 * числе — восстановление не сработает, а узнать об этом хочется здесь.
 */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';

const root = path.resolve(import.meta.dirname, '..','..');
const read = (f) => readFileSync(path.join(root, f), 'utf8');

const shell = read('server/export-backup.sh');
const restore = read('tools/windows/TrueThrills-Restore.ps1');

// Без пароля копия уезжает открытой — этого быть не должно, но и молча
// шифровать нечем: пароль приходит снаружи. Проверяем, что путь с паролем
// существует и что имя файла отличается, иначе открытую копию можно принять
// за закрытую.
assert.match(shell, /BACKUP_PASSPHRASE/, 'экспорт не умеет шифровать');
assert.match(shell, /name=backup\.tar\.gz\.enc/, 'зашифрованная копия должна называться иначе, чем открытая');
assert.match(shell, /rm -f -- "\$folder\/backup\.tar\.gz"/, 'открытая копия обязана удаляться после шифрования');

// Параметры должны совпадать в обоих концах. Расхождение здесь означает
// нерасшифровываемую копию, и узнать об этом при восстановлении — поздно.
const ITER = 200000;
assert.match(shell, new RegExp('-iter ' + ITER + '\\b'), 'число итераций в экспорте изменилось');
assert.match(shell, /-aes-256-cbc/, 'алгоритм в экспорте изменился');
assert.match(shell, /-md sha256/, 'хэш KDF в экспорте изменён');
assert.match(restore, new RegExp('\\b' + ITER + ',', ), 'число итераций в восстановлении разошлось с экспортом');
assert.match(restore, /HashAlgorithmName\]::SHA256/, 'хэш KDF в восстановлении разошёлся с экспортом');
assert.match(restore, /KeySize=256/, 'длина ключа в восстановлении разошлась с экспортом');
assert.match(restore, /GetBytes\(48\)/, 'из пароля нужно 48 байт: 32 на ключ и 16 на вектор');
assert.match(restore, /Salted__/, 'восстановление должно узнавать формат openssl');

// Настоящий круг: openssl шифрует — независимая реализация открывает.
const dir = mkdtempSync(path.join(tmpdir(), 'tt-backup-'));
try {
 const secret = 'данные канала: .env, ключи push, подписчики';
 const pass = 'пароль от копии — длинный и с пробелами';
 writeFileSync(path.join(dir, 'plain'), secret);
 execFileSync('openssl', ['enc', '-aes-256-cbc', '-pbkdf2', '-iter', String(ITER), '-md', 'sha256', '-salt',
  '-in', path.join(dir, 'plain'), '-out', path.join(dir, 'cipher'), '-pass', 'stdin'], {input: pass});

 const blob = readFileSync(path.join(dir, 'cipher'));
 assert.equal(blob.subarray(0, 8).toString('latin1'), 'Salted__', 'openssl выдал не тот формат');
 assert.equal(blob.includes(Buffer.from(secret)), false, 'содержимое осталось читаемым в зашифрованном файле');

 const keyIv = crypto.pbkdf2Sync(Buffer.from(pass, 'utf8'), blob.subarray(8, 16), ITER, 48, 'sha256');
 const decipher = crypto.createDecipheriv('aes-256-cbc', keyIv.subarray(0, 32), keyIv.subarray(32, 48));
 const opened = Buffer.concat([decipher.update(blob.subarray(16)), decipher.final()]).toString();
 assert.equal(opened, secret, 'копия не открывается тем способом, которым её будет открывать Windows');

 // Неверный пароль обязан отказать, а не отдать содержимое копии.
 //
 // Раньше здесь стояло «обязан бросить исключение», и проверка падала примерно
 // раз на двести прогонов на исправном коде. Причина не в коде: у AES-CBC
 // неверный ключ даёт случайные байты, а исключение бросает только разбор
 // дополнения в конце. Случайные байты изредка складываются в допустимое
 // дополнение — примерно в одном случае из двухсот пятидесяти, — и разбор
 // проходит. Требовать исключения нельзя.
 //
 // Требовать нужно того, что верно всегда: неверным паролём копию не открыть.
 let leaked = null;
 try {
  const wrong = crypto.pbkdf2Sync(Buffer.from('не тот пароль', 'utf8'), blob.subarray(8, 16), ITER, 48, 'sha256');
  const bad = crypto.createDecipheriv('aes-256-cbc', wrong.subarray(0, 32), wrong.subarray(32, 48));
  leaked = Buffer.concat([bad.update(blob.subarray(16)), bad.final()]).toString();
 } catch {
  leaked = null;                       // отказал — это тоже верный ответ
 }
 assert.notEqual(leaked, secret, 'неверный пароль открыл копию');
} finally {
 rmSync(dir, {recursive: true, force: true});
}

/**
 * Пароль доезжает до сервера тем же, каким его ввёл владелец.
 *
 * Так было: пароль шёл в ssh как есть. Windows PowerShell 5.1 перекодирует
 * строку, которую передаёт родной программе, дописывает CRLF, а с кодировкой
 * UTF-8 ещё и метку BOM впереди. Копия шифровалась паролем с лишними байтами,
 * и владелец не мог открыть её своим — хотя вводил без ошибки.
 *
 * Сам PowerShell здесь не запустить, поэтому на вход серверной команды
 * подаётся ровно то, что он выдаёт в каждом из трёх случаев, а команда берётся
 * из tools/windows/TrueThrills-Server.ps1 как есть и выполняется настоящим sh.
 * Вместо выгрузки рядом лежит подставной server/export-backup.sh, который
 * печатает полученный пароль.
 */
{
 const script = read('tools/windows/TrueThrills-Server.ps1');
 const call = script.split('\n').find((l) => /\$Encoded\s*\|\s*&\s+ssh\b/.test(l));
 assert.ok(call, 'выгрузка с паролем больше не передаёт его в ssh через $Encoded');
 // Строка в одинарных кавычках PowerShell: '' внутри — это одна '.
 const remote = call.match(/\$Server\s+'((?:[^']|'')*)'/)[1].replace(/''/g, "'");
 const inner = remote.match(/sudo sh -c '([^']*)'$/);
 assert.ok(inner, "команда на сервере больше не вида «sudo sh -c '…'»: " + remote);
 assert.match(inner[1], /bash server\/export-backup\.sh/, 'команда на сервере больше не запускает server/export-backup.sh');

 const stage = mkdtempSync(path.join(tmpdir(), 'tt-pass-'));
 try {
  execFileSync('mkdir', ['-p', path.join(stage, 'server')]);
  writeFileSync(path.join(stage, 'server/export-backup.sh'), 'printf %s "$BACKUP_PASSPHRASE"\n');
  const pass = 'Пароль копии — с пробелами, $(echo x) `id` \'кавычки\' "и" \\ обратной чертой';
  const encoded = Buffer.from(pass, 'utf8').toString('base64');     // [Convert]::ToBase64String(UTF8.GetBytes)
  const BOM = Buffer.from([0xef, 0xbb, 0xbf]);
  const arrivals = {
   'Windows PowerShell 5.1 (ASCII, дописывает CRLF)': Buffer.from(encoded + '\r\n', 'ascii'),
   'Windows PowerShell 5.1 с UTF-8 (метка BOM и CRLF)': Buffer.concat([BOM, Buffer.from(encoded + '\r\n')]),
   'PowerShell 7 (без метки, LF)': Buffer.from(encoded + '\n'),
  };
  for (const [how, input] of Object.entries(arrivals)) {
   const got = execFileSync('sh', ['-c', inner[1]], {cwd: stage, input}).toString('utf8');
   assert.equal(got, pass, how + ': пароль доехал до сервера другим — копию нельзя будет открыть паролем владельца');
  }
 } finally {
  rmSync(stage, {recursive: true, force: true});
 }
}

console.log('PASS: копия шифруется при выгрузке и открывается средствами, которые есть в Windows сами по себе; параметры обоих концов сходятся; пароль доезжает до сервера байт в байт при любом поведении PowerShell');
