export interface BoxOfficeRecord {
 id:string; movieId:string; collectionDate:string|null; reportingPeriod:string; releaseDay:number|null;
 territory:string; language:string; currency:'INR'; metric:'worldwide_gross'|'india_net'|'india_gross'|'overseas_gross'|'advance_booking_gross'; scope:'daily'|'cumulative'; amount:number; unit:'crore'; status:'live_estimate'|'early_estimate'|'final'|null; sourceUrl:string; importedAt:string;occupancyPercent?:number|null;tickets?:number|null;shows?:number|null;periodLabel?:string;sourceStatus?:string|null;
}
export interface BoxOfficeMovie {
 source:{id:string;sourceName:string;sourceMovieId:string|null;canonicalUrl:string;verifiedTitle:string;releaseYear:number;releaseDate:string|null;filmeeMovieId:string|null;tmdbId:number|null;posterPath:string|null;availableLanguages?:string[];lastDetailSuccessfulFetch?:string|null;lastSuccessfulFetch:string;sourceUpdatedAt:string|null};
 detailUnavailable?:boolean;records:BoxOfficeRecord[];lastCheckedAt:string;stale:boolean;storage:string;refreshStatus?:'hourly'|'pending';
}
export const BOX_OFFICE_LANGUAGES=['Hindi','Tamil','Telugu','Kannada','Malayalam','English'] as const;
export async function fetchBoxOffice(signal?:AbortSignal,language='Hindi',movie?:string):Promise<BoxOfficeMovie[]> {
 const res=await fetch(`/api/box-office?language=${encodeURIComponent(language)}${movie ? '&movie='+encodeURIComponent(movie) : ''}`,{signal});if(!res.ok) throw new Error('Box office unavailable');
 return (await res.json()).movies;
}
export function crore(amount:number|undefined) {return amount===undefined ? 'Unavailable' : `₹${new Intl.NumberFormat('en-IN',{maximumFractionDigits:20}).format(amount)} cr`;}
export function total(movie:BoxOfficeMovie,metric:BoxOfficeRecord['metric']) {return movie.records.find(r=>r.metric===metric && r.scope==='cumulative' && r.language==='all')?.amount;}
