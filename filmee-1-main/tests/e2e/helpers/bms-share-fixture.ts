import type {Page} from '@playwright/test';
export const bmsShareNow=new Date('2026-10-14T12:00:00Z');
const base={upcoming:true,observedAt:'2026-10-14T03:42:01.000Z',releaseDate:'2026-12-16'};
export const bmsShareMovies=[
 {...base,movieId:'1003596',eventId:'ET00439706',title:'Avengers: Doomsday',posterPath:'/avengers.jpg',totalInterested:383000,dailyGain:2000,weeklyGain:16000},
 {...base,movieId:'1235057',eventId:'ET00384768',title:'Love & War',posterPath:'/love.jpg',totalInterested:207000,dailyGain:0,weeklyGain:1000},
 {...base,movieId:'656908',eventId:'ET00451914',title:'Ramayana',posterPath:'/ramayana.jpg',totalInterested:161000,dailyGain:3000,weeklyGain:11000,releaseDate:'2026-11-05'},
 {...base,movieId:'881903',eventId:'ET00452121',title:'Spirit',posterPath:'/spirit.jpg',totalInterested:151000,dailyGain:0,weeklyGain:1000,releaseDate:null},
 {...base,movieId:'1475768',eventId:'ET00452351',title:'Maatrubhumi: May War Rest in Peace',posterPath:'/maatrubhumi.jpg',totalInterested:119000,dailyGain:0,weeklyGain:0,releaseDate:null},
 {...base,movieId:'1145110',eventId:'ET00455480',title:'King',posterPath:'/king.jpg',totalInterested:92900,dailyGain:200,weeklyGain:1200,releaseDate:'2026-12-24'},
];
export const bmsSharePayload={schemaVersion:1,preparedAt:bmsShareNow.toISOString(),sourceUpdatedAt:base.observedAt,status:'available',movies:bmsShareMovies,windowDays:120};
export async function bmsShareSetup(page:Page,payload:any=bmsSharePayload){
 await page.clock.install({time:bmsShareNow});await page.emulateMedia({reducedMotion:'reduce'});await page.route('https://**/*',r=>r.abort());
 await page.route('**/components/AuthProvider.tsx*',r=>r.fulfill({contentType:'application/javascript',body:'export const useAuth=()=>({user:null,loading:false});'}));
 await page.route('https://image.tmdb.org/t/p/**',r=>r.fulfill({headers:{'Access-Control-Allow-Origin':'*'},contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="240" height="360"><rect width="240" height="360" fill="#3d4c69"/><circle cx="120" cy="140" r="70" fill="#827297"/></svg>'}));
 await page.route('**/api/bookmyshow-interests?tracker=1',r=>r.fulfill({json:payload}));
 await page.addInitScript(()=>{
  (window as any).__bmsText=[];(window as any).__bmsRenders=0;(window as any).__bmsShares=[];(window as any).__copiedBms='';
  // OS share sheets cannot open in headless runs; exercise the download fallback
  // by default and install native payload spies in the dedicated share tests.
  Object.defineProperty(navigator,'share',{configurable:true,value:undefined});
  Object.defineProperty(navigator,'canShare',{configurable:true,value:undefined});
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async(value:string)=>{(window as any).__copiedBms=value;}}});
  const original=CanvasRenderingContext2D.prototype.fillText;
  CanvasRenderingContext2D.prototype.fillText=function(value,x,y,...args){if(this.canvas.width===1080){const m=this.measureText(value);(window as any).__bmsText.push({value,x:this.textAlign==='right'?x-m.width:x,y,width:m.width,top:y-m.actualBoundingBoxAscent,bottom:y+m.actualBoundingBoxDescent,font:this.font,color:String(this.fillStyle)});}return original.call(this,value,x,y,...args);};
  const toBlob=HTMLCanvasElement.prototype.toBlob;HTMLCanvasElement.prototype.toBlob=function(...args){if(this.width===1080)(window as any).__bmsRenders++;return toBlob.apply(this,args);};
 });
 await page.goto('/tests/e2e/fixtures/bms-tracker.html');
}
