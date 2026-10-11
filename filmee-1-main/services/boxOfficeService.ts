export interface BoxOfficeRecord {
 id:string; movieId:string; collectionDate:string|null; reportingPeriod:string; releaseDay:number|null;
 territory:string; language:string; currency:'INR'; metric:'worldwide_gross'|'india_net'|'india_gross'|'overseas_gross'|'advance_booking_gross'; scope:'daily'|'cumulative'; amount:number; unit:'crore'; status:'live_estimate'|'early_estimate'|'final'|null; sourceUrl:string; importedAt:string;occupancyPercent?:number|null;tickets?:number|null;shows?:number|null;periodLabel?:string;sourceStatus?:string|null;
}
export interface BoxOfficeMovie {
 source:{id:string;sourceName:string;sourceMovieId:string|null;canonicalUrl:string;advanceBookingUrl?:string;advanceOnly?:boolean;verifiedTitle:string;filmeeTitle?:string;releaseYear:number;releaseDate:string|null;filmeeMovieId:string|null;tmdbId:number|null;posterPath:string|null;availableLanguages?:string[];lastDetailSuccessfulFetch?:string|null;lastSuccessfulFetch:string;sourceUpdatedAt:string|null};
 detailUnavailable?:boolean;records:BoxOfficeRecord[];lastCheckedAt:string;stale:boolean;storage:string;refreshStatus?:'hourly'|'pending';
}
export const BOX_OFFICE_LANGUAGES=['Hindi','Tamil','Telugu','Kannada','Malayalam','English'] as const;
export async function fetchBoxOffice(signal?:AbortSignal,language='Hindi',movie?:string):Promise<BoxOfficeMovie[]> {
 const res=await fetch(`/api/box-office?language=${encodeURIComponent(language)}${movie ? '&movie='+encodeURIComponent(movie) : ''}`,{signal});if(!res.ok) throw new Error('Box office unavailable');
 return sortBoxOfficeMovies((await res.json()).movies);
}
export function crore(amount:number|undefined) {return amount===undefined ? 'Unavailable' : `₹${new Intl.NumberFormat('en-IN',{maximumFractionDigits:20}).format(amount)} cr`;}
export function total(movie:BoxOfficeMovie,metric:BoxOfficeRecord['metric']) {return movie.records.find(r=>r.metric===metric && r.scope==='cumulative' && r.language==='all')?.amount;}

export const isUpcomingBoxOfficeMovie=(movie:BoxOfficeMovie,today=new Date().toISOString().slice(0,10))=>Boolean(movie.source.releaseDate && movie.source.releaseDate>today);
export const showsAdvanceSummary=(movie:BoxOfficeMovie)=>movie.source.advanceOnly || isUpcomingBoxOfficeMovie(movie);
export function advanceBookingSummary(movie:BoxOfficeMovie) {
 const dates=new Map<string,Map<string,BoxOfficeRecord>>();
 for(const record of movie.records){
  if(record.metric!=='advance_booking_gross' || record.scope!=='daily' || !record.collectionDate)continue;
  const languages=dates.get(record.collectionDate) || new Map<string,BoxOfficeRecord>();
  languages.set(record.language,record);dates.set(record.collectionDate,languages);
 }
 // An all-language row already includes the language versions for that date.
 const rows=[...dates.values()].flatMap(languages=>languages.has('all') ? [languages.get('all')!] : [...languages.values()]);
 const sum=(field:'amount'|'tickets'|'shows')=>rows.length && rows.every(row=>row[field]!=null) ? rows.reduce((value,row)=>value+(row[field] as number),0) : undefined;
 return {amount:sum('amount'),tickets:sum('tickets'),shows:sum('shows'),dates:dates.size};
}

export function sortBoxOfficeMovies(movies:BoxOfficeMovie[],today=new Date().toISOString().slice(0,10)) {
 // Active advance trackers must not be buried beyond the first 30 released films.
 const group=(movie:BoxOfficeMovie)=>{const date=movie.source.releaseDate;return !date || !/^2026-\d{2}-\d{2}$/.test(date) ? 3 : date<=today ? 1 : movie.source.advanceBookingUrl ? 0 : 2;};
 return [...movies].sort((a,b)=>group(a)-group(b) || (group(a)===1 ? (b.source.releaseDate || '').localeCompare(a.source.releaseDate || '') : group(a)<3 ? (a.source.releaseDate || '').localeCompare(b.source.releaseDate || '') : 0) || (a.source.filmeeTitle || a.source.verifiedTitle).localeCompare(b.source.filmeeTitle || b.source.verifiedTitle));
}

export const boxOfficeTitle=(movie:BoxOfficeMovie)=>movie.source.filmeeTitle || movie.source.verifiedTitle;
