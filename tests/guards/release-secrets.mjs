#!/usr/bin/env node
/**
 * Секреты сборки только в защищённом окружении (аудит 13 декабря, п. 2).
 *
 * Ключ подписи Android лежал в секретах всего репозитория. Их получает любая
 * сборка из любой ветки — достаточно запушить ветку с изменённым файлом
 * сборки, и ключ уходит наружу, а с ним возможность подписать поддельное
 * «обновление» True Thrills. Теперь каждая задача, которая читает секреты,
 * обязана работать в окружении android-release, у которого разрешена только
 * основная ветка. И ни один сценарий не запускается от чужих PR с доступом к
 * секретам (pull_request_target).
 */
import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..', '..');
const dir = path.join(root, '.github/workflows');
let checked = 0;
for (const file of readdirSync(dir).filter((f) => /\.ya?ml$/.test(f))) {
  const text = readFileSync(path.join(dir, file), 'utf8');
  assert.doesNotMatch(text, /^\s*pull_request_target\s*:/m, file + ': pull_request_target даёт чужим PR доступ к секретам');
  // Задачи — блоки под «jobs:» с отступом в два пробела.
  const jobs = text.slice(text.indexOf('\njobs:')).split(/\n(?=  [A-Za-z0-9_-]+:\s*$)/m).slice(1);
  for (const job of jobs) {
    const name = job.trim().split(':')[0];
    if (!/\$\{\{\s*secrets\.(?!GITHUB_TOKEN\b)/.test(job)) continue;
    checked++;
    assert.match(job, /^    environment:\s*android-release\s*$/m,
      `${file}: задача ${name} читает секреты вне окружения android-release — их получит сборка из любой ветки`);
  }
}
assert.ok(checked > 0, 'не найдено ни одной задачи с секретами — проверка ослепла (поменялся формат файлов сборки?)');
console.log(`PASS: секреты читают ${checked} задач(и), и все — в окружении android-release; pull_request_target нет`);
