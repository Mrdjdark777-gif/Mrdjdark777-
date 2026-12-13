#!/usr/bin/env node
/**
 * Внешняя проверка сайта (tools/dev/uptime-check.sh, 13 декабря) должна падать
 * и называть причину словами во всех случаях, ради которых она есть: сервер
 * молчит, сервер нездоров, отвечает не тот сервер, не открывается главная,
 * сертификат вот-вот истечёт или не читается. И не падать, когда всё в порядке.
 *
 * Сайт подменяется местным сервером: http — для /api/health и главной, https с
 * самоподписанным сертификатом нужного срока — для проверки сертификата.
 */
import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync} from 'node:fs';
import {createServer} from 'node:http';
import {createServer as createTls} from 'node:https';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const script = path.join(root, 'tools/dev/uptime-check.sh');
const work = mkdtempSync(path.join(tmpdir(), 'tt-uptime-'));

function certificate(days) {
 const key = path.join(work, days + '.key'), crt = path.join(work, days + '.crt');
 execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', String(days),
  '-subj', '/CN=localhost', '-keyout', key, '-out', crt], {stdio: 'ignore'});
 return {key: readFileSync(key), cert: readFileSync(crt)};
}
const listen = (server) => new Promise((done) => server.listen(0, '127.0.0.1', () => done(server.address().port)));

let health = {status: 200, body: JSON.stringify({ok: true, version: '0.9.4', build: 'test', liveWorker: true})};
let home = 200;
const site = createServer((req, res) => {
 if (req.url === '/api/health') { res.writeHead(health.status, {'content-type': 'application/json'}); res.end(health.body); return; }
 res.writeHead(home, {'content-type': 'text/html'}); res.end('<html></html>');
});
const longCert = createTls(certificate(60), (req, res) => res.end());
const shortCert = createTls(certificate(5), (req, res) => res.end());
const [sitePort, longPort, shortPort] = [await listen(site), await listen(longCert), await listen(shortCert)];
// Порт, на котором никто не слушает: заняли и сразу отпустили.
const closed = createServer();
const deadPort = await listen(closed);
await new Promise((done) => closed.close(done));

function check({url = `http://127.0.0.1:${sitePort}`, tlsPort = longPort} = {}) {
 return new Promise((done) => {
  const child = spawn('bash', [script], {env: {...process.env, GITHUB_STEP_SUMMARY: '',
   TT_UPTIME_URL: url, TT_UPTIME_TLS_HOST: '127.0.0.1', TT_UPTIME_TLS_PORT: String(tlsPort), TT_UPTIME_RETRIES: '0'}});
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  child.on('close', (code) => done({code, out}));
 });
}
const fails = async (opts, pattern, why) => {
 const r = await check(opts);
 assert.equal(r.code, 1, why + ': проверка не упала.\n' + r.out);
 assert.match(r.out, pattern, why + ': причина не названа.\n' + r.out);
};

try {
 const ok = await check();
 assert.equal(ok.code, 0, 'здоровый сайт с годным сертификатом назван больным:\n' + ok.out);
 assert.match(ok.out, /Сайт в порядке: .* сертификат действует ещё (59|60) дн\./, 'не сказано, что сайт в порядке:\n' + ok.out);

 await fails({url: `http://127.0.0.1:${deadPort}`}, /::error::Сайт не отвечает/, 'сервер молчит');

 health = {status: 503, body: JSON.stringify({ok: false, version: '0.9.4', build: 'test'})};
 await fails({}, /::error::Сервер отвечает, но считает себя нездоровым: \/api\/health вернул 503\. Ответ: \{"ok":false/, 'сервер нездоров');

 health = {status: 200, body: '<html>чужая страница</html>'};
 await fails({}, /::error::\/api\/health вернул 200, но без ok:true/, 'отвечает не наш сервер');
 health = {status: 200, body: JSON.stringify({ok: 'yes'})};
 await fails({}, /без ok:true/, 'ok не равен true');
 health = {status: 200, body: JSON.stringify({ok: true})};

 home = 500;
 await fails({}, /::error::Главная страница вернула 500 вместо 200/, 'главная не открывается');
 home = 200;

 await fails({tlsPort: shortPort}, /::error::Сертификат 127\.0\.0\.1 истекает через [45] дн\./, 'сертификат на исходе');
 await fails({tlsPort: deadPort}, /::error::Не удалось прочитать сертификат 127\.0\.0\.1:/, 'сертификат не читается');

 // Несколько бед сразу — названы все, а не первая.
 home = 404;
 const many = await check({tlsPort: shortPort});
 assert.equal(many.code, 1);
 assert.match(many.out, /Главная страница вернула 404[\s\S]*Сертификат 127\.0\.0\.1 истекает/, 'названа не каждая беда:\n' + many.out);
} finally {
 site.close(); longCert.close(); shortCert.close();
 rmSync(work, {recursive: true, force: true});
}
console.log('PASS: внешняя проверка сайта падает и называет причину — сервер молчит, нездоров, чужой ответ, главная, сертификат на исходе или не читается; здоровый сайт проходит');
