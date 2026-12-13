import { eq } from 'drizzle-orm';
import { getDb } from '@/db';
import { posts } from '@/db/schema';
import { AUDIO_MAX_BYTES } from '@/lib/audio-limits';
import { probeAudio } from '@/lib/media-check';
import { trafficPaused } from '@/lib/traffic-pause';
import { meterTraffic, trafficWait } from '@/lib/rate-limit';
import { bucket, failure, owner, requireOwner, result, userId } from '@/lib/server';
const MAX=AUDIO_MAX_BYTES;
export async function POST(req: Request){try{
  await requireOwner(req);const mime=(req.headers.get('content-type')??'').split(';')[0];
  if(!['audio/webm','audio/mp4','audio/mpeg','audio/wav','audio/x-wav','audio/ogg','audio/flac','audio/aac'].includes(mime))throw new Error('#err.uploadType');
  const size=Number(req.headers.get('x-upload-size')??req.headers.get('content-length'));
  if(!Number.isSafeInteger(size)||size<=0||size>MAX)throw new Error('#err.uploadSize');if(!req.body)throw new Error('#err.uploadEmpty');
  const key='audio/'+crypto.randomUUID();
  const stored=await bucket().put(key,req.body,{httpMetadata:{contentType:mime},customMetadata:{owner:userId(req)!},maxBytes:MAX});
  if(stored.size!==size){await bucket().delete(key);throw new Error('#err.uploadMismatch');}
  // Под видом звука может прийти что угодно: смотрим, есть ли в файле звук.
  if(await probeAudio(bucket().filePath(key))==='bad'){await bucket().delete(key);throw new Error('#err.audioInvalid');}
  return result({key});
}catch(e){return failure(e);}}
export async function GET(req: Request){try{
  const id=new URL(req.url).searchParams.get('id')??'';
  const p=await getDb().select().from(posts).where(eq(posts.id,id)).get();
  if(!p?.audioKey||(!p.published&&!await owner(req)))return new Response('#err.notFound',{status:404});
  // Месячный предел трафика достигнут — слушателям звук до 1-го числа не отдаём (lib/traffic-pause.ts).
  if(trafficPaused()&&!await owner(req))return new Response('#err.trafficPaused',{status:503,headers:{'Retry-After':'3600','Cache-Control':'no-store'}});
  const obj=await bucket().get(p.audioKey,{range:req.headers});if(!obj)return new Response('#err.notFound',{status:404});
  const h=new Headers({'Accept-Ranges':'bytes','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'});obj.writeHttpMetadata(h);h.set('ETag',obj.httpEtag);
  // Диапазон за пределами файла — 416 с настоящим размером, чтобы плеер
  // пересчитал перемотку, а не ждал байтов, которых нет.
  if(obj.unsatisfiable){h.set('Content-Range',`bytes */${obj.size}`);return new Response(null,{status:416,headers:h});}
  // Суточный предел на адрес (аудит 13 декабря): исчерпан — не отдаём; нет —
  // отдаём через счётчик того, что действительно ушло. Автор без предела.
  const author=await owner(req),waitTraffic=author?0:trafficWait(req);
  if(waitTraffic){await obj.body.cancel().catch(()=>{});return new Response('#err.trafficAddress',{status:429,headers:{'Retry-After':String(waitTraffic),'Cache-Control':'no-store'}});}
  const body=author?obj.body:meterTraffic(req,obj.body);
  const range=obj.range;if(range&&'offset' in range&&'length' in range){const start=range.offset??0,length=range.length??obj.size;h.set('Content-Range',`bytes ${start}-${start+length-1}/${obj.size}`);h.set('Content-Length',String(length));return new Response(body,{status:206,headers:h});}
  h.set('Content-Length',String(obj.size));return new Response(body,{headers:h});
}catch(e){return failure(e);}}
