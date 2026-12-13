import {randomBytes,createHash,createSign} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {buildPushPayload,type PushSubscription} from '@block65/webcrypto-web-push';
import {getDb} from '@/db';
import {DEFAULT_LOCALE,isLocale,translate,type Locale} from '@/lib/i18n';
// В очереди лежит ключ заголовка, а не готовый текст: подписчики читают на
// разных языках, и слова подставляются при отправке по языку устройства.
// body — это название публикации, его не переводят; bodyKey нужен там, где
// текст наш собственный (проверка доставки).
export type Notice={titleKey:string;body?:string;bodyKey?:string;url:string;tag:string};
export type RenderedNotice={title:string;body:string;url:string;tag:string};
export function renderNotice(notice:Notice,locale:Locale):RenderedNotice{
 return {title:translate(locale,notice.titleKey),body:notice.body??(notice.bodyKey?translate(locale,notice.bodyKey):''),url:notice.url,tag:notice.tag};
}
const sql=()=>getDb().$client;
export const tokenHash=(v:string)=>createHash('sha256').update(v).digest('hex');
export function validateFcmToken(value:unknown):string{
 if(typeof value!=='string'||!/^[A-Za-z0-9_:.-]{20,4096}$/.test(value))throw new Error('#err.badToken');
 return value;
}
type ServiceAccount={client_email:string;private_key:string;project_id:string};
let serviceAccount:ServiceAccount|null|undefined;
function loadServiceAccount():ServiceAccount|null{
 if(serviceAccount!==undefined)return serviceAccount;
 const file=process.env.FIREBASE_SERVICE_ACCOUNT_FILE;
 serviceAccount=file?JSON.parse(readFileSync(file,'utf8')) as ServiceAccount:null;
 return serviceAccount;
}
let cachedFcmToken:{token:string;expires:number}|null=null;
async function fcmAccessToken():Promise<string>{
 if(cachedFcmToken&&cachedFcmToken.expires>Date.now()+30000)return cachedFcmToken.token;
 const account=loadServiceAccount();if(!account)throw new Error('#err.fcmNotConfigured');
 const now=Math.floor(Date.now()/1000);
 const header=Buffer.from(JSON.stringify({alg:'RS256',typ:'JWT'})).toString('base64url');
 const claim=Buffer.from(JSON.stringify({iss:account.client_email,scope:'https://www.googleapis.com/auth/firebase.messaging',aud:'https://oauth2.googleapis.com/token',iat:now,exp:now+3600})).toString('base64url');
 const signature=createSign('RSA-SHA256').update(`${header}.${claim}`).sign(account.private_key).toString('base64url');
 const r=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'content-type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:`${header}.${claim}.${signature}`}),signal:AbortSignal.timeout(5000)});
 if(!r.ok){await r.body?.cancel();throw new Error('#err.fcmToken');}
 const data=await r.json() as {access_token:string;expires_in:number};
 cachedFcmToken={token:data.access_token,expires:Date.now()+data.expires_in*1000};
 return cachedFcmToken.token;
}
export async function sendFcmNotice(token:string,notice:RenderedNotice,ttl=120){
 const lifetime=Math.max(0,Math.min(86400,Math.floor(ttl)));
 const account=loadServiceAccount();if(!account)throw new Error('#err.fcmNotConfigured');
 const access=await fcmAccessToken();
 return fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`,{
  method:'POST',
  headers:{authorization:`Bearer ${access}`,'content-type':'application/json'},
  body:JSON.stringify({message:{token,data:{title:notice.title,body:notice.body,url:notice.url,tag:notice.tag,expiresAt:String(Date.now()+lifetime*1000)},android:{ttl:`${lifetime}s`,priority:notice.tag.startsWith('live:')?'high':'normal'}}}),
  signal:AbortSignal.timeout(5000),
 });
}
/**
 * Настоящий ли токен FCM (аудит 13 декабря, п. 6).
 *
 * Раньше сервер проверял только вид токена, и любой мог зарегистрировать
 * тысячу выдуманных «телефонов» — весь предел устройств, после чего настоящие
 * слушатели не могли подписаться. Теперь новый токен показывается Google:
 * validate_only — проверка без отправки, на телефон ничего не приходит.
 *
 * 'invalid' — Google такого токена не знает: 404 UNREGISTERED или 400 с
 * упоминанием регистрационного токена. 'unknown' — проверить не вышло (нет
 * ключа Firebase, сеть, сбой Google, 400 по другой причине): регистрацию это
 * не ломает, иначе сбой у Google отрезал бы новых слушателей.
 */
export async function verifyFcmToken(token:string):Promise<'ok'|'invalid'|'unknown'>{
 const account=loadServiceAccount();if(!account)return 'unknown';
 try{
  const access=await fcmAccessToken();
  const r=await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`,{
   method:'POST',headers:{authorization:`Bearer ${access}`,'content-type':'application/json'},
   body:JSON.stringify({validate_only:true,message:{token,data:{check:'1'}}}),signal:AbortSignal.timeout(5000)});
  if(r.ok){await r.body?.cancel();return 'ok';}
  if(r.status===404){await r.body?.cancel();return 'invalid';}
  if(r.status===400){const text=await r.text().catch(()=>'');return /registration token|UNREGISTERED/i.test(text)?'invalid':'unknown';}
  await r.body?.cancel();return 'unknown';
 }catch{return 'unknown';}
}
export function validateSubscription(value:unknown):PushSubscription{
 const s=value as PushSubscription;if(!s||typeof s.endpoint!=='string'||s.endpoint.length>2048)throw new Error('#err.badSubscription');const u=new URL(s.endpoint);
 if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||!['fcm.googleapis.com','updates.push.services.mozilla.com'].includes(u.hostname))throw new Error('#err.pushUnsupported');
 for(const [key,size] of [['p256dh',65],['auth',16]] as const){const v=s.keys?.[key];if(typeof v!=='string'||!/^[A-Za-z0-9_-]+$/.test(v)||Buffer.from(v,'base64url').length!==size)throw new Error('#err.badSubscriptionKey');}
 return {endpoint:u.href,expirationTime:null,keys:{p256dh:s.keys.p256dh,auth:s.keys.auth}};
}
export async function pushKeys(){
 let row=sql().prepare("SELECT value FROM settings WHERE key='push-vapid'").get() as {value:string}|undefined;
 if(!row){const pair=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);const publicKey=Buffer.from(await crypto.subtle.exportKey('raw',pair.publicKey)).toString('base64url'),privateKey=(await crypto.subtle.exportKey('jwk',pair.privateKey)).d!;
  sql().prepare("INSERT OR IGNORE INTO settings(key,value) VALUES('push-vapid',?)").run(JSON.stringify({publicKey,privateKey}));row=sql().prepare("SELECT value FROM settings WHERE key='push-vapid'").get() as {value:string};}
 return JSON.parse(row.value) as {publicKey:string;privateKey:string};
}
/**
 * Сколько устройств могут получать уведомления. Число не про место в базе —
 * строка занимает байты, — а про то, сколько человек успеет узнать о начале
 * эфира: у этого уведомления срок годности 120 секунд, и всё, что очередь не
 * успела разослать, тихо протухает. Поэтому предел и скорость рассылки ниже
 * меняются вместе.
 */
export function deviceLimit(){
 const raw=process.env.PUSH_DEVICE_LIMIT;
 if(raw===undefined)return 1000;
 const value=Number(raw);
 if(!Number.isInteger(value)||value<1)throw new Error('PUSH_DEVICE_LIMIT должен быть целым числом больше нуля.');
 return value;
}
export function enqueueNotice(event:string,category:number,notice:Notice,origin:string,ttl:number){
 sql().transaction(()=>{
  const created=sql().prepare('INSERT OR IGNORE INTO push_events(id,created_at) VALUES (?,?)').run(event,Date.now());if(!created.changes)return;
  sql().prepare(`INSERT INTO push_outbox(id,subscription_id,payload,origin,category,expires_at)
   SELECT ?||':'||id,id,?,?,?,? FROM push_subscriptions WHERE (preferences & ?)!=0`).run(event,JSON.stringify(notice),origin,category,Date.now()+ttl*1000,category);
 })();
 startPushWorker();if(process.env.NODE_ENV!=='test')void flushPush().catch(()=>{});
}
export async function sendNotice(subscription:PushSubscription,notice:RenderedNotice,origin:string,ttl:number){
 const options=await buildPushPayload({data:JSON.stringify(notice),options:{ttl,urgency:notice.tag.startsWith('live:')?'high':'normal'}},validateSubscription(subscription),{...await pushKeys(),subject:origin});
 return fetch(subscription.endpoint,{...options,redirect:'manual',signal:AbortSignal.timeout(5000)});
}
/**
 * За раз берём столько заданий и шлём столько одновременно, чтобы тысяча
 * устройств укладывалась в срок годности уведомления об эфире. Прежние 20 за
 * тик по 5 штук давали около четырёх уведомлений в секунду: сотня расходилась
 * за полминуты, а тысяча не успевала и наполовину — больше половины людей
 * просто не узнавали, что эфир начался. Это по одному HTTPS-запросу на
 * устройство, FCM и Mozilla такое держат.
 */
const PUSH_BATCH=200,PUSH_CONCURRENCY=25;
export async function flushPush(depth=0):Promise<void>{
 const now=Date.now(),jobs=sql().prepare("SELECT * FROM push_outbox WHERE state='pending' AND available_at<=? AND expires_at>? AND attempts<5 ORDER BY expires_at LIMIT ?").all(now,now,PUSH_BATCH) as {id:string;subscription_id:string;payload:string;origin:string;category:number;expires_at:number;attempts:number}[];
 for(let i=0;i<jobs.length;i+=PUSH_CONCURRENCY)await Promise.all(jobs.slice(i,i+PUSH_CONCURRENCY).map(async job=>{
  const claim=sql().prepare("UPDATE push_outbox SET available_at=?,attempts=attempts+1 WHERE id=? AND state='pending' AND available_at<=?").run(Date.now()+30000,job.id,now);if(!claim.changes)return;
  const sub=sql().prepare('SELECT subscription,kind,locale,preferences FROM push_subscriptions WHERE id=?').get(job.subscription_id) as {subscription:string;kind:string;locale:string;preferences:number}|undefined;let state='pending';
  if(!sub||!(sub.preferences&job.category))state='cancelled';else try{
   const text=renderNotice(JSON.parse(job.payload) as Notice,isLocale(sub.locale)?sub.locale:DEFAULT_LOCALE);
   const r=sub.kind==='fcm'
    ?await sendFcmNotice(JSON.parse(sub.subscription).token,text,Math.max(0,Math.floor((job.expires_at-Date.now())/1000)))
    :await sendNotice(JSON.parse(sub.subscription),text,job.origin,Math.max(1,Math.floor((job.expires_at-Date.now())/1000)));
   if(r.ok)state='sent';else if([404,410].includes(r.status)){state='expired';sql().prepare('DELETE FROM push_subscriptions WHERE id=?').run(job.subscription_id);}else if(r.status>=300&&r.status<500&&r.status!==429)state='failed';await r.body?.cancel();
  }catch{}
  if(state==='pending'&&job.attempts>=4)state='failed';sql().prepare('UPDATE push_outbox SET state=?,available_at=? WHERE id=?').run(state,Date.now()+15000*2**job.attempts,job.id);
 }));
 sql().prepare('DELETE FROM push_outbox WHERE expires_at<?').run(Date.now()-86400000);
 // Очередь была полной — значит, есть ещё. Ждать следующего тика через пять
 // секунд незачем: уведомление об эфире живёт две минуты. Глубина ограничена,
 // чтобы один вызов не крутился бесконечно.
 if(jobs.length>=PUSH_BATCH&&depth<9)return flushPush(depth+1);
}
const workerKey=Symbol.for('true-thrills.push-worker');
export function startPushWorker(){
 if(process.env.NODE_ENV==='test'||process.env.NEXT_PHASE==='phase-production-build')return;
 const state=globalThis as typeof globalThis&{[workerKey]?:ReturnType<typeof setInterval>};if(state[workerKey])return;
 state[workerKey]=setInterval(()=>void flushPush().catch(()=>{}),5000);state[workerKey].unref();
}
export function siteOrigin(req:Request){const configured=process.env.PUBLIC_SITE_URL;if(configured){const u=new URL(configured);if(u.protocol!=='https:')throw new Error('PUBLIC_SITE_URL должен начинаться с https://');return u.origin;}return new URL(req.url).origin;}
export function newDeviceToken(){return randomBytes(32).toString('base64url');}
