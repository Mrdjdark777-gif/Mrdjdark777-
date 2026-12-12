#!/usr/bin/env node
/**
 * Шаг «адреса посетителей» в server/install-operations.sh — как он работает
 * на сервере: настоящий bash, настоящий server/trust-proxy.mjs, настоящий
 * файл .env. Вместо nginx и systemctl — подставные функции, которые отдают
 * заданную конфигурацию и записывают, что их просили перезапустить.
 *
 * Логика решения проверяется в tests/unit/trust-proxy.mjs. Здесь — то, что
 * там не видно: коды выхода доходят до оболочки, служба перезапускается
 * только когда значение поменялось, .env остаётся с прежними правами и
 * прежними секретами.
 */
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {copyFileSync,mkdirSync,mkdtempSync,readFileSync,rmSync,statSync,writeFileSync,chmodSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';

const root=path.resolve(import.meta.dirname,'..','..');
const ops=readFileSync(path.join(root,'server/install-operations.sh'),'utf8');
const step=ops.match(/\nharden_trust_proxy\(\)\{\n[\s\S]*?\n\}\n/)?.[0];
const warn=ops.match(/\nharden_warn\(\)\{.*\}\n/)?.[0];
assert.ok(step,'в install-operations.sh нет функции harden_trust_proxy');
assert.ok(warn,'в install-operations.sh нет harden_warn');
assert.match(ops,/\nharden_trust_proxy \|\| harden_warn /,'шаг объявлен, но не вызывается');
// Верить X-Real-IP можно, только если до службы не достучаться мимо nginx.
const unitAt=ops.indexOf('cat > /etc/systemd/system/truethrills.service');
assert.ok(unitAt>0&&ops.indexOf('harden_trust_proxy ||')>unitAt,'шаг должен идти после записи юнита службы');
assert.match(ops.slice(unitAt,ops.indexOf('UNIT\n',unitAt+60)),/next start --hostname 127\.0\.0\.1 --port 3000/,
 'служба слушает не только 127.0.0.1 — тогда X-Real-IP может прислать кто угодно, и включать TRUST_PROXY нельзя');
// Перед запуском службы при обновлении .env уже должен быть готов.
const update=readFileSync(path.join(root,'server/update-safe.sh'),'utf8');
const opsAt=update.indexOf('\nbash server/install-operations.sh\n'),startAt=update.indexOf('\nsystemctl start truethrills\n');
assert.ok(opsAt>0&&startAt>opsAt,
 'install-operations.sh должен идти до запуска службы, иначе новое значение прочитается только при следующем перезапуске');

const site=readFileSync(path.join(root,'server/vps-setup.sh'),'utf8').match(/<<'NGINX'\n([\s\S]*?)\nNGINX\n/)[1];
const good='# configuration file /etc/nginx/sites-enabled/truethrills:\n'+site;
const bad=good.replace('X-Real-IP $remote_addr','X-Real-IP $http_x_real_ip');

const dir=mkdtempSync(path.join(tmpdir(),'tt-trust-'));
try{
 mkdirSync(path.join(dir,'server'));
 copyFileSync(path.join(root,'server/trust-proxy.mjs'),path.join(dir,'server/trust-proxy.mjs'));
 const env=path.join(dir,'.env'),conf=path.join(dir,'nginx-T.txt'),log=path.join(dir,'systemctl.log');
 const run=(nginxText,{nginxFails=false}={})=>{
  writeFileSync(conf,nginxText);rmSync(log,{force:true});
  const script=[
   `nginx(){ [ "$1" = -T ] || return 1; ${nginxFails?'return 1':`cat '${conf}'`}; }`,
   `systemctl(){ echo "$*" >> '${log}'; }`,
   warn,step.replaceAll('/opt/truethrills/.env',env),
   "harden_trust_proxy || harden_warn 'адреса посетителей'",
  ].join('\n');
  const r=spawnSync('bash',['-euo','pipefail','-c',script],{cwd:dir,encoding:'utf8'});
  assert.equal(r.status,0,'шаг уронил install-operations.sh: '+r.stderr);
  return{out:r.stdout,err:r.stderr,restarted:existsSync(log)?readFileSync(log,'utf8'):''};
 };
 const secrets='ADMIN_PASSWORD=x$y=z\nSESSION_SECRET=s\nTRUST_PROXY=false\nLIVE_ENABLED=true\n';
 writeFileSync(env,secrets);chmodSync(env,0o640);

 let r=run(good);
 assert.match(r.out,/^Защита: адреса посетителей включены/m,r.out+r.err);
 assert.equal(r.restarted,'try-restart truethrills\n','после включения служба должна перечитать .env');
 assert.equal(readFileSync(env,'utf8'),'ADMIN_PASSWORD=x$y=z\nSESSION_SECRET=s\nLIVE_ENABLED=true\nTRUST_PROXY=true\n');
 assert.equal(statSync(env).mode&0o777,0o640,'.env должен остаться 640');

 const before=readFileSync(env,'utf8');
 r=run(good);
 assert.match(r.out,/^Защита: адреса посетителей — уже включены/m);
 assert.equal(r.restarted,'','ничего не поменялось — перезапуск не нужен');
 assert.equal(readFileSync(env,'utf8'),before);

 r=run(bad);
 assert.match(r.err,/^Защита: адреса посетителей выключены, иначе их можно подделать: nginx не ставит X-Real-IP/m,r.out+r.err);
 assert.equal(r.restarted,'try-restart truethrills\n');
 assert.equal(readFileSync(env,'utf8'),'ADMIN_PASSWORD=x$y=z\nSESSION_SECRET=s\nLIVE_ENABLED=true\nTRUST_PROXY=false\n');

 r=run(bad);
 assert.match(r.err,/^Защита: адреса посетителей не включены: .* — пропущено$/m);
 assert.equal(r.restarted,'');

 const kept=readFileSync(env,'utf8');
 r=run(good,{nginxFails:true});
 assert.match(r.err,/nginx -T не прочитал конфигурацию — пропущено/);
 assert.equal(readFileSync(env,'utf8'),kept,'nginx не ответил — .env не трогаем');
 assert.equal(r.restarted,'');
}finally{rmSync(dir,{recursive:true,force:true});}

console.log('trust-proxy-step: PASS');
