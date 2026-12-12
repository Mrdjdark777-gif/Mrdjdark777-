#!/usr/bin/env node
/**
 * Настоящие адреса посетителей: включать ли TRUST_PROXY.
 *
 * Приложение узнаёт адрес посетителя из заголовка X-Real-IP и верит ему,
 * только когда TRUST_PROXY=true (lib/rate-limit.ts). Без этого весь интернет
 * для него — один посетитель: десять неверных паролей от кого угодно
 * закрывают вход и владельцу, у подписки на уведомления нет ограничения по
 * адресу, а счётчик открытий упирается в один общий предел. 12 декабря так и
 * оказалось на рабочем сервере: /api/health показывал trustProxy:false.
 *
 * Верить заголовку можно ровно тогда, когда его ставит nginx, а не
 * посетитель: служба слушает только 127.0.0.1 (юнит пишет
 * install-operations.sh), а каждый location, который передаёт запросы
 * приложению, перезаписывает X-Real-IP значением $remote_addr. Если nginx
 * этого не делает, посетитель подставит любой адрес сам и обойдёт лимит
 * подбора пароля, — тогда включать нельзя, а включённое надо выключить.
 *
 * Вызов: nginx -T | node server/trust-proxy.mjs /opt/truethrills/.env
 * Коды выхода: 0 — включено сейчас, 10 — уже было включено, 11 — проверка
 * не прошла, ничего не менялось, 12 — проверка не прошла, выключено.
 */
import {readFileSync,writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';

const APP=/^https?:\/\/(127\.0\.0\.1|localhost|\[::1\]):3000(\/|$)/;

/** Текст конфигурации nginx (или вывод nginx -T) — в дерево директив. */
export function parseNginx(text){
 const root={name:'',args:[],children:[]},stack=[root];
 let word='',quoted=false,words=[],quote=null;
 const flush=()=>{if(word!==''||quoted)words.push(word);word='';quoted=false;};
 for(let i=0;i<text.length;i++){
  const c=text[i];
  if(quote){
   if(c==='\\'&&i+1<text.length){word+=text[++i];continue;}
   if(c===quote){quote=null;quoted=true;continue;}
   word+=c;continue;
  }
  // # открывает комментарий только в начале слова, как в самом nginx.
  if(c==='#'&&word===''&&!quoted){while(i<text.length&&text[i]!=='\n')i++;continue;}
  if(c==='"'||c==="'"){quote=c;continue;}
  if(/\s/.test(c)){flush();continue;}
  if(c===';'){flush();if(words.length)stack.at(-1).children.push({name:words[0],args:words.slice(1)});words=[];continue;}
  if(c==='{'){flush();const node={name:words[0]??'',args:words.slice(1),children:[]};stack.at(-1).children.push(node);stack.push(node);words=[];continue;}
  if(c==='}'){flush();if(words.length||stack.length<2)throw Error('unbalanced');stack.pop();continue;}
  word+=c;
 }
 flush();
 if(quote||words.length||stack.length!==1)throw Error('unbalanced');
 return root;
}

/**
 * Передаёт ли nginx приложению настоящий адрес во всех местах, где передаёт
 * ему запросы. proxy_set_header наследуется с верхнего уровня, только если на
 * текущем уровне нет ни одного своего proxy_set_header, — так и проверяется.
 */
export function checkNginx(text){
 let tree;
 try{tree=parseNginx(String(text));}catch{return{ok:false,reason:'конфигурацию nginx не удалось разобрать'};}
 const found=[];
 (function walk(node,path){
  for(const child of node.children??[]){
   if(child.name==='real_ip_header'||child.name==='set_real_ip_from')found.push({realIp:true});
   // Передача в приложение мимо HTTP (stream, голый адрес) приносит
   // заголовки посетителя как есть — её проверить нельзя.
   if(child.name==='proxy_pass'&&/(127\.0\.0\.1|localhost|\[::1\]):3000\b/.test(child.args[0]??''))
    found.push(APP.test(child.args[0])&&![...path,node].some(n=>n.name==='stream')?{path:[...path,node]}:{raw:true});
   if(child.children)walk(child,[...path,node]);
  }
 })(tree,[]);
 if(found.some(f=>f.realIp))return{ok:false,reason:'в nginx адрес берётся из заголовка (real_ip_header) — это надо проверить вручную'};
 if(found.some(f=>f.raw))return{ok:false,reason:'в nginx есть передача на порт 3000 не по HTTP — это надо проверить вручную'};
 const passes=found.filter(f=>f.path);
 if(!passes.length)return{ok:false,reason:'в nginx не найдено место, где запросы передаются приложению на 127.0.0.1:3000'};
 const httpLevel=tree.children.filter(n=>n.name==='http');
 for(const {path} of passes){
  const levels=[...path].reverse(),own=n=>(n.children??[]).filter(d=>d.name==='proxy_set_header');
  let headers=null;
  for(const level of levels){if(level===tree)break;if(own(level).length){headers=own(level);break;}}
  // В выводе nginx -T сайт и nginx.conf — разные файлы, и блок server не
  // вложен в http. Тогда уровень http берётся из самого nginx.conf.
  if(!headers&&!levels.some(l=>l.name==='http'))headers=httpLevel.flatMap(own);
  const realIp=(headers??[]).filter(d=>(d.args[0]??'').toLowerCase()==='x-real-ip');
  if(realIp.length!==1||realIp[0].args[1]!=='$remote_addr'||realIp[0].args.length!==2){
   const where=levels.find(l=>l.name==='location');
   return{ok:false,reason:'nginx не ставит X-Real-IP $remote_addr'+(where?' в location '+where.args.join(' '):'')};
  }
 }
 return{ok:true};
}

/** Значение из .env так, как его прочитает systemd: побеждает последняя строка. */
export function envValue(text,key){
 let value=null;
 for(const line of String(text).split(/\r?\n/)){
  const m=line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/);
  if(m&&m[1]===key)value=m[2].trim().replace(/^(["'])(.*)\1$/,'$2');
 }
 return value;
}

/** .env с одной строкой TRUST_PROXY=…; все остальные строки — как были. */
export function withTrustProxy(text,value){
 const kept=String(text).split('\n').filter(line=>!/^\s*TRUST_PROXY\s*=/.test(line)).join('\n');
 return (kept===''||kept.endsWith('\n')?kept:kept+'\n')+'TRUST_PROXY='+value+'\n';
}

export function decide(envText,nginxText){
 const on=envValue(envText,'TRUST_PROXY')==='true',check=checkNginx(nginxText);
 if(check.ok)return on
  ?{code:10,message:'адреса посетителей — уже включены, nginx передаёт настоящий адрес'}
  :{code:0,env:withTrustProxy(envText,'true'),message:'адреса посетителей включены: nginx передаёт настоящий адрес (TRUST_PROXY=true)'};
 return on
  ?{code:12,env:withTrustProxy(envText,'false'),message:'адреса посетителей выключены, иначе их можно подделать: '+check.reason}
  :{code:11,message:'адреса посетителей не включены: '+check.reason};
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const file=process.argv[2];
 if(!file){console.log('укажи путь к .env');process.exit(2);}
 const result=decide(readFileSync(file,'utf8'),readFileSync(0,'utf8'));
 // Запись в тот же файл: владелец и права (root:truethrills, 640) остаются.
 if(result.env!==undefined)writeFileSync(file,result.env);
 console.log(result.message);
 process.exit(result.code);
}
