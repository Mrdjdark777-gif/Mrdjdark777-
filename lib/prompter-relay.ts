import {FRESH,type PrompterState} from '@/lib/prompter';

/**
 * Общее состояние суфлёра в памяти сервера: ПК отдаёт команду, планшет ждёт её
 * в открытом запросе и получает сразу, без опроса раз в секунду.
 *
 * В базу это не пишется: после перезапуска сервера экраны сами возвращают
 * сюда своё место. Номер версии начинается со времени запуска, поэтому
 * страница, открытая до перезапуска, не примет новое состояние за старое.
 */
type Relay={rev:number;state:PrompterState;/** экран, отдавший команду; пусто — команд ещё не было */from:string;at:number;waiting:Set<()=>void>;seen:Map<string,number>;/** сколько запросов экрана ждут сейчас */open:Map<string,number>};
// globalThis: Next собирает маршруты отдельными модулями, а состояние одно.
const host=globalThis as typeof globalThis&{__ttPrompter?:Relay};
const relay=()=>host.__ttPrompter??={rev:Date.now(),state:FRESH,from:'',at:Date.now(),waiting:new Set(),seen:new Map(),open:new Map()};
/** Одному автору хватает пары экранов; остальное — забытые вкладки. */
const WAITING_MAX=12,GONE_MS=30_000;
const wakeAll=(r:Relay)=>{for(const wake of [...r.waiting])wake();};

/** others — сколько других экранов сейчас на связи: автор видит, подключился ли планшет. */
export function relayNow(me=''){
 const r=relay(),now=Date.now();
 for(const [id,at] of r.seen)if(now-at>GONE_MS)r.seen.delete(id);
 return {rev:r.rev,state:r.state,from:r.from,passed:(now-r.at)/1000,others:[...r.seen.keys()].filter(id=>id!==me).length};
}
/** age — сколько секунд команда ждала отправки: без поправки второй экран отставал бы на это время. */
export function relaySet(state:PrompterState,from:string,age=0){
 const r=relay();r.state=state;r.from=from;r.at=Date.now()-Math.min(10,Math.max(0,age))*1000;r.rev++;
 wakeAll(r);return relayNow(from);
}
/** Отвечает сразу, если версия другая; иначе ждёт команду, но не дольше ms. */
export async function relayWait(rev:number,me:string,ms:number,signal?:AbortSignal){
 const r=relay();
 if(me){const fresh=!r.seen.has(me);r.seen.set(me,Date.now());r.open.set(me,(r.open.get(me)??0)+1);if(fresh)wakeAll(r);}
 if(r.rev===rev&&r.waiting.size<WAITING_MAX&&!signal?.aborted)await new Promise<void>(done=>{
  const wake=()=>{clearTimeout(timer);r.waiting.delete(wake);signal?.removeEventListener('abort',wake);done();};
  const timer=setTimeout(wake,ms);r.waiting.add(wake);signal?.addEventListener('abort',wake);
 });
 if(me){
  const left=(r.open.get(me)??1)-1;if(left>0)r.open.set(me,left);else r.open.delete(me);
  // Запрос оборван и нового от этого экрана нет — экран закрыли. Если новый
  // уже пришёл (переподключение), экран на месте.
  if(signal?.aborted&&!left){r.seen.delete(me);wakeAll(r);}else r.seen.set(me,Date.now());
 }
 return relayNow(me);
}
