import {restoreFilters} from '../utils/personalIntent';
import {PersonalTracker} from '../components/PersonalTracker';
import {useState} from 'react';
import {ChevronDown} from 'lucide-react';
import type {BoxOfficeMovie,OverseasRow} from '../services/boxOfficeService';
import {BoxOfficeHero} from './BoxOfficeHero';
import {boxOfficeTimestamp} from '../utils/boxOfficeFreshness';
import {KING_ID,defaultOverseasRegion,overseasMoney,freshOverseasAdvance} from '../utils/overseasAdvance.js';
const number=(value:number)=>new Intl.NumberFormat('en-IN').format(value);
const day=(value:string)=>new Date(value+'T12:00:00Z').toLocaleDateString('en-IN',{day:'numeric',month:'short',timeZone:'UTC'});
function Rows({heading,scope,rows,countLabel='tickets'}:{heading:string;scope:string;rows:OverseasRow[];countLabel?:string}){
 return <details className="bo-card bo-section"><summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3"><span><span className="bo-section-title">{heading}</span><span className="block bo-section-scope">{scope}</span></span><ChevronDown size={16} aria-hidden="true" className="shrink-0 text-muted-foreground"/></summary><ul className="divide-y divide-border/70">{rows.map(row=><li key={row.label} className="flex min-h-16 items-center justify-between gap-3 py-3"><div className="min-w-0"><h3 className="break-words text-sm font-semibold">{row.label}</h3>{row.shows!==null&&<p className="bo-row-sub">{number(row.shows)} shows</p>}</div><div className="shrink-0 text-right"><p className="font-semibold tabular-nums">{number(row.tickets)}</p><p className="bo-row-sub">{countLabel}</p></div></li>)}</ul></details>;
}
export function OverseasAdvanceReport({movie,embedded=false}:{movie:BoxOfficeMovie;embedded?:boolean}){
 const data=movie.overseasAdvance!;
 const [market,setMarket]=useState<string>(()=>restoreFilters(movie.source.id,'overseas')?.market||'worldwide');
 const region=data.regions.find(r=>r.id===market)||defaultOverseasRegion(data)!;
 const king=movie.source.id===KING_ID;
 const delayed=!freshOverseasAdvance(movie);
 const us=region.id==='us',na=region.id==='north-america',world=region.id==='worldwide';
 const breakdown=data.regions.filter(row=>world?!['worldwide','us','ca'].includes(row.id):na&&['us','ca'].includes(row.id));
 const dates=data.dates.map(row=>({...row,label:day(row.label)}));
 const start=data.dates[0]?.label,end=data.dates.at(-1)?.label;
 const detailDates=data.detailScope.split(', ');
 const detailScope=king?'':`${day(detailDates[0])}–${day(detailDates.at(-1)!)} ${detailDates[0].slice(0,4)}`;
 const metrics=[{label:region.countLabel || (world?'Tickets tracked':region.id==='uk'?'Bookings tracked':region.partial?'Tickets · counted minimum':'Tickets sold'),value:number(region.tickets)},...((na||world)?[{label:'Markets tracked',value:String(world?region.countryCount:2)},...(king?[]:[{label:'Show dates',value:number(data.dates.length)}])]:us&&!king?[{label:'Show dates',value:number(data.dates.length)}]:region.shows==null||region.cinemas==null?[]:[{label:'Shows counted',value:number(region.shows!)},{label:'Cinemas counted',value:region.listedCinemas?`${number(region.cinemas!)} of ${number(region.listedCinemas)}`:number(region.cinemas!)}])];
 return <section aria-label="Overseas advance bookings" className={embedded?'mt-5 space-y-4':'space-y-4'}>
  {embedded&&<h3 className="bo-section-title">Overseas bookings</h3>}
  <BoxOfficeHero movie={movie} status={world&&!king?'Worldwide advance booking':'Overseas advance booking'} ariaLabel="Overseas advance summary" label="Estimated ticket value" amount={overseasMoney(region.estimatedGross,region.currency)} metrics={metrics} scope={`${region.label} · ${region.scope}${(world||na||us)&&start&&end?` · ${day(start)}–${day(end)}`:''}`} observedAt={data.fetchedAt} delayed={!!delayed}/>
  <PersonalTracker movie={movie} kind="overseas" market={region.id} countLabel={metrics[0].label} values={[region.estimatedGross,region.tickets,region.shows]}/>
  {delayed&&<p role="status" className="bo-empty px-1">Refresh delayed · Showing saved overseas figures.</p>}
  <section className="bo-card bo-section" aria-label="Overseas market selection"><label className="block"><span className="bo-section-title">Explore overseas bookings</span><span className="bo-select mt-3 block"><span className="sr-only">Overseas market</span><select aria-label="Overseas market" value={region.id} onChange={e=>setMarket(e.target.value)}>{data.regions.map(item=><option key={item.id} value={item.id}>{item.label}</option>)}</select><ChevronDown size={16} aria-hidden="true"/></span></label><p className="bo-empty mt-3">{region.note.replace(/^Boxoffy presales/i,'Presales')}</p></section>
  {breakdown.length>0&&<section className="bo-card bo-section" aria-label={world?king?'Overseas by market':'Worldwide by market':'North America by country'}><h2 className="bo-section-title">{world?'By market':'By country'}</h2>{world&&<p className="bo-section-scope">Estimated values in $</p>}<ul className="divide-y divide-border/70">{breakdown.map(row=>{const amount=world&&row.currency!=='USD'?row.usdEquivalent:row.estimatedGross;return <li className="flex min-h-20 items-center justify-between gap-3 py-3" key={row.id}><div><h3 className="text-sm font-semibold">{row.label}</h3><p className="bo-row-sub">{number(row.tickets)} {row.countLabel ? row.countLabel.toLowerCase() : 'tickets'}{!king&&row.id==='uk'||row.scope.includes('estimate')?' · Source estimate':row.partial?' · Minimum counted':''}</p></div><div className="text-right"><p className="font-semibold tabular-nums">{amount==null?'—':overseasMoney(amount,world?'USD':row.currency)}</p><p className="bo-row-sub">Estimated value</p></div></li>;})}</ul></section>}
  {region.dates&&<Rows heading="By show date" scope={region.datesScope || `${region.label} · ${region.id==='uk'?'Source estimate':'Counted tickets'}`} countLabel={region.countLabel ? 'seats unavailable' : 'tickets'} rows={region.dates.map(row=>({...row,label:day(row.label)}))}/>}
  {!!region.cities?.length&&<Rows heading="Top cities" scope={region.label+' · Source counts may include blocked seats'} countLabel="seats tracked" rows={region.cities}/>}
  {us&&!king&&<><Rows heading="By show date" scope={region.scope.startsWith('Map +')?'United States · Map dates only':'United States · Counted tickets'} rows={dates}/><Rows heading="Languages" scope={`United States · ${data.languageScope || detailScope}`} rows={data.languages}/><Rows heading="Formats" scope={`United States · ${data.formatScope || detailScope}`} rows={data.formats}/><Rows heading="Top markets" scope={`United States · ${detailScope}`} rows={data.cities}/></>}
  <details className="bo-info"><summary>About these figures</summary><div><p>Overseas presales are separate from India collections. Ticket values are estimates, not reported box-office revenue.</p><p>Filmee checked {boxOfficeTimestamp(data.fetchedAt)}.  {king?'Updated '+boxOfficeTimestamp(data.usScanAt)+'.':<>US seat-map snapshot: {boxOfficeTimestamp(data.usScanAt)}. Other markets are the source’s published counts or showtimes; a precise scan time is not provided for them. The US format and market breakdowns cover the dates listed in their source scope. These views overlap and must not be added together. No currency conversion is applied to India totals.</> }</p></div></details>
 </section>;
}
