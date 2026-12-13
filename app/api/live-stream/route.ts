import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,renameSync,rmSync,writeFileSync,statfsSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {eq,and,gt,desc,like,isNull} from 'drizzle-orm';
import {getDb} from '@/db';
import {broadcasts,liveRecordings,posts,peers} from '@/db/schema';
import {failure,requireOwner,result,owner,hash} from '@/lib/server';
import {unlinkIfUnused} from '@/lib/media-unlink';
import {liveId,liveRoot} from '@/lib/live-recording';
import {LIVE_BUSY_STATES} from '@/lib/live-states.mjs';
import {trafficPaused} from '@/lib/traffic-pause';
import {consumeTraffic} from '@/lib/rate-limit';
export const runtime='nodejs';
export async function GET(req:Request){try{
 const q=new URL(req.url).searchParams,id=q.get('id')||'',db=getDb();
 // Список записей для студии. К самой записи подтягиваем выпуск: автору нужны
 // обложка, длительность и описание — то же, что видит слушатель в архиве.
 if(q.has('list')){await requireOwner(req);
  // Сколько отдавать. Прежний жёсткий предел в 25 строк прятал от автора всё
  // старше двадцать пятого эфира, и удалить оттуда было нечего.
  const limit=Math.min(200,Math.max(1,Number(q.get('limit'))||50));
  const offset=Math.max(0,Number(q.get('offset'))||0);
  const window=limit+offset+1;
  const rows=await db.select({id:liveRecordings.id,title:liveRecordings.title,state:liveRecordings.state,
   postId:liveRecordings.postId,createdAt:liveRecordings.createdAt,
   duration:posts.duration,cover:posts.coverKey,description:posts.description})
   .from(liveRecordings).leftJoin(posts,eq(posts.id,liveRecordings.postId))
   .orderBy(desc(liveRecordings.createdAt)).limit(window).all();
  // Записи, чья строка эфира уже удалена, но выпуск остался: слушатель их
  // видит в архиве, а автор до сих пор нет — и удалить ему было нечем.
  //
  // Принадлежность выясняет сама база, а не загруженная страница списка.
  // Раньше «сиротой» считался выпуск, которого нет среди 25 загруженных
  // строк, — и действующий архив постарше показывался сиротой, хотя его
  // запись эфира на месте.
  const orphans=await db.select({id:posts.id,title:posts.title,createdAt:posts.createdAt,
    duration:posts.duration,cover:posts.coverKey,description:posts.description})
   .from(posts).leftJoin(liveRecordings,eq(liveRecordings.postId,posts.id))
   .where(and(like(posts.audioKey,'audio/live-%'),isNull(liveRecordings.id)))
   .orderBy(desc(posts.createdAt)).limit(window).all();
  const all=[...rows.map(r=>({...r,cover:!!r.cover,duration:r.duration??0,description:r.description??''})),
   ...orphans.map(p=>({id:p.id,title:p.title,state:'ready',postId:p.id,createdAt:p.createdAt,
    duration:p.duration??0,cover:!!p.cover,description:p.description??''}))];
  all.sort((a,b)=>b.createdAt-a.createdAt);
  // Обе выборки берутся с запасом на offset и режутся уже после слияния:
  // иначе страницы двух источников разъехались бы между собой.
  return result({recordings:all.slice(offset,offset+limit),more:all.length>offset+limit});}
 if(!liveId(id))return result({error:'#err.notFound'},404);
 const recording=await db.select().from(liveRecordings).where(eq(liveRecordings.id,id)).get();
 if(!recording)return result({error:'#err.notFound'},404);
 const post=recording.postId?await db.select().from(posts).where(eq(posts.id,recording.postId)).get():null;
 const privileged=await owner(req);
 if(recording.state==='ready'&&!post?.published&&!privileged)return result({error:'#err.notFound'},404);
 const file=q.get('file');
 if(!file)return result({id,title:recording.title,state:recording.state,ready:!!recording.playlist,postId:recording.postId,
  ...(privileged?{bytes:recording.bytes,received:recording.nextSequence,error:recording.error,listeners:(await db.select().from(peers).where(and(eq(peers.broadcastId,id),gt(peers.heartbeat,Date.now()-90000))).all()).length}:{})});
 // Сорвавшаяся запись — не публикация: автор решает, повторить сборку или
 // удалить её. Слушателю по прямой ссылке её звук не отдаётся (аудит 13
 // декабря); состояние он видит, чтобы плеер понял, что эфир закончился.
 if(!privileged&&recording.state==='failed')return result({error:'#err.notFound'},404);
 // Месячный предел трафика достигнут — слушателям эфир и записи до 1-го числа не отдаём.
 if(!privileged&&trafficPaused())return result({error:'#err.trafficPaused'},503,{'Retry-After':'3600'});
 if(file==='index.m3u8'){
  const peerId=q.get('peer'),token=q.get('token');
  if(peerId&&token){const peer=await db.select().from(peers).where(and(eq(peers.id,peerId),eq(peers.broadcastId,id))).get();if(peer?.tokenHash===await hash(token))await db.update(peers).set({heartbeat:Date.now()}).where(eq(peers.id,peerId));}

  if(!recording.playlist)return result({error:'#err.livePreparing'},503,{'Retry-After':'2'});
  const playlist=await readFile(path.join(/*turbopackIgnore: true*/ liveRoot(),id,recording.playlist),'utf8');
  const generation=recording.playlist.split('/')[0];
  const body=playlist.split('\n').map(line=>line&&!line.startsWith('#')?'?id='+id+'&file='+generation+'/'+line:line).join('\n');
  return new Response(body,{headers:{'Content-Type':'application/vnd.apple.mpegurl','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 }
 if(!/^g-[a-f0-9-]{36}\/seg-\d{6}\.ts$/.test(file))return result({error:'#err.notFound'},404);
 const bytes=await readFile(path.join(/*turbopackIgnore: true*/ liveRoot(),id,file));
 // Суточный предел на адрес (аудит 13 декабря) — как у звука выпусков.
 const waitTraffic=privileged?0:consumeTraffic(req,bytes.length);
 if(waitTraffic)return result({error:'#err.trafficAddress'},429,{'Retry-After':String(waitTraffic)});
 return new Response(bytes,{headers:{'Content-Type':'video/mp2t','Cache-Control':'private, max-age=30','X-Content-Type-Options':'nosniff'}});
}catch{return result({error:'#err.notFound'},404);}}
export async function POST(req:Request){try{
 await requireOwner(req);const q=new URL(req.url).searchParams,id=q.get('id')||'';
 if(!liveId(id))throw new Error('#err.notFound');
 // Удаление записи эфира. Запись эфира живёт только в архиве, в подкасты она
 // не попадает, поэтому удаляем всё разом: саму запись, её рабочие файлы и
 // выпуск, на котором она держится вместе со звуком и обложкой. Иначе автор
 // удалял запись у себя, а у слушателя она оставалась в архиве.
 // Идущий эфир не удаляем: сначала остановить.
 if(q.has('remove')){
  const db=getDb();
  const row=await db.select().from(liveRecordings).where(eq(liveRecordings.id,id)).get()
   // Осиротевшая запись: строки эфира уже нет, остался только выпуск. Для
   // удаления этого достаточно — дальше код работает с postId.
   ??await (async()=>{const p=await db.select().from(posts).where(eq(posts.id,id)).get();
    return p&&p.audioKey&&p.audioKey.startsWith('audio/live-')?{id:p.id,state:'ready',postId:p.id}:undefined;})();
  if(!row)throw new Error('#err.notFound');
  // Занятые состояния — все три, а не одно. Пока эфир принимается, сшивается
  // или перекодируется, воркер держит рабочий каталог открытым: удаление в
  // этот момент возвращало 200 и сносило каталог прямо из-под FFmpeg.
  if(LIVE_BUSY_STATES.includes(row.state))throw new Error('#err.liveActive');
  await db.delete(liveRecordings).where(eq(liveRecordings.id,id)).run();
  rmSync(path.join(/*turbopackIgnore: true*/ liveRoot(),id),{recursive:true,force:true});
  if(row.postId){
   const post=await db.select().from(posts).where(eq(posts.id,row.postId)).get();
   if(post){
    // Сначала снимаем ссылку, потом решаем судьбу файла: обложка этого
    // архива может быть той же, что у соседнего эфира. Ссылки других эфиров
    // больше не обнуляются — это ломало их обложки ради прохождения
    // проверки копии.
    await db.delete(posts).where(eq(posts.id,post.id));
    await unlinkIfUnused(post.audioKey);
    await unlinkIfUnused(post.coverKey);
   }
  }
  return result({ok:true});
 }
 if(q.has('retry')){const db=getDb();const row=await db.select().from(liveRecordings).where(eq(liveRecordings.id,id)).get();if(row?.state!=='failed'||!row.nextSequence)throw new Error('#err.liveSequence');await db.update(liveRecordings).set({state:'closing',error:null}).where(and(eq(liveRecordings.id,id),eq(liveRecordings.state,'failed')));return result({ok:true});}
 const seq=Number(q.get('seq'));if(!Number.isSafeInteger(seq)||seq<0||seq>=14400)throw new Error('#err.liveLimit');
 if(!req.body)throw new Error('#err.uploadEmpty');
 const reader=req.body.getReader(),parts:Uint8Array[]=[];let size=0;
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>1024*1024){await reader.cancel();throw new Error('#err.uploadSize');}parts.push(value);}
 if(!size)throw new Error('#err.uploadEmpty');const bytes=Buffer.concat(parts),digest=createHash('sha256').update(bytes).digest('hex');
 const db=getDb();
 return db.transaction(tx=>{
  const row=tx.select().from(liveRecordings).where(eq(liveRecordings.id,id)).get();if(!row)throw new Error('#err.notFound');
  const dir=path.join(/*turbopackIgnore: true*/ liveRoot(),id,'chunks'),file=path.join(dir,String(seq).padStart(6,'0')+'.webm');
  if(seq<row.nextSequence){if(!existsSync(file)||createHash('sha256').update(readFileSync(file)).digest('hex')!==digest)throw new Error('#err.liveSequence');return result({ok:true,received:row.nextSequence});}
  if(row.state!=='receiving'||seq!==row.nextSequence)throw new Error('#err.liveSequence');
  if(Date.now()-row.createdAt>8*3600000||row.bytes+size>1024**3)throw new Error('#err.liveLimit');
  const fs=statfsSync(liveRoot());if(fs.bavail*fs.bsize<1024**3)throw new Error('#err.liveDisk');
  if(seq===0&&bytes.subarray(0,4).toString('hex')!=='1a45dfa3')throw new Error('#err.uploadType');
  mkdirSync(dir,{recursive:true,mode:0o700});const temp=file+'.tmp';writeFileSync(temp,bytes,{mode:0o600,flush:true});renameSync(temp,file);
  tx.update(liveRecordings).set({nextSequence:seq+1,bytes:row.bytes+size,updatedAt:Date.now()}).where(eq(liveRecordings.id,id)).run();
  tx.update(broadcasts).set({heartbeat:Date.now()}).where(eq(broadcasts.id,id)).run();
  return result({ok:true,received:seq+1});
 });
}catch(e){return failure(e);}}
