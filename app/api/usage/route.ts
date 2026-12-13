import {getDb} from '@/db';
import {originCheck,owner,result,failure,readText} from '@/lib/server';
import {consumeAddressAttempt,consumePublicAttempt} from '@/lib/rate-limit';
import {recordUsage} from '@/lib/usage';
export async function POST(req:Request){try{
 originCheck(req);
 if(await owner(req))return result({counted:false});
 const text=await readText(req,2048);if(text.length>512)return result({error:'Request too large'},413);
 const d=JSON.parse(text) as {id?:unknown;session?:unknown};
 if(typeof d.id!=='string'||d.id.length>128||typeof d.session!=='string'||!/^[a-f0-9-]{36}$/.test(d.session))return result({error:'Invalid event'},400);
 const wait=consumePublicAttempt(req,'usage',120,600000);
 if(wait)return result({error:'Too many requests'},429,{'Retry-After':String(wait)});
 // Одна и та же публикация с одного адреса — не больше трёх открытий в сутки
 // (аудит 13 декабря): случайный код сессии скрипт придумывает каждый раз
 // заново и иначе накручивал счётчик автору. Лишнее просто не считается.
 if(consumeAddressAttempt(req,'usage-post:'+d.id,3,86400000))return result({counted:false});
 return result({counted:recordUsage(getDb().$client,d.id,d.session)});
}catch(e){return failure(e);}}
