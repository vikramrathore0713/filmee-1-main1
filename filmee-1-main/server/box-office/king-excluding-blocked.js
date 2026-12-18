import {load} from 'cheerio';
import {requestSource} from './source-request.js';
import {trackAdvanceGross} from './tracktollywood-ramayana.js';

// The film landing page combines all sale dates once Day 2 opens.
// Pin this report to the opening day and verify its scope below.
export const KING_DAY_ONE='https://filmsdiscourse.com/advance-booking/king-day-1/';
const check=ok=>{if(!ok)throw Object.assign(new Error('Invalid King opening-day seat report'),{code:'parser_king_seats'});};
const text=node=>node.text().replace(/\s+/g,' ').trim();
const integer=value=>{
 check(/^\d+(?:,\d{2,3})*$/.test(value));
 const n=Number(value.replaceAll(',',''));
 check(Number.isSafeInteger(n));
 return n;
};

export function parseKingSeats(html,at){
 const $=load(html),card=$('main article.ab-ticket-film.abx');
 check($('link[rel="canonical"]').attr('href')===KING_DAY_ONE && card.length===1);
 check(text($('h1'))==='King Day 1 Advance Booking India · shows on Thu, 24 Dec 2026');
 check(text($('.ab-report h2'))==='King Day 1 advance booking report');
 check(text(card.find('.abx-when'))==='Tracked shows · shows on Thu, 24 Dec · tickets, ATP and PIC are without blocked seats');
 const published=Date.parse($('.ab-report time').attr('datetime'));
 check(Number.isFinite(published)&&published<=Date.parse(at)+60000);
 // Live change indicators sit inside the seat label and can include a percentage.
 card.find('.abx-money .sub .gr').remove();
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
 return {dataAsOf:new Date(published).toISOString(),importedAt:at,showDate:'2026-12-24',
  gross,withBlockedGross,net,tickets,shows,cities,averageTicketPrice,occupancy,seats,chains};
}

export async function fetchKingSeats(fetcher){
 const html=await requestSource(KING_DAY_ONE,{fetcher,deadline:AbortSignal.timeout(18000),
  options:{headers:{Accept:'text/html','User-Agent':'Filmee-BMS-Tracker/1.0'}}});
 return parseKingSeats(html,new Date().toISOString());
}
