import {load} from 'cheerio';
import {KING_PIC_URL} from './king-tracker.js';

function check(ok) {
  if (!ok) throw Object.assign(new Error('Invalid opening-day national chains'), {code:'parser_king_pic'});
}

// The national split is separate from the page's all-India and all-days totals.
// For sold seats t = [gross INR, net INR, tickets, shows, capacity].
// For blocked-inclusive seats b omits shows, which are shared between views.
export function parseKingPic(html, importedAt) {
  const $=load(html);
  const script=$('script#nbo-india[type="application/json"]');
  check($('link[rel="canonical"]').attr('href')===KING_PIC_URL && script.length===1);
  const data=JSON.parse(script.text());
  check(data?.release==='2026-12-24' && Array.isArray(data.days));
  const days=data.days.filter(day=>day?.slug==='1');
  const day=days[0];
  check(days.length===1 && day.s==='day1' && day.l==='Day 1' && day.dt==='Thu 24 Dec' && day.adv?.k==='advance');
  const at=Date.parse(data.at);
  check(Number.isFinite(at) && at<=Date.parse(importedAt)+60_000);
  const india=day.adv.in, pic=india?.n;
  const positive=n=>Number.isSafeInteger(n)&&n>0;
  check(positive(pic?.lo) && Array.isArray(pic.h) && pic.h.length===3);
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
    showDate:data.release,dataAsOf:new Date(at).toISOString(),importedAt,
    shows:pic.t[3],theatres:pic.lo,
    sold:metrics(pic.t,pic.t[4]),inclusive:metrics(pic.b,pic.b[3]),
    trackedTickets:india.t[2],trackedGross:india.b[0]/1e7,
  };
}
