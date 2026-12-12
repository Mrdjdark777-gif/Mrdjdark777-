#!/usr/bin/env node
/**
 * Когда приложению можно верить адресу посетителя (server/trust-proxy.mjs).
 *
 * Ошибка в одну сторону — общий лимит на весь интернет: чужие неверные пароли
 * закрывают вход владельцу (так было на рабочем сервере до 12 декабря).
 * Ошибка в другую — адрес подставляет сам посетитель и подбирает пароль без
 * ограничений. Поэтому проверяются обе стороны: настоящая конфигурация из
 * server/vps-setup.sh проходит, а каждая дыра — нет.
 */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import path from 'node:path';
import {checkNginx,decide,envValue,parseNginx,withTrustProxy} from '../../server/trust-proxy.mjs';

const root=path.resolve(import.meta.dirname,'..','..');
const setup=readFileSync(path.join(root,'server/vps-setup.sh'),'utf8');
const site=setup.match(/<<'NGINX'\n([\s\S]*?)\nNGINX\n/)?.[1];
assert.ok(site?.includes('proxy_pass http://127.0.0.1:3000'),'не найдена конфигурация nginx в server/vps-setup.sh');

// Так nginx -T показывает рабочий сервер: nginx.conf и сайт — отдельными файлами.
const nginxConf=`# configuration file /etc/nginx/nginx.conf:
user www-data;
events { worker_connections 768; }
http {
    sendfile on;
    include /etc/nginx/conf.d/*.conf;
    include /etc/nginx/sites-enabled/*;
}
`;
const dump=(siteText)=>nginxConf+'\n# configuration file /etc/nginx/sites-enabled/truethrills:\n'+siteText;
const ok=(text,why)=>assert.deepEqual(checkNginx(text),{ok:true},why);
const refused=(text,why,reason=/./)=>{const r=checkNginx(text);assert.equal(r.ok,false,why);assert.match(r.reason,reason,why);};

ok(dump(site),'конфигурация из vps-setup.sh передаёт настоящий адрес');
// После certbot: тот же location в двух server — на 443 и с переадресацией на 80.
const certbot=site.replace('listen 80;','listen 443 ssl; # managed by Certbot\n    ssl_certificate /etc/letsencrypt/live/truethrills.com/fullchain.pem; # managed by Certbot')
 +'\nserver {\n    if ($host = truethrills.com) {\n        return 301 https://$host$request_uri;\n    } # managed by Certbot\n    listen 80;\n    server_name truethrills.com;\n    return 404; # managed by Certbot\n}\n';
ok(dump(certbot),'конфигурация после certbot');
ok(site,'одна конфигурация сайта без nginx.conf');
// Наследование: location без своих proxy_set_header берёт их у server.
const inherited=`server {
    listen 80;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    location / { proxy_pass http://127.0.0.1:3000; }
}`;
ok(dump(inherited),'заголовок уровня server наследуется');
// И уровня http, когда он виден в том же выводе.
ok(dump('server { location / { proxy_pass http://127.0.0.1:3000; } }').replace('sendfile on;','sendfile on;\n    proxy_set_header X-Real-IP $remote_addr;'),'заголовок уровня http наследуется');

refused(dump(site.replace(/\n\s*proxy_set_header X-Real-IP \$remote_addr;/,'')),'без X-Real-IP адрес взять неоткуда',/X-Real-IP.*location \//);
refused(dump(site.replace('X-Real-IP $remote_addr','X-Real-IP $http_x_real_ip')),'заголовок посетителя пропускается как есть');
refused(dump(site.replace('X-Real-IP $remote_addr','X-Real-IP $proxy_add_x_forwarded_for')),'цепочка X-Forwarded-For подделывается посетителем');
refused(dump(site.replace('proxy_set_header X-Real-IP $remote_addr;','# proxy_set_header X-Real-IP $remote_addr;')),'закомментированная строка не действует');
refused(dump(inherited.replace('{ proxy_pass','{ proxy_set_header Upgrade $http_upgrade; proxy_pass')),
 'свой proxy_set_header в location отменяет наследование с уровня server');
refused(dump(site+'\nserver {\n    listen 8080;\n    location /api/ { proxy_pass http://127.0.0.1:3000; }\n}\n'),'второй вход без заголовка',/location \/api\//);
refused(dump(site.replace('proxy_set_header X-Real-IP $remote_addr;','proxy_set_header X-Real-IP $remote_addr;\n        proxy_set_header X-Real-IP $http_x_real_ip;')),'два значения X-Real-IP');
refused(dump(site.replace('server {','set_real_ip_from 0.0.0.0/0;\nreal_ip_header X-Forwarded-For;\nserver {')),'$remote_addr берётся из заголовка посетителя',/real_ip_header/);
refused(dump(site)+'\nstream { server { listen 4000; proxy_pass 127.0.0.1:3000; } }\n','передача на 3000 мимо HTTP',/не по HTTP/);
refused(dump(site.replace('127.0.0.1:3000','unix:/run/other.sock')),'nginx не передаёт запросы приложению',/не найдено/);
refused(dump(site.replace('location / {','location / {{')),'разбитая конфигурация',/разобрать/);
refused('','пустой вывод nginx -T');

// Разбор: кавычки, пустая строка, # внутри слова, экранирование.
let parsed;
assert.doesNotThrow(()=>{parsed=parseNginx('a "x y" \'\' b#c "q\\"r";').children[0];},'# внутри слова — не комментарий, кавычки и экранирование разбираются');
assert.deepEqual(parsed,{name:'a',args:['x y','','b#c','q"r']});
assert.throws(()=>parseNginx('server { listen 80;'),/unbalanced/);
assert.throws(()=>parseNginx('}'),/unbalanced/);

// .env: значение читается как его прочитает systemd — побеждает последняя строка.
assert.equal(envValue('TRUST_PROXY=true\nTRUST_PROXY=false\n','TRUST_PROXY'),'false');
assert.equal(envValue('TRUST_PROXY="true"','TRUST_PROXY'),'true');
assert.equal(envValue('MY_TRUST_PROXY=true','TRUST_PROXY'),null);
assert.equal(envValue('# TRUST_PROXY=true','TRUST_PROXY'),null);
const env='ADMIN_PASSWORD=a=b\nTRUST_PROXY=false\nSESSION_SECRET=s\nTRUST_PROXY = false\n';
assert.equal(withTrustProxy(env,'true'),'ADMIN_PASSWORD=a=b\nSESSION_SECRET=s\nTRUST_PROXY=true\n','одна строка TRUST_PROXY, остальное как было');
assert.equal(withTrustProxy('A=1','true'),'A=1\nTRUST_PROXY=true\n');
assert.equal(withTrustProxy('','true'),'TRUST_PROXY=true\n');

// Решение — все четыре случая.
const good=dump(site),bad=dump(site.replace('X-Real-IP $remote_addr','X-Real-IP $http_x_real_ip'));
let r=decide('A=1\nTRUST_PROXY=false\n',good);
assert.equal(r.code,0);assert.equal(envValue(r.env,'TRUST_PROXY'),'true');assert.match(r.env,/^A=1$/m);
r=decide('TRUST_PROXY=true\n',good);
assert.equal(r.code,10);assert.equal(r.env,undefined,'уже включено — файл не переписывается');
r=decide('A=1\n',bad);
assert.equal(r.code,11);assert.equal(r.env,undefined,'проверка не прошла — выключенное не трогаем');
r=decide('TRUST_PROXY=true\n',bad);
assert.equal(r.code,12);assert.equal(envValue(r.env,'TRUST_PROXY'),'false','включено, а адрес подделывается — выключить');

console.log('trust-proxy: PASS');
