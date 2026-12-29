import {createReadStream} from 'node:fs';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {Readable} from 'node:stream';
import {eq} from 'drizzle-orm';
import {getDb} from '@/db';
import {posts} from '@/db/schema';
import {meterTraffic,trafficWait} from '@/lib/rate-limit';
import {bucket,failure,owner,requireOwner,result,userId} from '@/lib/server';
import {CLIP_MAX_BYTES,makeClip} from '@/lib/story-clip';
import {pictureKeys} from '@/lib/story-pictures.mjs';
import {trafficPaused} from '@/lib/traffic-pause';

/**
 * Живые иллюстрации историй: приём клипа и раздача готовой петли.
 *
 * У живой иллюстрации два файла с одним номером: motion/<номер> — петля и
 * cover/<номер> — её первый кадр. Неподвижный кадр раздаёт /api/cover, как у
 * обычной картинки, и он остаётся на странице, если петля не запустилась.
 */
const TYPES=['video/mp4','video/webm','video/quicktime','video/x-m4v','image/gif'];
const open=(file:string)=>Readable.toWeb(createReadStream(file)) as ReadableStream<Uint8Array>;

export async function POST(req:Request){
 let temp='';
 const id=crypto.randomUUID(),movie='motion/'+id,still='cover/'+id;
 try{
  await requireOwner(req);
  const mime=(req.headers.get('content-type')??'').split(';')[0]!;
  if(!TYPES.includes(mime))throw new Error('#err.clipInvalid');
  const size=Number(req.headers.get('x-upload-size')??req.headers.get('content-length'));
  if(!Number.isSafeInteger(size)||size<=0||size>CLIP_MAX_BYTES)throw new Error('#err.clipSize');
  if(!req.body)throw new Error('#err.clipInvalid');
  const meta={owner:userId(req)!};
  try{
   const stored=await bucket().put(movie,req.body,{httpMetadata:{contentType:mime},customMetadata:meta,maxBytes:CLIP_MAX_BYTES});
   if(stored.size!==size)throw new Error('#err.uploadMismatch');
   temp=await mkdtemp(path.join(tmpdir(),'tt-clip-'));
   const ready=path.join(temp,'loop.mp4'),frame=path.join(temp,'still.jpg');
   const made=await makeClip(bucket().filePath(movie),ready,frame);
   await bucket().put(movie,open(ready),{httpMetadata:{contentType:'video/mp4'},customMetadata:meta});
   await bucket().put(still,open(frame),{httpMetadata:{contentType:'image/jpeg'},customMetadata:meta});
   return result({key:still,...made});
  }catch(e){await bucket().delete(movie);await bucket().delete(still);throw e;}
 }catch(e){return failure(e);}
 finally{if(temp)await rm(temp,{recursive:true,force:true}).catch(()=>{});}
}

// id=<история>:<номер>. Права те же, что у картинки: чужому — только если
// история опубликована и метка этой живой иллюстрации стоит в её тексте.
export async function GET(req:Request){try{
 const [post='',picture='']=(new URL(req.url).searchParams.get('id')??'').split(':');
 const key='motion/'+picture.toLowerCase();
 if(!/^motion\/[0-9a-f-]{36}$/.test(key))return new Response('#err.notFound',{status:404});
 const p=await getDb().select({body:posts.body,published:posts.published}).from(posts).where(eq(posts.id,post)).get();
 const shared=!!p?.published&&pictureKeys(p.body).includes(key),author=await owner(req);
 if(!shared&&!author)return new Response('#err.notFound',{status:404});
 // Месячный или суточный предел трафика: движение — украшение, поэтому первым
 // уступает оно. На странице остаётся рисунок.
 if(!author&&trafficPaused())return new Response('#err.trafficPaused',{status:503,headers:{'Retry-After':'3600','Cache-Control':'no-store'}});
 const wait=author?0:trafficWait(req);
 if(wait)return new Response('#err.trafficAddress',{status:429,headers:{'Retry-After':String(wait),'Cache-Control':'no-store'}});
 const obj=await bucket().get(key,{range:req.headers});
 if(!obj)return new Response('#err.notFound',{status:404});
 const h=new Headers({'Accept-Ranges':'bytes','Cache-Control':shared?'public, max-age=86400':'private, no-store','X-Content-Type-Options':'nosniff'});
 if(!shared)h.set('Vary','Cookie');
 obj.writeHttpMetadata(h);h.set('ETag',obj.httpEtag);
 if(obj.unsatisfiable){h.set('Content-Range',`bytes */${obj.size}`);return new Response(null,{status:416,headers:h});}
 const body=author?obj.body:meterTraffic(req,obj.body);
 if(obj.range){const {offset,length}=obj.range;
  h.set('Content-Range',`bytes ${offset}-${offset+length-1}/${obj.size}`);h.set('Content-Length',String(length));
  return new Response(body,{status:206,headers:h});}
 h.set('Content-Length',String(obj.size));return new Response(body,{headers:h});
}catch(e){return failure(e);}}
