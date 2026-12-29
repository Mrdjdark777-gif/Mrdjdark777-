import {desc,eq} from 'drizzle-orm';
import {getDb} from '@/db';
import {prompterScripts} from '@/db/schema';
import {failure,owner,readJson,requireOwner,result,BODY_STORY} from '@/lib/server';
import {parseScript,SCRIPT_MAX} from '@/lib/prompter';
/**
 * Сценарии суфлёра автора. Всё закрыто для слушателя, включая чтение, —
 * здесь лежат тексты ещё не вышедших фильмов.
 */
export const dynamic='force-dynamic';
const SCRIPTS_MAX=60;
export async function GET(req:Request){try{
  if(!await owner(req))return result({error:'#err.ownerOnly'},403);
  const id=new URL(req.url).searchParams.get('id'),db=getDb();
  if(id!==null){
    const script=await db.select().from(prompterScripts).where(eq(prompterScripts.id,id)).get();
    return script?result({script}):result({error:'#err.notFound'},404);
  }
  return result({scripts:await db.select({id:prompterScripts.id,title:prompterScripts.title,updatedAt:prompterScripts.updatedAt}).from(prompterScripts).orderBy(desc(prompterScripts.updatedAt))});
}catch(e){return failure(e);}}
export async function POST(req:Request){try{
  await requireOwner(req);const d=await readJson(req,BODY_STORY),db=getDb();
  if(d.action==='delete'){await db.delete(prompterScripts).where(eq(prompterScripts.id,String(d.id??'')));return result({ok:true});}
  if(d.action!=='save')throw new Error('#err.request');
  const title=String(d.title??'').trim(),body=String(d.body??'').trim(),now=Date.now();
  if(!title||title.length>160)throw new Error('#err.titleLength');
  if(body.length>SCRIPT_MAX)throw new Error('#err.scriptTooLong');
  if(!parseScript(body).length)throw new Error('#err.scriptEmpty');
  if(d.id){
    const script=await db.update(prompterScripts).set({title,body,updatedAt:now}).where(eq(prompterScripts.id,String(d.id))).returning().get();
    if(!script)throw new Error('#err.notFound');
    return result({script});
  }
  if((await db.select({id:prompterScripts.id}).from(prompterScripts)).length>=SCRIPTS_MAX)throw new Error('#err.scriptsLimit');
  return result({script:await db.insert(prompterScripts).values({id:crypto.randomUUID(),title,body,createdAt:now,updatedAt:now}).returning().get()});
}catch(e){return failure(e);}}
