import {trackerTotalLabel} from './bmsTracker.js';
import type {TrackerMovie,TrackerSort} from '../services/bmsTrackerService';
import {loadImage,loadFirstImage,loadShareFonts,REVIEW_SHARE_FORMATS} from './reviewShareCard';
import {drawBrand,wrapReviewShareText} from './reviewShareLayout';

export interface BmsShareSnapshot {movies:TrackerMovie[];sort:TrackerSort;preparedAt:string;stale:boolean;}
export const BMS_SHARE_LABELS:Record<TrackerSort,string>={daily:'Today’s biggest gainers',weekly:'7-day biggest gainers',total:'Most interested'};
export const bmsTrackerShareUrl=(sort:TrackerSort)=>`https://www.filmeeweb.com/bms-tracker${sort==='daily'?'':`?sort=${sort}`}`;
export const BMS_SHARE_TEXT='🎬 What’s gaining hype on BookMyShow?\n\nCheck the latest BMS Interest rankings on Filmee.';
const FONT='"Manrope", sans-serif';
const COLORS={background:'#0b0b0f',surface:'#141218',border:'#28232f',ink:'#f5f3f8',muted:'#a29baa',mint:'#98d8b8',lavender:'#bca6ec'};
const numbers=new Intl.NumberFormat('en-IN');
const dateFormatter=new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'UTC'});
export const bmsShareGain=(value:number|null)=>value===null?'—':`${value>=0?'+':'−'}${numbers.format(Math.abs(value))}`;
export interface PreparedBmsShareImage {exportFile:(exportedAt?:Date)=>File;}
const cache=new Map<string,Promise<PreparedBmsShareImage>>();
function rounded(ctx:CanvasRenderingContext2D,x:number,y:number,w:number,h:number,r:number){ctx.beginPath();ctx.moveTo(x+r,y);ctx.arcTo(x+w,y,x+w,y+h,r);ctx.arcTo(x+w,y+h,x,y+h,r);ctx.arcTo(x,y+h,x,y,r);ctx.arcTo(x,y,x+w,y,r);ctx.closePath();}
function text(ctx:CanvasRenderingContext2D,value:string,x:number,y:number,size:number,color:string,weight=500){ctx.font=`${weight} ${size}px ${FONT}`;ctx.fillStyle=color;ctx.fillText(value,x,y);}
function titleLines(ctx:CanvasRenderingContext2D,title:string,release:string){
 ctx.font=`500 21px ${FONT}`;const date=ctx.measureText(release),gap=10;
 for(const size of [34,32,30,28,26]){
  ctx.font=`600 ${size}px ${FONT}`;const lines=wrapReviewShareText(ctx,title.replace(/\s+/g,' '),402),metrics=lines.map(line=>ctx.measureText(line));
  const ascent=Math.max(...metrics.map(m=>m.actualBoundingBoxAscent)),descent=Math.max(...metrics.map(m=>m.actualBoundingBoxDescent)),lineHeight=size+3;
  const height=ascent+descent+(lines.length-1)*lineHeight+gap+date.actualBoundingBoxAscent+date.actualBoundingBoxDescent;
  if(lines.length<=3 && height<=108)return {size,lines,lineHeight,height,ascent,descent,dateAscent:date.actualBoundingBoxAscent,gap};
 }
 throw new Error('A movie title is too long for this square image. Copy the tracker link instead.');
}
export function drawBmsTrackerShareImage(ctx:CanvasRenderingContext2D,snapshot:BmsShareSnapshot,posters:HTMLImageElement[],mark:HTMLImageElement){
 ctx.fillStyle=COLORS.background;ctx.fillRect(0,0,1080,1080);ctx.textBaseline='alphabetic';ctx.textAlign='left';ctx.letterSpacing='0px';
 // Restrained atmosphere, behind the editorial content rather than across the rows.
 const atmosphere=ctx.createRadialGradient(1010,10,0,1010,10,410);atmosphere.addColorStop(0,'#21162f');atmosphere.addColorStop(1,COLORS.background);ctx.fillStyle=atmosphere;ctx.fillRect(0,0,1080,280);
 drawBrand(ctx,{poster:null,avatar:null,mark},44,30,64,'dark');
 ctx.save();ctx.translate(994,39);ctx.strokeStyle=COLORS.lavender;ctx.lineWidth=3;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();ctx.moveTo(0,22);ctx.lineTo(10,12);ctx.lineTo(17,18);ctx.lineTo(30,5);ctx.moveTo(19,5);ctx.lineTo(30,5);ctx.lineTo(30,16);ctx.stroke();ctx.restore();
 ctx.textAlign='right';text(ctx,'FILMEE EXPORT',982,54,15,COLORS.muted,600);ctx.textAlign='left';
 ctx.font=`800 92px ${FONT}`;ctx.fillStyle=COLORS.ink;ctx.fillText('BMS',44,183);const headingWidth=ctx.measureText('BMS').width;ctx.fillStyle=COLORS.lavender;ctx.fillText(' Interest',44+headingWidth,183);
 text(ctx,'Top 5 upcoming films on BookMyShow',44,227,28,COLORS.muted);
 text(ctx,BMS_SHARE_LABELS[snapshot.sort],44,260,20,COLORS.lavender,600);
 if(snapshot.stale){ctx.textAlign='right';text(ctx,'Last saved update',1036,260,18,COLORS.muted);ctx.textAlign='left';}
 snapshot.movies.forEach((movie,index)=>{
  const y=282+index*136;rounded(ctx,40,y,1000,124,20);ctx.fillStyle=COLORS.surface;ctx.fill();ctx.strokeStyle=COLORS.border;ctx.lineWidth=1;ctx.stroke();
  text(ctx,`#${index+1}`,62,y+70,23,COLORS.muted,600);
  const image=posters[index],px=112,py=y+8,pw=72,ph=108;
  ctx.save();rounded(ctx,px,py,pw,ph,10);ctx.clip();const scale=Math.max(pw/image.naturalWidth,ph/image.naturalHeight),sw=pw/scale,sh=ph/scale;ctx.drawImage(image,(image.naturalWidth-sw)/2,(image.naturalHeight-sh)/2,sw,sh,px,py,pw,ph);ctx.restore();
  const release=movie.releaseDate?dateFormatter.format(new Date(movie.releaseDate+'T00:00:00Z')):'Release date TBA';
  const {size,lines,lineHeight,height,ascent,descent,dateAscent,gap}=titleLines(ctx,movie.title,release),top=y+(124-height)/2,baseline=top+ascent;
  lines.forEach((line,i)=>text(ctx,line,204,baseline+i*lineHeight,size,COLORS.ink,600));
  text(ctx,release,204,baseline+(lines.length-1)*lineHeight+descent+gap+dateAscent,21,COLORS.muted);
  ctx.strokeStyle=COLORS.border;ctx.beginPath();ctx.moveTo(630,y+23);ctx.lineTo(630,y+101);ctx.stroke();
  const value=trackerTotalLabel(movie),rightX=660,rightWidth=354;
  ctx.font=`750 40px ${FONT}`;const countWidth=ctx.measureText(value).width;
  if(countWidth>rightWidth)throw new Error('An interest count is too long for this square image. Copy the tracker link instead.');
  ctx.font=`500 20px ${FONT}`;const beside=countWidth+12+ctx.measureText('interested').width<=rightWidth;
  text(ctx,value,rightX,y+(beside?48:39),40,COLORS.ink,750);
  text(ctx,'interested',beside?rightX+countWidth+12:rightX,beside?y+46:y+63,20,COLORS.muted);
  const daily=`${movie.gainApproximate&&movie.dailyGain!==null?'≈':''}${bmsShareGain(movie.dailyGain)} today`,weekly=`${movie.gainApproximate&&movie.weeklyGain!==null?'≈':''}${bmsShareGain(movie.weeklyGain)} 7D`;
  ctx.font=`600 25px ${FONT}`;const dailyWidth=ctx.measureText(daily).width,weeklyWidth=ctx.measureText(weekly).width;
  const inline=dailyWidth+weeklyWidth+32<=rightWidth;
  const gainsY=y+(beside?87:86);
  text(ctx,daily,rightX,gainsY,25,movie.dailyGain===null?COLORS.muted:COLORS.mint,600);
  if(inline){text(ctx,'·',rightX+dailyWidth+12,gainsY,25,COLORS.muted);text(ctx,weekly,rightX+dailyWidth+32,gainsY,25,movie.weeklyGain===null?COLORS.muted:COLORS.lavender,600);}
  else{text(ctx,weekly,rightX,gainsY+25,25,movie.weeklyGain===null?COLORS.muted:COLORS.lavender,600);}
 });
 text(ctx,'Source: BookMyShow interest',44,995,21,COLORS.muted);
 text(ctx,'Explore more on Filmee',44,1032,22,COLORS.lavender,600);
 ctx.textAlign='right';text(ctx,'filmeeweb.com',1036,1032,26,COLORS.ink,700);ctx.textAlign='left';
}
async function render(snapshot:BmsShareSnapshot){
 if(!snapshot.movies.length || snapshot.movies.length>5 || !Number.isFinite(Date.parse(snapshot.preparedAt)))throw new Error('No tracker figures are ready to share yet.');
 await loadShareFonts();
 if(document.fonts && !document.fonts.check('800 42px Manrope'))throw new Error('The image font could not load. Try again.');
 const [mark,...posters]=await Promise.all([loadImage('/filmee-mark.svg'),...snapshot.movies.map(movie=>loadFirstImage([movie.posterPath || undefined,movie.posterPath?`https://image.tmdb.org/t/p/w342${movie.posterPath}`:undefined],{tmdbArtwork:true}))]);
 try{
  if(!mark)throw new Error('The Filmee logo could not load. Try again.');
  if(posters.some(poster=>!poster))throw new Error('A movie poster could not load. Try again, or copy the tracker link.');
  const canvas=document.createElement('canvas');canvas.width=REVIEW_SHARE_FORMATS.square.width;canvas.height=REVIEW_SHARE_FORMATS.square.height;
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('Image creation is unavailable on this device.');
  drawBmsTrackerShareImage(ctx,snapshot,posters.map(p=>p!.image),mark.image);
  // Keep artwork and layout ready before the tap. Stamp/encode synchronously so
  // iOS native sharing retains user activation and every export gets tap time.
  return {exportFile:(exportedAt=new Date())=>{
   const output=document.createElement('canvas');output.width=1080;output.height=1080;
   const context=output.getContext('2d');if(!context)throw new Error('Image creation is unavailable on this device.');
   context.drawImage(canvas,0,0);context.textAlign='right';context.textBaseline='alphabetic';
   text(context,new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric',timeZone:'Asia/Kolkata'}).format(exportedAt),1036,86,23,COLORS.lavender,600);
   text(context,new Intl.DateTimeFormat('en-IN',{hour:'numeric',minute:'2-digit',timeZone:'Asia/Kolkata'}).format(exportedAt)+' IST',1036,116,18,COLORS.muted);
   const encoded=output.toDataURL('image/png').split(',')[1];if(!encoded)throw new Error('Image creation failed.');
   const bytes=Uint8Array.from(atob(encoded),c=>c.charCodeAt(0));
   return new File([bytes],bmsTrackerShareFileName(snapshot,exportedAt),{type:'image/png'});
  }};
 }finally{mark?.release();posters.forEach(p=>p?.release());}
}
/** Cache artwork/layout only; export timestamps are never cached. */
export function prepareBmsTrackerShareImage(snapshot:BmsShareSnapshot){
 const key=JSON.stringify(snapshot),previous=cache.get(key);if(previous)return previous;
 const request=render(snapshot).catch(error=>{if(cache.get(key)===request)cache.delete(key);throw error;});
 if(cache.size>=6)cache.delete(cache.keys().next().value!);cache.set(key,request);return request;
}
export function bmsTrackerShareFileName(snapshot:BmsShareSnapshot,exportedAt=new Date()){
 const date=new Intl.DateTimeFormat('en-CA',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Asia/Kolkata'}).format(exportedAt);
 return `filmee-bms-${snapshot.sort}-${date}.png`;
}
