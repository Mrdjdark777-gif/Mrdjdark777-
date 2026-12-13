import {liveListenerLimit,liveSeatsPerAddress,requireRecordingCapacity} from '@/lib/live-recording';
import {addressKey,consumeLiveJoin} from '@/lib/rate-limit';
import {enqueueNotice,siteOrigin} from '@/lib/push';
import { and, desc, eq, gt, lt ,isNotNull} from 'drizzle-orm';
import { getDb } from '@/db';
import { liveRecordings, broadcasts, peers } from '@/db/schema';
import { BODY_LIVE, bucket, failure, hash, originCheck, readJson, requireOwner, result, userId } from '@/lib/server';
export async function GET(req: Request){try{
  const q=new URL(req.url).searchParams,db=getDb();
  if(q.has('status')){const live=await db.select({id:broadcasts.id,title:broadcasts.title,description:broadcasts.description,startedAt:liveRecordings.createdAt,coverKey:broadcasts.coverKey}).from(broadcasts).leftJoin(liveRecordings,eq(liveRecordings.id,broadcasts.id)).where(and(eq(broadcasts.active,1),gt(broadcasts.heartbeat,Date.now()-90000))).orderBy(desc(broadcasts.heartbeat)).get();return result({live:live?{id:live.id,title:live.title,description:live.description,startedAt:live.startedAt,cover:!!live.coverKey}:null});}
  if(q.get('host')){await requireOwner(req);const b=await db.select().from(broadcasts).where(eq(broadcasts.id,q.get('host')!)).get();return result({active:!!b?.active,peers:await db.select({id:peers.id,offer:peers.offer,answer:peers.answer,heartbeat:peers.heartbeat}).from(peers).where(and(eq(peers.broadcastId,q.get('host')!),gt(peers.heartbeat,Date.now()-90000)))});}
  const p=await db.select().from(peers).where(eq(peers.id,q.get('peer')??'')).get();
  if(!p||p.tokenHash!==await hash(req.headers.get('x-peer-token')??''))return result({error:'#err.sessionGone'},404);
  const live=await db.select().from(broadcasts).where(eq(broadcasts.id,p.broadcastId)).get();return result({answer:p.answer,active:!!live?.active&&live.heartbeat>Date.now()-90000});
}catch(e){return failure(e);}}
export async function POST(req: Request){try{
  originCheck(req);const d=await readJson(req,BODY_LIVE),db=getDb(),now=Date.now();
  if(['start','stop','heartbeat','answer'].includes(String(d.action))){
    await requireOwner(req);
    if(d.action==='start'){
      if(d.transport==='hls')await requireRecordingCapacity();
      if(!String(d.title??'').trim())throw new Error('#err.liveTitle');
      const current=await db.select().from(broadcasts).where(and(eq(broadcasts.active,1),gt(broadcasts.heartbeat,now-90000))).get();if(current)throw new Error('#err.liveBusy');
      await db.update(broadcasts).set({active:0});await db.delete(peers);
      let coverKey=String(d.coverKey??'').trim()||null;
      if(coverKey){if(!coverKey.startsWith('cover/'))throw new Error('#err.coverUpload');const obj=await bucket().head(coverKey);if(!obj||obj.customMetadata?.owner!==userId(req))throw new Error('#err.coverNotFound');}
      // Обложку выбирают не каждый раз. Если её не приложили, берём ту, что
      // была на прошлом эфире: иначе запись уходит в архив с логотипом вместо
      // картинки, и автор узнаёт об этом уже после эфира.
      if(!coverKey){
       const last=await db.select({coverKey:broadcasts.coverKey}).from(broadcasts)
        .where(isNotNull(broadcasts.coverKey)).orderBy(desc(broadcasts.heartbeat)).get();
       if(last?.coverKey&&await bucket().head(last.coverKey))coverKey=last.coverKey;
      }
      const id=crypto.randomUUID();await db.insert(broadcasts).values({id,title:String(d.title).slice(0,160),description:String(d.description??'').slice(0,2000),ownerId:userId(req)!,heartbeat:now,active:1,coverKey});if(d.transport==='hls')await db.insert(liveRecordings).values({id,ownerId:userId(req)!,title:String(d.title).slice(0,160),createdAt:now,updatedAt:now});enqueueNotice('live:'+id,1,{titleKey:'push.liveTitle',body:String(d.title).slice(0,160),url:'/?mode=listen&view=live&broadcast='+id,tag:'live:'+id},siteOrigin(req),120);return result({id});
    }
    // Причина нужна, когда эфир обрывает сама студия: у сервера в этом случае
    // нет ничего, кроме факта остановки, и «эфир прервался сам» оставался без
    // объяснения. Воркер печатает её в журнал и очищает поле, закрыв запись.
    if(d.action==='stop'){
      const reason=typeof d.reason==='string'&&d.reason.trim()?d.reason.trim().slice(0,200):null;
      await db.update(liveRecordings).set(reason?{state:'closing',error:reason}:{state:'closing'}).where(and(eq(liveRecordings.id,String(d.id)),eq(liveRecordings.state,'receiving')));
      await db.update(broadcasts).set({active:0}).where(eq(broadcasts.id,String(d.id)));return result({ok:true});
    }
    if(d.action==='heartbeat'){const b=await db.select().from(broadcasts).where(eq(broadcasts.id,String(d.id))).get();if(!b?.active)return result({error:'#err.liveGone'},409);await db.update(broadcasts).set({heartbeat:now}).where(eq(broadcasts.id,String(d.id)));if(Array.isArray(d.connected)){for(const id of d.connected.slice(0,liveListenerLimit())){if(typeof id==='string')await db.update(peers).set({heartbeat:now}).where(and(eq(peers.id,id),eq(peers.broadcastId,b.id)));}}await db.delete(peers).where(lt(peers.heartbeat,now-60000));return result({ok:true});}
    if(String(d.answer??'').length>40000)throw new Error('#err.badAnswer');await db.update(peers).set({answer:String(d.answer)}).where(eq(peers.id,String(d.peer)));return result({ok:true});
  }
  if(d.action==='join'){
    const live=await db.select().from(broadcasts).where(eq(broadcasts.id,String(d.id))).get();if(!live?.active||live.heartbeat<now-90000)throw new Error('#err.liveGone');
    const hls=await db.select().from(liveRecordings).where(eq(liveRecordings.id,live.id)).get();
    const offer=hls?'hls':String(d.offer??'');if(offer.length>40000)throw new Error('#err.badOffer');const parsed=hls?{type:'offer',sdp:''}:JSON.parse(offer);if(parsed.type!=='offer'||typeof parsed.sdp!=='string')throw new Error('#err.badOffer');
    const id=crypto.randomUUID(),token=crypto.randomUUID(),tokenHash=await hash(token);
    // Счёт мест и занятие места — одна операция. Раздельно они пропускали
    // больше слушателей, чем разрешено: несколько одновременных входов
    // успевали посчитать свободные места до того, как первый из них его
    // занял. Предел этот бережёт сервер, а не выручку, и прямую раздачу HLS
    // он не ограничивает — см. lib/live-recording.ts.
    //
    // Места считаются ещё и по адресу (13 декабря, аудит): иначе один скрипт
    // занимал все места и продлевал их, а слушатели видели «эфир заполнен».
    const wait=consumeLiveJoin(req);
    if(wait)return result({error:'#err.liveJoinLimited'},429,{'Retry-After':String(wait)});
    const limit=liveListenerLimit(),perAddress=liveSeatsPerAddress(),address=addressKey(req,'live-seat');
    const taken=db.transaction(tx=>{
     const active=tx.select({id:peers.id,addressKey:peers.addressKey}).from(peers)
      .where(and(eq(peers.broadcastId,live.id),gt(peers.heartbeat,now-90000))).all();
     if(active.length>=limit)return 'full';
     if(address&&active.filter(p=>p.addressKey===address).length>=perAddress)return 'address';
     tx.insert(peers).values({id,broadcastId:live.id,tokenHash,offer,heartbeat:now,addressKey:address}).run();
     return 'ok';
    });
    if(taken==='full')throw new Error('#err.liveFull');
    if(taken==='address')throw new Error('#err.liveAddressFull');
    return result({id,token});
  }
  const p=await db.select().from(peers).where(eq(peers.id,String(d.peer))).get();if(!p||p.tokenHash!==await hash(String(d.token??'')))return result({error:'#err.sessionGone'},404);
  if(d.action==='leave')await db.delete(peers).where(eq(peers.id,p.id));else await db.update(peers).set({heartbeat:now}).where(eq(peers.id,p.id));return result({ok:true});
}catch(e){return failure(e);}}
