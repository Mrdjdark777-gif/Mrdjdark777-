#!/usr/bin/env node
/**
 * Скрипты для Windows обязаны начинаться с метки UTF-8 (BOM).
 *
 * Почему это не придирка к оформлению. Windows PowerShell 5.1 — тот, что стоит
 * в системе у владельца, — читает файл .ps1 без метки не как UTF-8, а в
 * однобайтовой кодировке системы. На русской Windows это cp1251. Каждая буква
 * кириллицы занимает в UTF-8 два байта, и при таком чтении они превращаются в
 * пару чужих знаков.
 *
 * Дальше начинается настоящая беда. Тире «—» в UTF-8 — это байты E2 80 94, а
 * байт 94 в cp1251 — правая типографская кавычка. PowerShell считает такую
 * кавычку настоящей границей строки: одно тире в комментарии открывает строку,
 * которая нигде не закрывается, и весь файл перестаёт разбираться. Владелец
 * получил ровно это: «В строке отсутствует завершающий символ», «Отсутствует
 * закрывающий знак "}"» — и обновление не запустилось вовсе.
 *
 * Метка в начале файла снимает вопрос: по ней PowerShell читает файл как UTF-8
 * и кириллица доезжает целой.
 *
 * Проверяются только .ps1. В .cmd метку ставить нельзя: cmd.exe печатает её
 * как мусор перед первой командой, и там кириллица живёт только в строках rem,
 * где искажение ничего не ломает.
 */
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..','..');
const folder = path.join(root, 'tools', 'windows');
const BOM = Buffer.from([0xef, 0xbb, 0xbf]);

// Байты, которые в cp1251 становятся типографскими кавычками. Именно они
// ломают разбор: PowerShell принимает их за границу строки.
const QUOTES = new Map([[0x91, '‘'], [0x92, '’'], [0x93, '“'], [0x94, '”']]);

const files = readdirSync(folder).filter((f) => f.endsWith('.ps1')).sort();
assert.ok(files.length, 'в tools/windows/ не осталось ни одного .ps1 — проверять нечего');

let checked = 0;
for (const name of files) {
 const bytes = readFileSync(path.join(folder, name));
 const ascii = bytes.every((b) => b < 0x80);
 if (ascii) continue;                      // латиница читается одинаково в любой кодировке
 checked += 1;

 assert.ok(bytes.subarray(0, 3).equals(BOM),
  'tools/windows/' + name + ' без метки UTF-8: Windows PowerShell прочитает его в cp1251 и кириллица развалится');

 // И называем опасность поимённо: без метки вот эти байты станут кавычками.
 const found = [...new Set([...bytes.subarray(3)].filter((b) => QUOTES.has(b)))];
 if (found.length) {
  assert.ok(bytes.subarray(0, 3).equals(BOM),
   'tools/windows/' + name + ' содержит байты ' + found.map((b) => '0x' + b.toString(16)).join(', ') +
   ' — без метки они станут кавычками ' + found.map((b) => QUOTES.get(b)).join(' ') + ' и файл не разберётся');
 }
}

assert.ok(checked, 'ни в одном .ps1 нет кириллицы — проверка ничего не сторожит');

/**
 * Вызов родной программы обязан быть прикрыт от её же потока ошибок.
 *
 * ssh, scp и git пишут туда обычный ход работы: «From https://github.com/…»,
 * строку передачи файла. Когда поток ошибок перенаправлен — а обновление так и
 * делает, чтобы вести журнал, — PowerShell 5.1 превращает такую строку в
 * ошибку NativeCommandError, и при $ErrorActionPreference='Stop' обрывает
 * работу на первой же. Обновление у владельца падало ровно здесь, хотя сервер
 * отвечал нормально.
 *
 * Прикрытие — одна и та же пара строк вокруг вызова: снять 'Stop' и вернуть
 * его обратно в finally. Судим о родной программе по $LASTEXITCODE. Здесь
 * проверяется, что ни один вызов не остался голым.
 */
const NATIVE = /(^|[^\w])&\s+(ssh|scp)\b/;
let guarded = 0;
for (const name of files) {
 const lines = readFileSync(path.join(folder, name), 'utf8').split(/\r?\n/);
 lines.forEach((line, at) => {
  if (!NATIVE.test(line)) return;
  if (line.trimStart().startsWith('#')) return;        // в комментарии вызова нет
  guarded += 1;
  const where = 'tools/windows/' + name + ':' + (at + 1);
  assert.match(line, /try\s*\{.*\}\s*finally\s*\{\s*\$ErrorActionPreference\s*=\s*\$Was\s*\}/,
   where + ' — вызов родной программы не в try/finally: её поток ошибок оборвёт обновление');
  const before = lines[at - 1] ?? '';
  assert.match(before, /\$ErrorActionPreference\s*=\s*'Continue'/,
   where + " — перед вызовом родной программы не снят 'Stop': строка из её потока ошибок станет остановкой");
 });
}
// Вызовов ровно три: ssh в Invoke-Remote, ssh с паролем для копии и scp,
// которым копия скачивается. Четвёртым был scp, увозивший скрипты
// обслуживания с компьютера владельца, — его больше нет: сервер берёт их из
// своего же кода, и папка на компьютере на обновление не влияет.
assert.ok(guarded >= 3, 'вызовов ssh и scp нашлось всего ' + guarded + ' — проверка смотрит не туда');

// Ответ сервера приходит по-русски и в UTF-8. Консоль Windows читает вывод
// чужих программ в кодировке системы, и без переключения русские строки
// обновления доходят до владельца набором знаков — предупреждения он не
// прочитает, а они для него и написаны.
assert.match(readFileSync(path.join(folder, 'TrueThrills-Obnovit.ps1'), 'utf8'),
 /\[Console\]::OutputEncoding\s*=\s*\[Text\.Encoding\]::UTF8/,
 'обновление не переключает вывод консоли на UTF-8: ответы сервера дойдут кашей');

/**
 * Из вывода обновления прячутся только чужие объявления, и ничего больше.
 *
 * Владелец видел красную стену при каждом обновлении и каждый раз спрашивал,
 * что сломалось. Почти всё там — «npm warn deprecated» про пакеты внутри наших
 * зависимостей, сделать с ними нечего. Их мы убрали из вывода.
 *
 * Но прятать вывод опасно: один широкий фильтр — и неудачная установка пройдёт
 * незаметно. Поэтому здесь записано, что фильтр узкий, и что код возврата
 * установки не теряется.
 */
{
 const update = readFileSync(path.join(root, 'server/update-safe.sh'), 'utf8');
 // С 13 декабря зависимости ставит server/install-deps.sh (без чужих
 // установочных скриптов); обновление вызывает его, а фильтр живёт там.
 assert.match(update, /^bash server\/install-deps\.sh$/m, 'в обновлении больше нет установки зависимостей');
 const deps = readFileSync(path.join(root, 'server/install-deps.sh'), 'utf8');
 const line = deps.split('\n').find((l) => l.trim().startsWith('npm ci'));
 assert.ok(line, 'в server/install-deps.sh больше нет установки зависимостей');
 const rebuild = deps.split('\n').find((l) => l.trim().startsWith('npm rebuild')) ?? '';
 assert.ok(!/\|/.test(rebuild) && !/--silent|--quiet|--loglevel|2>/.test(rebuild),
  'сборка нужных пакетов идёт через канал или с заглушенным выводом — её сбой станет незаметным: ' + rebuild.trim());
 assert.match(deps, /^set -euo pipefail$/m, 'server/install-deps.sh без set -euo pipefail: сбой установки не остановит обновление');
 const filters = line.match(/grep -v '([^']*)'/g) || [];
 assert.equal(filters.length, 1, 'у установки зависимостей не один фильтр вывода, а ' + filters.length);
 assert.match(line, /grep -v '\^npm warn deprecated '/,
  'фильтр вывода установки шире, чем чужие объявления, — так можно спрятать настоящую ошибку: ' + line.trim());
 assert.ok(!/\|\s*grep/.test(line) && !/\|\|\s*true/.test(line),
  'установка идёт через канал или гасит код возврата — неудачная установка станет незаметной: ' + line.trim());
 assert.ok(!/--silent|--quiet|--loglevel/.test(line),
  'установке зажали весь вывод целиком, а не только чужие объявления: ' + line.trim());

 // Проверка здоровья: сообщения неудачных попыток придерживаются, но если не
 // ответила ни одна — показываются целиком, иначе обновление молча соврёт.
 assert.ok(!/curl[^\n]*--show-error/.test(update),
  'curl снова печатает сообщение каждой неудачной попытки — владелец читает его как поломку');
 assert.match(update, /Служба не ответила на проверку здоровья/,
  'при настоящем молчании службы обновление обязано сказать об этом словами');

 // git пишет ход скачивания в поток ошибок. PowerShell у владельца показывал
 // каждую такую строку красным блоком при каждом обновлении. Вывод скачивания
 // идёт в обычный поток, а сбой git ловится кодом выхода (set -e), а не
 // фильтром: глушить его нельзя.
 const fetch = update.split('\n').find((l) => /^\s*git fetch\b/.test(l));
 assert.ok(fetch, 'в обновлении больше нет скачивания кода');
 assert.match(fetch, /2>&1\s*$/, 'git fetch снова пишет ход скачивания в поток ошибок — у владельца это красный блок при каждом обновлении: ' + fetch.trim());
 assert.ok(!/--quiet|-q\b|\|\||\|/.test(fetch), 'скачиванию заглушили вывод или код возврата: ' + fetch.trim());
 assert.match(update, /^set -euo pipefail/m, 'без set -e сбой скачивания пройдёт незаметно');
}

/**
 * Скрипты обслуживания не едут на сервер с компьютера владельца.
 *
 * Так было: scp увозил update-safe.sh и два помощника из папки рядом с
 * TrueThrills-Server.ps1. У владельца эта папка — распакованный архив, а не
 * рабочая копия: обновлять её нечем, и она отстала. Сервер получал старый
 * скрипт обслуживания при каждом обновлении, и правки в нём до сервера не
 * доезжали вовсе. Владелец дважды показывал на красные строки, которые я
 * дважды «починил» в файле, который туда не попадал.
 *
 * Источник теперь один — код на самом сервере. Здесь записано, что он один и
 * остался, иначе следующая правка вернёт ту же тихую беду.
 */
{
 const server = readFileSync(path.join(folder, 'TrueThrills-Server.ps1'), 'utf8');
 const from = server.indexOf("if($Action -eq 'Update')");
 assert.ok(from > 0, 'в TrueThrills-Server.ps1 больше нет ветки обновления');
 const rest = server.slice(from);
 const block = rest.slice(0, rest.indexOf('\n exit'));
 assert.ok(block.length > 200, 'ветка обновления прочиталась пустой — проверка смотрит не туда');
 // Пояснения в счёт не идут: там это слово стоит как раз в рассказе о том,
 // почему так больше не делается.
 const code = block.split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');

 assert.ok(!/\bscp\b/.test(code),
  'обновление снова увозит файлы обслуживания с компьютера владельца: его папка отстаёт, и правки в этих скриптах до сервера не доходят');
 assert.ok(!/\$PSScriptRoot/.test(code),
  'обновление снова берёт файлы обслуживания из папки рядом со скриптом, а не из кода на сервере');
 for (const name of ['update-safe.sh', 'backup-data.mjs', 'verify-backup.mjs'])
  assert.ok(code.includes('/opt/truethrills/scripts/' + name),
   'обновление не берёт ' + name + ' из кода на сервере');

 // Но запускается всё равно не прямо из scripts: обновление само переписывает
 // этот каталог через git merge, а bash дочитывает исполняемый файл с диска по
 // ходу работы. Файл не должен меняться у себя под ногами.
 assert.match(code, /bash \.update-staging\/update-safe\.sh/,
  'обновление запускает скрипт прямо из каталога, который само же переписывает по ходу работы');
}

/**
 * Командные файлы Windows — только с концами строк CRLF.
 *
 * cmd.exe читает .cmd кусками и с одними LF после chcp 65001 теряет границы
 * строк с кириллицей: обрывок слова уходит на выполнение как команда. У
 * владельца выгрузка копии вместо работы печатала «'Копия' is not
 * recognized…». Файлы хранятся в git байт в байт (.gitattributes: -text),
 * поэтому сторожим сами байты, а заодно и правило в .gitattributes: без него
 * git на чужой машине вправе перекодировать концы строк при выгрузке.
 */
let commands = 0;
for (const dir of ['tools/windows', 'scripts']) {
 for (const name of readdirSync(path.join(root, dir)).filter((f) => /\.(cmd|bat)$/i.test(f)).sort()) {
  commands += 1;
  const where = dir + '/' + name;
  const bytes = readFileSync(path.join(root, dir, name));
  assert.ok(!bytes.subarray(0, 3).equals(BOM),
   where + ' начинается с метки UTF-8: cmd.exe напечатает её мусором перед первой командой');
  const bare = [];
  bytes.forEach((b, at) => { if (b === 0x0a && bytes[at - 1] !== 0x0d) bare.push(at); });
  const line = (at) => bytes.subarray(0, at).toString('latin1').split('\n').length;
  assert.equal(bare.length, 0,
   where + ' — строки с одним LF без CR (строка ' + (bare.length ? line(bare[0]) : 0) +
   '): cmd.exe разорвёт кириллицу и выполнит обрывки слов как команды');
  // Кириллица в окне cmd читаема только в кодовой странице UTF-8: без
  // «chcp 65001» до первой русской строки окно покажет кракозябры (14 декабря).
  const text = bytes.toString('utf8');
  const firstCyrillic = text.search(/[\u0400-\u04ff]/);
  if (firstCyrillic >= 0) {
   const chcp = text.search(/^chcp 65001\b/mi);
   assert.ok(chcp >= 0 && chcp < firstCyrillic,
    where + ' выводит русский текст, но «chcp 65001» не стоит перед ним: в окне будут кракозябры');
  }
 }
}
assert.ok(commands >= 6, 'командных файлов нашлось всего ' + commands + ' — проверка смотрит не туда');
{
 const attributes = readFileSync(path.join(root, '.gitattributes'), 'utf8').split(/\r?\n/).map((l) => l.trim());
 for (const pattern of ['*.cmd', '*.bat'])
  assert.ok(attributes.includes(pattern + ' -text'),
   '.gitattributes не держит ' + pattern + ' байт в байт (-text): git на чужой машине перекодирует CRLF в LF');
}

/**
 * Выгрузка копии с паролем: ответ сервера и сам пароль.
 *
 * Обе беды были у владельца на деле. Первая: проверка ответа знала только
 * имя открытой копии, а зашифрованная называется backup.tar.gz.enc — выгрузка
 * с паролем обрывалась на «Invalid backup response». Вторая: пароль шёл в ssh
 * как есть, а Windows PowerShell 5.1 перекодирует такую строку, дописывает CRLF
 * и при UTF-8 ставит метку BOM — копия шифровалась не тем паролем, что ввёл
 * владелец, и не открывалась. Как пароль переживает дорогу на деле, проверяет
 * tests/integration/backup-export.mjs; здесь — что скрипт идёт этой дорогой.
 */
{
 const server = readFileSync(path.join(folder, 'TrueThrills-Server.ps1'), 'utf8');
 const exporter = readFileSync(path.join(root, 'server/export-backup.sh'), 'utf8');

 // Имена, которые выдаёт экспорт, берутся из него самого, а не переписываются сюда.
 const names = [...exporter.matchAll(/^\s*name=(\S+)\s*$/gm)].map((m) => m[1]);
 assert.ok(names.includes('backup.tar.gz') && names.includes('backup.tar.gz.enc'),
  'server/export-backup.sh больше не называет копии backup.tar.gz и backup.tar.gz.enc — проверка смотрит не туда: ' + names.join(', '));
 const check = server.match(/\$Info\.path -notmatch '([^']+)'/);
 assert.ok(check, 'в TrueThrills-Server.ps1 больше нет проверки пути копии в ответе сервера');
 const pattern = new RegExp(check[1], 'i');       // -notmatch в PowerShell не различает регистр
 for (const name of names)
  assert.match('/var/tmp/TrueThrills-export-AbC12345/' + name, pattern,
   'проверка ответа сервера отбрасывает копию ' + name + ' — выгрузка оборвётся на «Invalid backup response»');
 for (const bad of ['/var/tmp/TrueThrills-export-AbC12345/backup.tar.gz.enc.sh', '/etc/TrueThrills-export-AbC12345/backup.tar.gz',
  '/var/tmp/TrueThrills-export-../backup.tar.gz'])
  assert.doesNotMatch(bad, pattern, 'проверка ответа сервера пропускает чужой путь ' + bad + ' — его удалят после скачивания');

 const from = server.indexOf('if($Pass){');
 assert.ok(from > 0, 'в TrueThrills-Server.ps1 больше нет выгрузки с паролем');
 const block = server.slice(from, server.indexOf('}else{', from)).split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
 assert.match(block, /\$Encoded\s*=\s*\[Convert\]::ToBase64String\(\[Text\.Encoding\]::UTF8\.GetBytes\(\$Pass\)\)/,
  'пароль не переводится в base64 из байт UTF-8 — восстановление (UTF8.GetBytes) его не узнает');
 const call = block.split('\n').find((l) => /&\s+ssh\b/.test(l));
 assert.ok(call, 'в выгрузке с паролем больше нет вызова ssh');
 assert.match(call, /\$Encoded\s*\|\s*&\s+ssh\b/,
  'в ssh снова уходит сам пароль, а не base64: PowerShell 5.1 перекодирует его и допишет CRLF или BOM — копию не открыть');
 assert.ok(!/\$Pass\s*\|/.test(block), 'сам пароль снова уходит в канал родной программы: ' + call.trim());
 assert.match(call, /BACKUP_PASSPHRASE=\$\(base64 -di\)/,
  'сервер не раскодирует пароль через base64 -di: CRLF и метка BOM попадут в пароль копии');
 assert.ok(!/read -r/.test(call), 'сервер снова читает пароль через read -r — он оставляет \\r от Windows в пароле');
}

/**
 * Google Диск для ночных копий (13 декабря): -Action Drive в
 * TrueThrills-Server.ps1. PowerShell отсюда не запустить, а ошибиться дорого:
 * ключ Google или пароль копии в командной строке ssh (видны в списке
 * процессов на сервере) или на экране; доступ ко всему Диску вместо файлов
 * самого приложения; копия на Диск без пароля.
 */
{
 const server = readFileSync(path.join(folder, 'TrueThrills-Server.ps1'), 'utf8');
 const at = server.indexOf("if($Action -eq 'Drive'){");
 assert.ok(at > 0, 'в TrueThrills-Server.ps1 нет действия Drive — подключать Google Диск нечем');
 const drive = server.slice(at, server.indexOf('\n exit\n}\n', server.indexOf("Write-Host 'Готово. Каждую ночь", at)));
 assert.match(server, /\[ValidateSet\([^)]*'Drive'[^)]*\)\]\[string\]\$Action/, 'действие Drive не разрешено в -Action');
 assert.match(drive, /& \$Rclone authorize drive \$ClientId \$ClientSecret --drive-scope drive\.file /,
  'доступ к Диску должен быть узким (drive.file — только файлы этого приложения) и через собственный ключ владельца');
 assert.match(drive, /try\{ \$Payload \| & ssh @SshOptions \$Server 'cd \/opt\/truethrills && sudo bash server\/drive-setup\.sh' \}/,
  'ключ Google и пароль копии должны уходить на сервер через стандартный ввод ssh, а не в командной строке');
 assert.match(drive, /\$Payload=@\(\(& \$B64 \$A\),\(& \$B64 \$Token\),\(& \$B64 \$ClientId\),\(& \$B64 \$ClientSecret\)\)/,
  'на сервер идут четыре строки в base64 в порядке, который ждёт server/drive-setup.sh: пароль, ключ, Client ID, Client secret');
 for (const line of drive.split('\n'))
  if (/Write-(Host|Output|Warning)|^\s*"/.test(line))
   assert.doesNotMatch(line, /\$(Token|ClientSecret|A|B|Payload|Out)\b/, 'секрет выводится на экран: ' + line.trim());
 assert.match(drive, /if\(-not \$A\)\{throw/, 'пустой пароль копии должен останавливать подключение');
 assert.match(drive, /if\(\$A -cne \$B\)\{throw/, 'пароль копии вводится дважды и сверяется с учётом регистра');
 assert.match(drive, /if\(\$A\.Length -lt 12\)\{throw/, 'короткий пароль копии должен останавливать подключение');
 assert.match(drive, /\$SecretSecure=Read-Host -AsSecureString 'Client secret'/, 'Client secret вводится скрыто');
 const cmd = readFileSync(path.join(folder, 'TrueThrills-GoogleDrive.cmd'), 'utf8');
 assert.match(cmd, /TrueThrills-Server\.ps1" -Action Drive\r?$/m,
  'TrueThrills-GoogleDrive.cmd должен запускать -Action Drive, а адрес и ключ брать из настроек компьютера');
 // Ручная копия тоже отмечается на сервере — после сверки, не роняя копию.
 assert.match(server, /try\{ Invoke-Remote "cd \/opt\/truethrills && sudo bash server\/offsite-mark\.sh '\$\(\$Info\.sha256\)' '\$\(\$Info\.snapshot\)'" \| Out-Null \}\s*\ncatch\{/,
  'ручная копия должна отмечаться на сервере после сверки и не ронять уже скачанную копию');
 assert.ok(server.indexOf('server/offsite-mark.sh') > server.indexOf("throw 'Checksum mismatch"), 'отметка — только после сверки SHA-256');
 assert.match(server, /\$Info\.snapshot -notmatch '\^TrueThrills-\[0-9\]\{4\}-\[0-9\]\{2\}-\[0-9\]\{2\}T\[0-9-\]\+Z\$'/,
  'имя снимка из ответа сервера идёт в команду ssh — его нужно проверять так же строго, как путь');
}

/**
 * Репозиторий открыт для всех, поэтому адреса сервера и пути к ключу SSH в нём
 * быть не должно — ни в скриптах, ни в документах (просьба владельца от 20 и 27
 * декабря). Скрипт спрашивает их один раз и хранит в профиле пользователя
 * Windows. Здесь сторожится, чтобы они не вернулись вместе с правкой.
 */
{
 const PRIVATE = [
  [/[A-Za-z0-9_.-]+@(?:\d{1,3}\.){3}\d{1,3}/, 'адрес сервера'],
  [/ssh-key-\d{4}-\d{2}-\d{2}/, 'имя файла ключа SSH'],
  [/KeyPath\s*=?\s*["']?[A-Za-z]:\\/, 'путь к ключу SSH'],
 ];
 const places = [
  ...readdirSync(folder).map((f) => path.join('tools', 'windows', f)),
  ...readdirSync(path.join(root, 'docs'), {recursive: true}).filter((f) => f.endsWith('.md')).map((f) => path.join('docs', f)),
  'README.md', 'CLAUDE.md',
 ];
 for (const place of places) readFileSync(path.join(root, place), 'utf8').split('\n').forEach((line, at) => {
  for (const [pattern, what] of PRIVATE)
   assert.doesNotMatch(line, pattern, place + ':' + (at + 1) + ' — здесь записан ' + what + ', а репозиторий открыт для всех');
 });
 const server = readFileSync(path.join(folder, 'TrueThrills-Server.ps1'), 'utf8');
 assert.match(server, /\[string\]\$Server='',/, 'у -Server снова есть значение по умолчанию: адрес сервера виден всем');
 assert.match(server, /\$SettingsFile=Join-Path \$env:APPDATA /, 'настройки сервера должны лежать в профиле Windows, а не рядом со скриптом');
}

console.log('PASS: все ' + commands + ' командных файла Windows — с концами строк CRLF и без метки, ' +
 'проверка ответа сервера принимает обе копии — открытую и зашифрованную, а пароль от копии едет на сервер в base64');
console.log('PASS: все ' + checked + ' скрипта PowerShell с кириллицей начинаются с метки UTF-8, а все ' + guarded +
 ' вызова ssh и scp прикрыты от собственного потока ошибок; из вывода обновления прячутся только чужие объявления, молчание службы по-прежнему называется словами, а скрипты обслуживания берутся из кода на сервере, а не с компьютера владельца');
