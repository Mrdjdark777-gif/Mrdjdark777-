#!/usr/bin/env node
// Читает список папки на Google Диске (rclone lsjson) со стандартного ввода и
// печатает по строке имена копий, которые надо удалить, — см. driveRetention
// в server/offsite.mjs. Вызывает server/drive-backup.sh.
//   node server/drive-plan.mjs --budget <байт> [--incoming <байт>]
//   node server/drive-plan.mjs --has <имя>   → код 0, если такая копия уже есть
//   node server/drive-plan.mjs --partials    → оборванные закачки прошлых запусков
import {driveRetention, DRIVE_NAME} from './offsite.mjs';
const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
let input = '';
for await (const chunk of process.stdin) input += chunk;
const files = JSON.parse(input || '[]');
if (process.argv.includes('--partials')) {
  // Оборванные закачки прошлых запусков: только свои, по точному имени.
  for (const f of files) if (f && !f.IsDir && typeof f.Name === 'string' && /^TrueThrills-[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9-]+Z\.tar\.gz\.enc\.partial$/.test(f.Name)) console.log(f.Name);
  process.exit(0);
}
const has = arg('--has');
if (has !== undefined) {
  if (!DRIVE_NAME.test(has)) { console.error('Invalid backup name.'); process.exit(2); }
  process.exit(files.some((f) => f && f.Name === has && !f.IsDir) ? 0 : 1);
}
const budget = Number(arg('--budget')), incoming = Number(arg('--incoming') ?? 0);
if (!(budget > 0) || !(incoming >= 0)) { console.error('Usage: --budget <bytes> [--incoming <bytes>]'); process.exit(2); }
for (const name of driveRetention(files, budget, incoming)) console.log(name);
