#!/usr/bin/env node
/**
 * Чужие установочные скрипты на сервере (аудит 13 декабря).
 *
 * Обновление сервера работает от root, и npm ci раньше запускал скрипты
 * установки всех 653 пакетов с полными правами. Теперь зависимости ставит
 * server/install-deps.sh: npm ci --ignore-scripts, а скрипты запускаются
 * только у пакетов, названных в нём поимённо (npm rebuild …).
 *
 * Эта проверка держит обе стороны:
 * - ни один скрипт сервера и проверок GitHub не ставит зависимости в обход
 *   install-deps.sh (голый npm ci или npm install запустил бы все скрипты);
 * - новая зависимость со своим скриптом установки не проходит молча: её нужно
 *   либо добавить в install-deps.sh (скрипт нужен для работы), либо в список
 *   ненужных ниже (с причиной). Решает человек, а не lockfile.
 */
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const read = (file) => readFileSync(path.join(root, file), 'utf8');

// Пакеты со скриптом установки, которые на сервере не нужны, — с причиной.
const NOT_NEEDED = {
  fsevents: 'только для macOS; на Linux npm его даже не ставит',
  'unrs-resolver': 'нужен линтеру, а не сборке; скрипт лишь докачивает запасной двоичный файл, когда основной не приехал',
};

const deps = read('server/install-deps.sh');
const install = deps.split('\n').filter((line) => /^\s*npm (ci|install)\b/.test(line));
assert.equal(install.length, 1, 'server/install-deps.sh должен ставить зависимости ровно одной командой npm ci');
assert.match(install[0], /--ignore-scripts\b/, 'server/install-deps.sh ставит зависимости вместе с их установочными скриптами — нужен --ignore-scripts');
const rebuild = deps.split('\n').filter((line) => /^\s*npm rebuild\b/.test(line));
assert.equal(rebuild.length, 1, 'server/install-deps.sh должен запускать скрипты одной строкой npm rebuild с поимённым списком');
const allowed = rebuild[0].trim().split(/\s+/).slice(2);
assert.ok(allowed.length && allowed.every((name) => /^[a-z0-9@/._-]+$/.test(name)), 'npm rebuild без поимённого списка пакетов пересобрал бы всё: ' + rebuild[0]);

// Что в lockfile действительно со скриптом установки.
const lock = JSON.parse(read('package-lock.json'));
const scripted = new Set();
for (const [where, info] of Object.entries(lock.packages ?? {})) {
  if (!where || !info.hasInstallScript) continue;
  scripted.add(where.slice(where.lastIndexOf('node_modules/') + 'node_modules/'.length));
}
const unknown = [...scripted].filter((name) => !allowed.includes(name) && !NOT_NEEDED[name]);
assert.deepEqual(unknown, [],
  'новая зависимость со скриптом установки: ' + unknown.join(', ') +
  '. Если без скрипта она не работает — добавь её в npm rebuild в server/install-deps.sh; ' +
  'если не нужен — в NOT_NEEDED в tests/guards/install-scripts.mjs, с причиной');
const stale = allowed.filter((name) => !scripted.has(name));
assert.deepEqual(stale, [], 'в server/install-deps.sh названы пакеты, у которых больше нет скрипта установки: ' + stale.join(', '));

// Никто не ставит зависимости в обход install-deps.sh.
const places = [
  ...readdirSync(path.join(root, 'server')).filter((f) => f.endsWith('.sh')).map((f) => 'server/' + f),
  ...readdirSync(path.join(root, '.github/workflows')).filter((f) => f.endsWith('.yml')).map((f) => '.github/workflows/' + f),
];
for (const file of places) {
  if (file === 'server/install-deps.sh') continue;
  const bare = read(file).split('\n').filter((line) => /^[^#]*\bnpm (ci|install)\b/.test(line) && !/--ignore-scripts\b/.test(line));
  assert.deepEqual(bare, [], file + ' ставит зависимости в обход server/install-deps.sh — с установочными скриптами всех пакетов');
}
assert.match(read('server/update-safe.sh'), /^bash server\/install-deps\.sh$/m, 'обновление сервера должно ставить зависимости через server/install-deps.sh');
assert.match(read('.github/workflows/web-checks.yml'), /run: bash server\/install-deps\.sh$/m, 'проверки на GitHub должны ставить зависимости так же, как сервер');

console.log(`PASS: зависимости ставятся без чужих установочных скриптов; скрипты запускаются только у ${allowed.join(', ')}`);
