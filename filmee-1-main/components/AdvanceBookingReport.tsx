import React, {useMemo, useState} from 'react';
import {ChevronDown} from 'lucide-react';
import type {AdvanceObservation, AdvanceReport, AdvanceRow, BoxOfficeMovie} from '../services/boxOfficeService';

const number=(value:number|null|undefined)=>value==null?'Unavailable':new Intl.NumberFormat('en-IN',{maximumFractionDigits:2}).format(value);
export const advanceGross=(value:number|null|undefined)=>value==null?'Unavailable':value===0?'₹0':`₹${new Intl.NumberFormat('en-IN',{maximumFractionDigits:4}).format(value>=1?value:value>=.01?value*100:value*10000)} ${value>=1?'cr':value>=.01?'lakh':'K'}`;
const observation=(value:AdvanceObservation,excluded:boolean)=>excluded?value.withoutBlocked:value.value;
const title=(language:string)=>language==='all'?'All languages':language[0].toUpperCase()+language.slice(1);
const date=(value:string)=>new Date(`${value}T12:00:00`).toLocaleDateString(undefined,{day:'numeric',month:'short'});
const timestamp=(value:string|null)=>value?new Date(value).toLocaleString(undefined,{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'}):null;
const selectStyle='min-h-11 min-w-0 w-full rounded-xl border border-border bg-card px-3 text-base text-foreground outline-none focus-visible:ring-2 focus-visible:ring-primary';

function Metrics({items}:{items:[string,string][]}) {
 return <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3">{items.map(([name,value])=><div className="min-w-0" key={name}><dt className="text-[11px] text-muted-foreground">{name}</dt><dd className="mt-0.5 break-words text-sm font-semibold tabular-nums">{value}</dd></div>)}</dl>;
}
function Breakdown({heading,scope,rows,excluded,kind}:{heading:string;scope:string;rows:AdvanceRow[];excluded:boolean;kind?:'format'|'band'|'date'}) {
 const [expanded,setExpanded]=useState(false);const [search,setSearch]=useState('');
 const filtered=useMemo(()=>rows.filter(row=>row.label.toLowerCase().includes(search.toLowerCase())),[rows,search]);
 const visible=expanded||search?filtered:filtered.slice(0,5);
 return <details className="group mt-4 rounded-2xl border border-border bg-card px-4 sm:px-5" open={heading==='Languages & formats' || heading==='Cities'}>
  <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-3 py-3 outline-none focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-details-marker]:hidden"><span><span className="block text-base font-bold">{heading}</span><span className="mt-0.5 block text-xs text-muted-foreground">{scope}</span></span><ChevronDown aria-hidden="true" size={18} className="shrink-0 text-primary group-open:rotate-180"/></summary>
  {!rows.length?<p className="border-t border-border py-4 text-sm text-muted-foreground">A {heading.toLowerCase()} breakdown has not been published for this selection.</p>:<>
   {heading==='Cities' && <label className="mb-3 block"><span className="sr-only">Search reported cities</span><input type="search" value={search} onChange={event=>setSearch(event.target.value)} placeholder="Search reported cities" className="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-base outline-none focus-visible:ring-2 focus-visible:ring-primary"/></label>}
   <ul className="divide-y divide-border border-t border-border">{visible.map(row=>{
    const occupancy=observation(row.occupancy,excluded);
    const items:[string,string][]=[];
    if(kind==='band'){items.push(['Shows',number(row.shows)],['Share of shows',row.sharePercent==null?'Unavailable':`${row.sharePercent}%`]);}
    else {
     if(kind==='format' || kind==='date')items.push(['Tickets sold',number(observation(row.tickets,excluded))]);
     items.push(['Shows',number(row.shows)]);
     if(kind!=='format')items.push(['Occupancy',occupancy==null?'Unavailable':`${number(occupancy)}%`]);
     if(row.soldOut!=null)items.push(['Sold-out shows',number(row.soldOut)]);
     if(kind==='format')items.push(['Average ticket price',row.averageTicketPrice==null?'Unavailable':`₹${number(row.averageTicketPrice)}`]);
    }
    return <li key={`${row.label}:${row.language || ''}`} className="py-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="break-words text-sm font-semibold">{row.label}</h3>{row.showDate && <p className="mt-1 text-xs text-muted-foreground">{date(row.showDate)}{row.status?` · ${row.status}`:''}</p>}</div>{kind!=='band' && <p className="shrink-0 text-right text-sm font-semibold tabular-nums">{advanceGross(observation(row.gross,excluded))}</p>}</div><Metrics items={items}/></li>;
   })}</ul>
   {!filtered.length && <p className="py-4 text-sm text-muted-foreground">No matching city in the published breakdown.</p>}
   {filtered.length>5 && !search && <button type="button" onClick={()=>setExpanded(value=>!value)} aria-expanded={expanded} className="min-h-11 w-full border-t border-border py-2 text-sm font-semibold text-primary outline-none focus-visible:ring-2 focus-visible:ring-primary">{expanded?'Show fewer':`Show all ${filtered.length} rows`}</button>}
  </>}
 </details>;
}

export function AdvanceBookingReport({movie,initialLanguage}:{movie:BoxOfficeMovie;initialLanguage:string}) {
 const overall=movie.advanceReport!;
 const reports=[overall,...(movie.advanceDayReports || [])];
 const [period,setPeriod]=useState('all');const [language,setLanguage]=useState(initialLanguage.toLowerCase());const [excluded,setExcluded]=useState(false);
 const report=reports.find(item=>(item.showDate || 'all')===period) || overall;
 const languages=[...new Set([...(movie.source.availableLanguages || []).map(value=>value.toLowerCase()),...(overall.formats || []).map(row=>row.language!).filter(Boolean)])];
 const activeLanguage=languages.includes(language)?language:'all';
 const formats=(report.formats || []).filter(row=>activeLanguage==='all' || row.language===activeLanguage);
 const published=report.languageTotals?.find(row=>row.language===activeLanguage);
 const cities=(report.cities || []).filter(row=>row.language===activeLanguage);
 const sum=(field:'gross'|'tickets'|'shows')=>formats.length && formats.every(row=>field==='shows'?row.shows!=null:observation(row[field],excluded)!=null)?Number(formats.reduce((value,row)=>value+(field==='shows'?row.shows!:observation(row[field],excluded)!),0).toFixed(8)):null;
 const all=activeLanguage==='all';const occupancy=all?observation(report.summary.occupancy,excluded):null;
 const gross=all?observation(report.summary.gross,excluded):(published && observation(published.gross,excluded)) ?? sum('gross');
 const updated=timestamp(report.dataAsOf || report.updatedAt);
 const scope=`${title(activeLanguage)} · ${report.periodLabel}`;
 return <section aria-label="Detailed advance bookings" className="mt-4">
  <div className="rounded-2xl border border-primary/20 bg-card p-4 sm:p-5">
   <h2 className="text-lg font-bold">Advance bookings</h2><p className="mt-1 text-xs text-muted-foreground">India · Online advance sales</p>
   <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2"><label className="min-w-0 text-xs font-medium text-muted-foreground">Show dates<select aria-label="Advance report period" className={`${selectStyle} mt-1`} value={period} onChange={event=>setPeriod(event.target.value)}><option value="all">All dates on sale</option>{reports.filter(item=>item.showDate).map(item=><option key={item.sourceUrl} value={item.showDate!}>{item.periodLabel} · {date(item.showDate!)}</option>)}</select></label><label className="min-w-0 text-xs font-medium text-muted-foreground">Language<select aria-label="Advance report language" className={`${selectStyle} mt-1`} value={activeLanguage} onChange={event=>setLanguage(event.target.value)}><option value="all">All languages</option>{languages.map(item=><option key={item} value={item}>{title(item)}</option>)}</select></label></div>
   <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 text-sm"><input type="checkbox" checked={excluded} onChange={event=>setExcluded(event.target.checked)} className="h-4 w-4 accent-primary"/>Exclude seats blocked by cinemas</label>
   <div className="mt-3 border-t border-border pt-4"><p className="text-xs text-muted-foreground">Advance booking gross · {title(activeLanguage)}</p><p className="mt-1 break-words text-[clamp(1.9rem,9vw,2.35rem)] font-bold tracking-tight tabular-nums">{advanceGross(gross)}</p>
    <Metrics items={[["Tickets sold",number(all?observation(report.summary.tickets,excluded):sum('tickets'))],["Shows",number(all?report.summary.shows:sum('shows'))],...(all?[["Occupancy",occupancy==null?'Unavailable':`${number(occupancy)}%`],["Sold-out shows",number(report.summary.soldOut)]] as [string,string][]:[])]}/>
   </div>
   <p className="mt-4 text-xs leading-relaxed text-muted-foreground">{scope} · {excluded?'Excluding':'Including'} blocked seats{updated?` · Data as of ${updated}`:''}</p>
   {(report.summary.cinemas!=null || report.summary.cities!=null) && <p className="mt-1 text-xs text-muted-foreground">All-language coverage: {number(report.summary.cinemas)} cinemas · {number(report.summary.cities)} cities</p>}
   {!all && <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">Language figures include every reported format. Figures may be rounded. Unpublished values are shown as unavailable.</p>}
   {(movie.advanceReportUnavailable || movie.advanceDayReportsUnavailable) && <p role="status" className="mt-2 text-xs text-muted-foreground">Detailed refresh delayed · Showing the last verified reports.</p>}
  </div>
  <Breakdown key={`formats:${period}:${activeLanguage}`} heading="Languages & formats" scope={scope} rows={formats} excluded={excluded} kind="format"/>
  <Breakdown key={`cities:${period}:${activeLanguage}`} heading="Cities" scope={`${scope} · Top cities; remaining cities grouped as reported`} rows={cities} excluded={excluded}/>
  <Breakdown key={`states:${period}`} heading="States" scope={`All languages · ${report.periodLabel}`} rows={report.states || []} excluded={excluded}/>
  <Breakdown key={`times:${period}`} heading="Show times" scope={`All languages · ${report.periodLabel}`} rows={report.showTimes || []} excluded={excluded}/>
  <Breakdown key={`bands:${period}`} heading="Show availability" scope={`All languages · ${report.periodLabel} · Including blocked seats`} rows={report.fillBands || []} excluded={false} kind="band"/>
  <Breakdown heading="By show date" scope="All languages · All dates on sale" rows={overall.dates || []} excluded={excluded} kind="date"/>
 </section>;
}
