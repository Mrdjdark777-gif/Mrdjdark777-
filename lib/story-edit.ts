import {chapterLines,type Picture} from '@/lib/page-text';
import {isPictureLine,pictureLine,pictureOf} from '@/lib/story-pictures.mjs';

/**
 * Иллюстрации в редакторе. Место картинки — строка в тексте, поэтому всякое
 * действие здесь — правка строк. Сам текст автора не меняется ни на знак:
 * добавляются и убираются только метки и пустые строки вокруг них.
 */
export type Chapter={line:number;label:string};
export type Placed={line:number;pic:Picture;
 /** Название главы, над которой стоит картинка, или начало абзаца перед ней. */
 near:string};
const blank=(line:string|undefined)=>line===undefined||!line.trim();
const edge=(line:string|undefined)=>blank(line)||isPictureLine(line!);

/** Главы текста — по тем же правилам, что и в читалке: отдельная строка. */
export function chaptersIn(body:string):Chapter[]{
 return [...chapterLines(body.split('\n'))].map(([line,chapter])=>({line,label:chapter.num?chapter.num+'. '+chapter.title:chapter.title}));
}

export function picturesIn(body:string):Placed[]{
 const lines=body.split('\n'),chapters=chaptersIn(body);
 return lines.flatMap((line,at)=>{
  const pic=pictureOf(line);if(!pic)return [];
  if(pic.place==='chapter')return [{line:at,pic,near:chapters.find(chapter=>chapter.line===headOf(lines,at,chapters))?.label??''}];
  let up=at-1;while(up>=0&&edge(lines[up]))up--;
  return [{line:at,pic,near:up<0?'':lines[up]!.trim().slice(0,60)}];});
}

/** Строка главы, к которой относится картинка главы: под ней или над ней. */
function headOf(lines:string[],at:number,chapters:Chapter[]):number{
 let down=at+1;while(down<lines.length&&blank(lines[down]))down++;
 if(chapters.some(chapter=>chapter.line===down))return down;
 let up=at-1;while(up>=0&&blank(lines[up]))up--;
 return chapters.some(chapter=>chapter.line===up)?up:-1;
}

/** Глава, внутри которой стоит строка; до первой главы — первая. */
export const chapterAt=(chapters:Chapter[],line:number)=>chapters.filter(chapter=>chapter.line<=line).at(-1)??chapters[0];
/** Номер строки, в которой стоит курсор. */
export const lineAt=(body:string,offset:number)=>body.slice(0,offset).split('\n').length-1;

export function insertPicture(body:string,pic:Picture,line:number):string{
 const lines=body.split('\n'),mark=pictureLine(pic);
 if(pic.place==='chapter'){
  lines.splice(line,0,...(blank(lines[line-1])?[]:['']),mark,'');
  return lines.join('\n');
 }
 // Абзац не рвём: картинка встаёт после того, в котором стоит курсор.
 let at=Math.min(Math.max(0,line),lines.length-1);
 if(blank(lines[at]))while(at>0&&blank(lines[at-1]))at--;
 else{while(!blank(lines[at+1])&&at+1<lines.length)at++;at++;}
 lines.splice(at,0,'',mark,...(at<lines.length&&!blank(lines[at])?['']:[]));
 return lines.join('\n');
}

export function removePicture(body:string,line:number):string{
 const lines=body.split('\n');
 if(!isPictureLine(lines[line]??''))return body;
 // Вместе с меткой уходит одна пустая строка — та, что пришла вместе с ней.
 lines.splice(line,blank(lines[line+1])&&line+1<lines.length&&blank(lines[line-1])?2:1);
 return lines.join('\n');
}

/** Переставить или сменить вид. Новое место названо строкой прежнего текста. */
export function movePicture(body:string,placed:Placed,place:Picture['place'],line:number):string{
 // Сначала вставляем, потом убираем старую: номера строк выше новой вставки
 // не сдвигаются, а старую находим по её номеру файла.
 const old=body.split('\n');old[placed.line]=old[placed.line]!+'\u0000';
 const grown=insertPicture(old.join('\n'),{...placed.pic,place},line).split('\n');
 const was=grown.findIndex(text=>text.endsWith('\u0000'));
 grown[was]=grown[was]!.slice(0,-1);
 return removePicture(grown.join('\n'),was);
}
