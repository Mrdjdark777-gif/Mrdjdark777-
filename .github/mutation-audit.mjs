#!/usr/bin/env node
// ВРЕМЕННО: проверка новых проверок аудита мутациями (CLAUDE.md). Каждая
// мутация ломает код, прогоняет проверку и требует, чтобы та упала и назвала
// поломку словами. После прогона этот файл и сценарий удаляются из ветки.
import {readFileSync, writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const M = [
 ['app/api/live/route.ts', "     if(address&&active.filter(p=>p.addressKey===address).length>=perAddress)return 'address';\n", '', 'tests/integration/api-integration.mjs', 'третье место с того же адреса должно быть отказом'],
 ['app/api/live/route.ts', 'const wait=consumeLiveJoin(req);', 'const wait=0;', 'tests/integration/api-integration.mjs', 'двадцать первый вход за десять минут'],
 ['app/api/live/route.ts', 'heartbeat:now,addressKey:address}', 'heartbeat:now,addressKey:null}', 'tests/integration/api-integration.mjs', 'третье место с того же адреса'],
 ['app/api/live-stream/route.ts', " if(!privileged&&recording.state==='failed')return result({error:'#err.notFound'},404);\n", '', 'tests/integration/api-integration.mjs', 'сорвавшейся записи слушателю не отдаётся'],
 ['lib/rate-limit.ts', "(row?.attempts ?? 0) >= max ? wait : 0, 0);", "0, 0);", 'tests/integration/api-integration.mjs', 'предел адреса исчерпан'],
 ['lib/rate-limit.ts', 'pending += part.value.byteLength;', 'pending += part.value.byteLength * 5;', 'tests/integration/api-integration.mjs', 'считается отданное, а не весь файл'],
 ['lib/rate-limit.ts', "      if (pending >= 4 * 1024 * 1024 && flush()) {", "      if (false) {", 'tests/integration/api-integration.mjs', 'отдача должна оборваться'],
 ['lib/push.ts', "  if(r.status===404){await r.body?.cancel();return 'invalid';}", "  if(r.status===404){await r.body?.cancel();return 'ok';}", 'tests/integration/api-integration.mjs', 'токен, которого Google не знает, не регистрируется: gone'],
 ['lib/push.ts', "  await r.body?.cancel();return 'unknown';\n }catch{return 'unknown';}", "  await r.body?.cancel();return 'invalid';\n }catch{return 'unknown';}", 'tests/integration/api-integration.mjs', 'Google не ответил ясно'],
 ['app/api/notifications/route.ts', "if(kind==='fcm'&&!prior&&await", "if(kind==='fcm'&&await", 'tests/integration/api-integration.mjs', 'второй раз не проверяется'],
 ['app/api/auth/route.ts', '    noteSignIn(true);\n', '', 'tests/integration/api-integration.mjs', 'успешный вход должен попасть в счёт'],
 ['app/api/usage/route.ts', " if(consumeAddressAttempt(req,'usage-post:'+d.id,3,86400000))return result({counted:false});\n", '', 'tests/unit/usage-route.mjs', 'лишнее открытие'],
];
let missed = 0;
for (const [i, [file, from, to, test, expect]] of M.entries()) {
  const saved = readFileSync(file, 'utf8');
  if (saved.split(from).length !== 2) { console.log(`${i + 1} BROKEN: в ${file} не найдено место мутации`); missed++; continue; }
  writeFileSync(file, saved.replace(from, to));
  const r = spawnSync('node', [test], {encoding: 'utf8', env: {...process.env, NODE_ENV: 'test'}, maxBuffer: 64 * 1024 * 1024});
  writeFileSync(file, saved);
  const out = (r.stdout || '') + (r.stderr || '');
  const named = out.includes(expect);
  const line = out.split('\n').find((l) => l.includes('AssertionError')) || '';
  console.log(`${i + 1} ${r.status !== 0 && named ? 'CAUGHT' : 'MISSED'} ${file}: ${line.slice(0, 220)}`);
  if (!(r.status !== 0 && named)) { missed++; console.log(out.slice(-1500)); }
}
// Без мутаций обе проверки обязаны проходить.
for (const test of ['tests/integration/api-integration.mjs', 'tests/unit/usage-route.mjs']) {
  const r = spawnSync('node', [test], {encoding: 'utf8', env: {...process.env, NODE_ENV: 'test'}, maxBuffer: 64 * 1024 * 1024});
  console.log(`clean ${test}: ${r.status === 0 ? 'PASS' : 'FAIL'}`);
  if (r.status !== 0) { missed++; console.log(((r.stdout || '') + (r.stderr || '')).slice(-1500)); }
}
console.log(missed ? `MISSED: ${missed}` : 'ALL MUTATIONS CAUGHT');
process.exit(missed ? 1 : 0);
