import {load} from 'cheerio';
import {KING_PIC_URL} from './king-tracker.js';

function check(ok) {
  if (!ok) throw Object.assign(new Error('Invalid daily national chains'), {code:'parser_king_pic'});
}

// The national split is separate from the page's all-India and all-days totals.
// For sold seats t = [gross INR, net INR, tickets, shows, capacity].
// For blocked-inclusive seats b omits shows, which are shared between views.
export function parseKingPicDays(html, importedAt) {
  const $=load(html);
  const script=$('script#nbo-india[type="application/json"]');
  check($('link[rel="canonical"]').attr('href')===KING_PIC_URL && script.length===1);
  const data=JSON.parse(script.text());
  check(data?.release==='2026-12-24' && Array.isArray(data.days));
  const at=Date.parse(data.at);
  check(Number.isFinite(at) && at<=Date.parse(importedAt)+60_000);
  const dataAsOf=new Date(at).toISOString();
  const reports=[];
  let absent=false;
  for(const day of data.days){
    // A collection or aggregate tab is not a single day's advance report.
    if(day?.adv?.k!=='advance'||!day.adv.in||!/^\d+$/.test(day.slug))continue;
    const n=Number(day.slug);
    if(day.slug!==String(n)||!Number.isSafeInteger(n)||n<1||n>366||day.s!=='day'+n||day.l!=='Day '+n)continue;
    const show=new Date(Date.parse(data.release)+(n-1)*86400000);
    const label=show.toLocaleDateString('en-GB',{timeZone:'UTC',weekday:'short',day:'numeric',month:'short'}).replace(',','');
    if(day.dt!==label||data.days.filter(other=>other?.slug===day.slug).length!==1)continue;
    if(!day.adv.in.n){absent=true;continue;}
    try{
      reports.push(parseChains(day,show.toISOString().slice(0,10),dataAsOf,importedAt));
    }catch(error){
      if(error.code!=='parser_king_pic')throw error;
    }
  }
  check(reports.length || absent);
  return {dataAsOf,importedAt,reports};
}

export function parseKingPic(html,importedAt){
  const opening=parseKingPicDays(html,importedAt).reports.find(row=>row.showDate==='2026-12-24');
  check(opening);
  return opening;
}

function parseChains(day,showDate,dataAsOf,importedAt){
  const india=day.adv.in, pic=india?.n;
  const positive=n=>Number.isSafeInteger(n)&&n>0;
  check(positive(pic?.lo) && Array.isArray(pic.h) && pic.h.length===3 && pic.h.every(row=>Array.isArray(row)&&row.length===10&&row.slice(1).every(n=>Number.isSafeInteger(n)&&n>=0)));
  const labels=new Set(pic.h.map(row=>row[0]));
  check(['PVR','INOX','Cinepolis'].every(name=>labels.has(name)));
  for(const table of [india,pic]){
    check(Array.isArray(table.t)&&table.t.length===5&&table.t.every(positive));
    check(Array.isArray(table.b)&&table.b.length===4&&table.b.every(positive));
    check(table.t[0]>=table.t[1]&&table.b[0]>=table.b[1]&&table.t[2]<=table.t[4]&&table.b[2]<=table.b[3]);
    check([0,1,2].every(i=>table.t[i]<=table.b[i]));
  }
  check(pic.t.every((n,i)=>n<=india.t[i])&&pic.b.every((n,i)=>n<=india.b[i]));
  // Chain-level rupees can be rounded independently, but counts must reconcile.
  for(const [i,n] of [...pic.t,...pic.b].entries()){
    const total=pic.h.reduce((sum,row)=>sum+row[i+1],0);
    check(Math.abs(total-n)<=([0,1,5,6].includes(i)?2:0));
  }
  const metrics=([gross,net,tickets],seats)=>({gross:gross/1e7,net:net/1e7,tickets,seats});
  return {
    showDate,dataAsOf,importedAt,
    shows:pic.t[3],theatres:pic.lo,
    sold:metrics(pic.t,pic.t[4]),inclusive:metrics(pic.b,pic.b[3]),
    trackedTickets:india.t[2],trackedGross:india.b[0]/1e7,
  };
}
