import {getDb} from '@/db';
import {BODY_SMALL,failure,originCheck,readJson,result} from '@/lib/server';
import {deviceLimit,newDeviceToken,pushKeys,renderNotice,sendFcmNotice,sendNotice,siteOrigin,tokenHash,validateFcmToken,validateSubscription,verifyFcmToken} from '@/lib/push';
import {consumeSubscribeAttempt} from '@/lib/rate-limit';
import {DEFAULT_LOCALE,isLocale,localeFromHeader} from '@/lib/i18n';
export const runtime='nodejs';
const db=()=>getDb().$client;
function device(req:Request){const token=req.headers.get('x-push-token')??'';if(!/^[A-Za-z0-9_-]{43}$/.test(token))throw new Error('#err.resubscribe');return tokenHash(token);}
export async function GET(req:Request){try{
 const id=new URL(req.url).searchParams.get('id');let current=null;
 if(id)current=db().prepare('SELECT preferences FROM push_subscriptions WHERE id=? AND manage_hash=?').get(id,device(req))??null;
 return result({publicKey:(await pushKeys()).publicKey,current});
 }catch(e){return failure(e);}}
export async function POST(req:Request){try{
 originCheck(req);const d=await readJson(req,BODY_SMALL);
 if(d.action==='subscribe'){
  // Своё устройство человек перерегистрирует редко; частые попытки с одного
  // адреса — это не слушатель, а попытка забить предел устройств.
  const wait=consumeSubscribeAttempt(req);
  if(wait)return result({error:'#err.subscribeLimited'},429,{'Retry-After':String(wait)});
  const kind=d.kind==='fcm'?'fcm':'webpush';
  let id:string,subJson:string;
  if(kind==='fcm'){const fcmToken=validateFcmToken(d.token);id=tokenHash(fcmToken);subJson=JSON.stringify({token:fcmToken});}
  else{const sub=validateSubscription(d.subscription);id=tokenHash(sub.endpoint);subJson=JSON.stringify(sub);await crypto.subtle.importKey('raw',Buffer.from(sub.keys.p256dh,'base64url'),{name:'ECDH',namedCurve:'P-256'},false,[]);}
  const preferences=Number(d.preferences);if(!Number.isInteger(preferences)||preferences<0||preferences>7)throw new Error('#err.badPreferences');
  // Язык уведомлений — язык устройства: веб-клиент присылает свой активный,
  // Android-мост — язык системы. Заголовок запроса остаётся запасным вариантом.
  const locale=isLocale(d.locale)?d.locale:localeFromHeader(req.headers.get('accept-language'));
  const prior=db().prepare('SELECT manage_hash FROM push_subscriptions WHERE id=?').get(id) as {manage_hash:string}|undefined;
  if(prior&&prior.manage_hash!==device(req))return result({error:'#err.subscriptionOther'},403);
  // Новый токен телефона — только настоящий, выданный Google (аудит 13 декабря):
  // выдуманными токенами раньше занимали весь предел устройств.
  if(kind==='fcm'&&!prior&&await verifyFcmToken(JSON.parse(subJson).token)==='invalid')throw new Error('#err.badToken');
  const token=prior?null:newDeviceToken(),manageHash=prior?.manage_hash??tokenHash(token!);
  const saved=db().transaction(()=>{
   if(kind==='fcm'&&typeof d.previousId==='string'&&d.previousId&&d.previousId!==id){
    // Устройство просит перенести регистрацию со старого токена на новый.
    // Отказывать можно только в одном случае: строка есть и принадлежит
    // другому устройству. Если строки уже нет — а сервер удаляет её сам,
    // когда FCM отвечает «токен недействителен», — переносить попросту
    // нечего, и это не ошибка. Раньше здесь отказывали и в этом случае:
    // после смены токена уведомления не восстанавливались вообще никак,
    // кроме переустановки приложения.
    const previous=db().prepare("SELECT manage_hash FROM push_subscriptions WHERE id=? AND kind='fcm'").get(d.previousId) as {manage_hash:string}|undefined;
    if(previous&&previous.manage_hash!==device(req))throw new Error('#err.subscriptionOther');
    if(previous)db().prepare('DELETE FROM push_subscriptions WHERE id=? AND manage_hash=?').run(d.previousId,device(req));
   }
   const row=db().prepare(`INSERT INTO push_subscriptions(id,manage_hash,subscription,kind,locale,preferences,created_at)
   SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM push_subscriptions WHERE id=?) OR (SELECT COUNT(*) FROM push_subscriptions)<?
   ON CONFLICT(id) DO UPDATE SET preferences=excluded.preferences,subscription=excluded.subscription,locale=excluded.locale WHERE push_subscriptions.manage_hash=excluded.manage_hash RETURNING id`).get(id,manageHash,subJson,kind,locale,preferences,Date.now(),id,deviceLimit());
  if(!row)throw new Error('#err.deviceLimit');return row;})();
  if(!saved)throw new Error('#err.deviceLimit');return result({id,token,preferences});
 }
 const id=String(d.id??''),manageHash=device(req),sub=db().prepare('SELECT subscription,kind,locale FROM push_subscriptions WHERE id=? AND manage_hash=?').get(id,manageHash) as {subscription:string;kind:string;locale:string}|undefined;
 if(d.action==='unsubscribe'){db().prepare('DELETE FROM push_subscriptions WHERE id=? AND manage_hash=?').run(id,manageHash);return result({ok:true});}
 if(!sub)return result({error:'#err.subscriptionMissing'},404);if(d.action!=='test')throw new Error('#err.unknownAction');
 const claimed=db().prepare('UPDATE push_subscriptions SET tested_at=? WHERE id=? AND manage_hash=? AND tested_at<?').run(Date.now(),id,manageHash,Date.now()-30000);if(!claimed.changes)return result({error:'#err.testTooSoon'},429);
 const notice=renderNotice({titleKey:'push.testTitle',bodyKey:'push.testBody',url:'/?mode=listen&view=settings',tag:'test'},isLocale(sub.locale)?sub.locale:DEFAULT_LOCALE);
 const r=sub.kind==='fcm'?await sendFcmNotice(JSON.parse(sub.subscription).token,notice):await sendNotice(JSON.parse(sub.subscription),notice,siteOrigin(req),120);
 await r.body?.cancel();if(!r.ok)throw new Error('#err.testRejected');return result({accepted:true});
 }catch(e){return failure(e);}}
