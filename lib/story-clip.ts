import {execFile} from 'node:child_process';
import {setPriority} from 'node:os';

/**
 * Живая иллюстрация: из присланного клипа — тихая петля для страницы книги.
 *
 * - Звука нет вовсе, а не «громкость ноль»: ролик со звуковой дорожкой забрал
 *   бы у подкаста звук и карточку на экране блокировки.
 * - Стык повтора спрятан: начало клипа наплывает на его конец, и последний
 *   кадр приходит ровно к первому.
 * - Неподвижный рисунок — это первый кадр той же петли. Поэтому картинка,
 *   лист при обороте и начало движения совпадают точка в точку.
 */
export const CLIP_MAX_BYTES=80*1024*1024;
const LONGEST=20,SHORTEST=1.2,SIDE=1440,RATE=24;

const tool=(name:string,args:string[],timeout:number)=>new Promise<string>((resolve,reject)=>{
 const child=execFile(name,args,{timeout,maxBuffer:1<<20},(error,stdout)=>{
  if(!error){resolve(String(stdout));return;}
  reject((error as NodeJS.ErrnoException).code==='ENOENT'?new Error('#err.clipNoTool'):error);});
 // Обработка уступает процессор всему остальному: в это время может идти эфир.
 if(child.pid)try{setPriority(child.pid,15);}catch{/* Нет права — пойдёт как есть. */}
});

type Info={width:number;height:number;seconds:number};
const look=async(file:string):Promise<Info|null>=>{
 const raw=await tool('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height,duration:format=duration','-of','json',file],20000);
 const data=JSON.parse(raw) as {streams?:{width?:number;height?:number;duration?:string}[];format?:{duration?:string}};
 const video=data.streams?.[0];if(!video?.width||!video.height)return null;
 return {width:video.width,height:video.height,seconds:Number(video.duration)||Number(data.format?.duration)||0};
};

// Обрабатываем по одному: два клипа разом заняли бы процессор целиком.
let queue:Promise<unknown>=Promise.resolve();

/** Готовит петлю и её первый кадр. Возвращает настоящий размер результата. */
export function makeClip(source:string,movie:string,still:string):Promise<{w:number;h:number}>{
 const job=queue.then(()=>build(source,movie,still));
 queue=job.catch(()=>{});
 return job;
}

async function build(source:string,movie:string,still:string){
 const info=await look(source).catch(error=>{if(error instanceof Error&&error.message==='#err.clipNoTool')throw error;return null;});
 if(!info)throw new Error('#err.clipInvalid');
 if(info.seconds<SHORTEST)throw new Error('#err.clipShort');
 if(info.seconds>LONGEST)throw new Error('#err.clipLong');
 const fade=Math.min(.8,info.seconds/4),end=info.seconds.toFixed(3);
 // Цвета названы прямо: без этого браузер и рисунок толковали бы их
 // по-разному, и картинка меняла бы тон в миг начала движения.
 const size=`fps=${RATE},scale=w='min(iw,if(gte(iw,ih),${SIDE},-2))':h='min(ih,if(gte(iw,ih),-2,${SIDE}))':out_color_matrix=bt709:out_range=tv:flags=lanczos,scale=trunc(iw/2)*2:trunc(ih/2)*2,setsar=1,format=yuv420p,settb=AVTB`;
 const loop=`[0:v:0]${size},split[a][b];[a]trim=start=${fade.toFixed(3)}:end=${end},setpts=PTS-STARTPTS,fps=${RATE},settb=AVTB[body];`
  +`[b]trim=end=${fade.toFixed(3)},setpts=PTS-STARTPTS,fps=${RATE},settb=AVTB[head];`
  +`[body][head]xfade=transition=fade:duration=${(fade-1/RATE).toFixed(3)}:offset=${Math.max(0,info.seconds-2*fade-1/RATE).toFixed(3)},format=yuv420p[v]`;
 const encode=['-an','-sn','-dn','-map_metadata','-1','-c:v','libx264','-preset','veryfast','-crf','25','-maxrate','2600k','-bufsize','5200k','-pix_fmt','yuv420p',
  '-colorspace','bt709','-color_primaries','bt709','-color_trc','bt709','-color_range','tv','-movflags','+faststart','-threads','2',movie];
 try{await tool('ffmpeg',['-v','error','-nostdin','-y','-i',source,'-filter_complex',loop,'-map','[v]',...encode],110000);}
 catch(error){
  if(error instanceof Error&&error.message==='#err.clipNoTool')throw error;
  throw new Error('#err.clipInvalid');
 }
 await tool('ffmpeg',['-v','error','-nostdin','-y','-i',movie,'-frames:v','1','-vf','scale=in_color_matrix=bt709:in_range=tv:out_range=pc','-q:v','2',still],20000).catch(()=>{throw new Error('#err.clipInvalid');});
 const made=await look(movie);
 if(!made)throw new Error('#err.clipInvalid');
 return {w:made.width,h:made.height};
}
