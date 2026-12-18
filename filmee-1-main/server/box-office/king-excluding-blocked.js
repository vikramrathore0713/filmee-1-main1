import {load} from 'cheerio';
import {requestSource} from './source-request.js';
import {trackAdvanceGross} from './tracktollywood-ramayana.js';

// Only fetch numbered dates from the published King report. Day 0 is the
// combined report and is never used to infer individual day figures.
const root='https://filmsdiscourse.com/advance-booking/';
const page=day=>day===0?root+'?f=king':root+'king-day-'+day+'/';
export const KING_DAY_ONE=page(1);
const check=ok=>{if(!ok)throw Object.assign(new Error('Invalid King seat report'),{code:'parser_king_seats'});};
const text=node=>node.text().replace(/\s+/g,' ').trim();
const integer=value=>{
 check(/^\d+(?:,\d{2,3})*$/.test(value));
 const n=Number(value.replaceAll(',',''));
 check(Number.isSafeInteger(n));
 return n;
};

export function parseKingSeats(html,at,day=1){
 check(Number.isInteger(day)&&day>=0&&day<=14);
 const $=load(html),card=$('main article.ab-ticket-film.abx');
 check($('link[rel="canonical"]').attr('href')===page(day) && card.length===1);
 const date=new Date(Date.UTC(2026,11,23+(day||1)));
 const label=date.toLocaleDateString('en-GB',{timeZone:'UTC',weekday:'short'})+', '+date.toLocaleDateString('en-GB',{timeZone:'UTC',day:'numeric',month:'short'});
 let days=[day],scope='shows on '+label;
 if(day===0){
  check(text($('h1'))==='King Total advance booking · India');
  check(text($('.ab-report h2'))==='King advance booking report');
  days=$('.ab-dw-t tbody th a').toArray().map(link=>{
   const n=Number(text($(link)).match(/^Day (\d+)$/)?.[1]);
   check(n>=1&&n<=14&&$(link).attr('href')==='/advance-booking/king-day-'+n+'/');
   return n;
  });
  check(days.length>1 && days.every((n,i)=>n===i+1));
  scope='all '+days.length+' days added up ('+days.map(n=>'Day '+n).join(' + ')+')';
 }else{
  check(text($('h1'))==='King Day '+day+' Advance Booking India · '+scope+' '+date.getUTCFullYear());
  check(text($('.ab-report h2'))==='King Day '+day+' advance booking report');
 }
 check(text(card.find('.abx-when'))==='Tracked shows · '+scope+' · tickets, ATP and PIC are without blocked seats');
 const published=Date.parse($('.ab-report time').attr('datetime'));
 check(Number.isFinite(published)&&published<=Date.parse(at)+60000);
 // Live change indicators sit inside the seat label and can include a percentage.
 card.find('.gr').remove();
 const money=(label,scope)=>{
  const row=card.find('.abx-money .abx-m').filter((_,el)=>text($(el).find('.k'))===label && text($(el).find('.sub'))===scope);
  check(row.length===1);
  return trackAdvanceGross(text(row.find('b.num')));
 };
 const tile=label=>{
  const row=card.find('.abx-tiles > div').filter((_,el)=>text($(el).find('.k'))===label);
  check(row.length===1);
  return row;
 };
 const value=label=>text(tile(label).find('b.num'));
 const gross=money('Gross','without blocked seats'),withBlockedGross=money('Gross','with blocked seats'),net=money('Nett','without blocked seats');
 const tickets=integer(value('Tickets sold')),shows=integer(value('Shows'));
 const cities=integer(text(tile('Shows').find('small')).match(/^in ([\d,]+) cities$/)?.[1]);
 const averageTicketPrice=integer(value('Avg ticket price').match(/^₹([\d,]+)$/)?.[1]);
 const occupancy=Number(value('Occupancy').match(/^([\d.]+)%$/)?.[1]);
 const seatLine=text(card.find('.ab-occ p')).match(/: ([\d,]+) of ([\d,]+)\.$/);
 check(seatLine && integer(seatLine[1])===tickets);
 const seats=integer(seatLine[2]);
 check(gross>=net && withBlockedGross>=gross && tickets>0 && shows>0 && cities>0 && seats>=tickets);
 check(Math.abs(tickets/seats*100-occupancy)<=.051 && Math.abs(gross*1e7/tickets-averageTicketPrice)<=.51+50000/tickets);
 const pic=card.find('.abx-pic');
 check(text(pic.find('.k'))==='PVR · INOX · Cinepolis');
 const chainGross=label=>{
  const row=pic.find('.abx-pic-m span').filter((_,n)=>text($(n)).endsWith(' '+label));
  check(row.length===1);return trackAdvanceGross(text(row.find('b')));
 };
 const chains={tickets:integer(text(pic.find('b.num'))),gross:chainGross('gross'),net:chainGross('nett'),
  ticketShare:Number(text(pic.find('.sub')).match(/^tickets, ([\d.]+)% of all$/)?.[1])};
 check(chains.tickets<=tickets && chains.gross<=gross && chains.net<=net && chains.net<=chains.gross);
 check(Math.abs(chains.tickets/tickets*100-chains.ticketShare)<=.51);
 return {dataAsOf:new Date(published).toISOString(),importedAt:at,day,days,showDate:day?date.toISOString().slice(0,10):null,
  gross,withBlockedGross,net,tickets,shows,cities,averageTicketPrice,occupancy,seats,chains};
}

export async function fetchKingSeats(fetcher,day=1){
 check(Number.isInteger(day)&&day>=0&&day<=14);
 const html=await requestSource(page(day),{fetcher,options:{cache:'no-store',headers:{'Cache-Control':'no-cache'}},deadline:AbortSignal.timeout(16000)});
 return parseKingSeats(html,new Date().toISOString(),day);
}
