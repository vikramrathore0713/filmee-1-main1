import {isKingIndia} from './kingAdvance.js';
import {validOverseasAdvance} from './overseasAdvance.js';
import { BOX_OFFICE_FILTERS, sortBoxOfficeMovies, type BoxOfficeMovie } from '../services/boxOfficeService';
import { readLocalStorage, removeLocalStorage, writeLocalStorage } from './browserStorage';
import { keepNewerBoxOfficeFigures } from './advanceReportFreshness';

const PREFIX = 'filmee_box_office_v1:';
const FRESH_MS = 15 * 60 * 1000;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_SIZE = 1_000_000;
const DETAILS_KEY='filmee_box_office_details_v1';
interface Entry { savedAt: number; movies: BoxOfficeMovie[] }
const memory = new Map<string, Entry>();
const listeners = new Map<string, Set<() => void>>();
const missingDetails = new Set<string>();
const keyFor = (language: string, movie?: string) => `${language}:${movie || 'catalog'}`;
function validReport(value: any): boolean {
 const number=(n:unknown)=>n===null || typeof n==='number' && Number.isFinite(n) && n>=0;
 const observation=(v:any)=>v && number(v.value) && number(v.withoutBlocked);
 const row=(v:any)=>v && typeof v.label==='string' && observation(v.gross) && observation(v.tickets) && observation(v.occupancy) && number(v.shows) && number(v.soldOut);
 const validSeats=(seats:any)=>Number.isFinite(Date.parse(seats.dataAsOf)) &&
  [seats.gross,seats.net,seats.withBlockedGross,seats.shows,seats.tickets,seats.cities,seats.averageTicketPrice,seats.seats,seats.occupancy,
    seats.chains?.gross,seats.chains?.net,seats.chains?.ticketShare,seats.chains?.tickets].every(n=>n!=null&&number(n));
 const pic=value?.pic;
 if(pic && (pic.showDate!==value.showDate || !Number.isFinite(Date.parse(pic.dataAsOf)) ||
   ![pic.shows,pic.theatres,pic.trackedTickets,pic.trackedGross,...[pic.sold,pic.inclusive].flatMap(row=>[row?.gross,row?.net,row?.tickets,row?.seats])].every(n=>Number.isFinite(n)&&n>0)))return false;
 const gross=value?.indiaWithoutBlocked;
 if(gross && (gross.showDate!==value.showDate || !Number.isFinite(Date.parse(gross.dataAsOf)) ||
  ![gross.gross,gross.tickets,gross.shows].every(n=>n!=null&&number(n))))return false;
 const seats=value?.excludingBlocked;
 if(seats && (seats.showDate!==value.showDate || !validSeats(seats)))return false;
 if(value?.seatPeriods && (!Array.isArray(value.seatPeriods)||value.seatPeriods.length>14 ||
  !value.seatPeriods.every((s:any)=>s && Number.isInteger(s.day) && s.day>=0 && s.day<=14 && s.day!==1 &&
   Array.isArray(s.days) && s.days.length>0 && s.days.length<=14 && (s.day===0?s.showDate===null:Number.isFinite(Date.parse(s.showDate))) && validSeats(s))))return false;
 return value && typeof value.sourceUrl==='string' && typeof value.importedAt==='string' && ['all','day'].includes(value.period) && typeof value.periodLabel==='string' && row(value.summary)
  && ['states','cities','formats','languageTotals','showTimes','fillBands','dates','areas'].every(key=>value[key]===undefined || Array.isArray(value[key]) && value[key].length<=5000 && value[key].every(row));
}

function validMovies(value: unknown): value is BoxOfficeMovie[] {
    return Array.isArray(value) && value.length <= 1000 && value.every(movie =>
        movie && typeof movie.source?.id === 'string' && typeof movie.source.verifiedTitle === 'string'
        && (movie.source.filmeeTitle == null || typeof movie.source.filmeeTitle === 'string')
        && (movie.source.releaseDate == null || typeof movie.source.releaseDate === 'string')
        && (movie.overseasAdvance===undefined || validOverseasAdvance(movie.overseasAdvance))
        && (!isKingIndia(movie) || movie.advanceReport?.period==='day' && movie.advanceReport?.blockedSeatAdjustments===false && !movie.advanceHeadline)
        && (movie.advanceReport===undefined || validReport(movie.advanceReport))
        && (movie.advanceHeadline===undefined || Number.isFinite(Date.parse(movie.advanceHeadline.dataAsOf)) && Number.isFinite(Date.parse(movie.advanceHeadline.importedAt)) && Number.isInteger(movie.advanceHeadline.dateCount) && movie.advanceHeadline.dateCount>=0 && validReport({...movie.advanceHeadline,period:'all',periodLabel:'All dates'}))
        && (movie.advanceDayReports===undefined || Array.isArray(movie.advanceDayReports) && movie.advanceDayReports.length<=20 && movie.advanceDayReports.every(validReport))
        && Array.isArray(movie.records) && movie.records.length <= 5000
        && movie.records.every((record: BoxOfficeMovie['records'][number]) => record
            && typeof record.metric === 'string' && typeof record.scope === 'string'
            && typeof record.language === 'string' && Number.isFinite(record.amount)));
}

function remember(key: string, entry: Entry) {
    memory.delete(key);
    memory.set(key, entry);
    // Detail pages remain session-only; never retain an unbounded film archive.
    while (memory.size > 12) memory.delete(memory.keys().next().value!);
}

export function subscribeBoxOfficeCache(language: string, movie: string | undefined, listener: () => void) {
    const key=keyFor(language,movie);
    const group=listeners.get(key) || new Set<() => void>();
    group.add(listener);listeners.set(key,group);
    return () => { group.delete(listener);if(!group.size)listeners.delete(key); };
}
function notify(key:string) { listeners.get(key)?.forEach(listener=>listener()); }
function summaryOf(movie:BoxOfficeMovie):BoxOfficeMovie {
    const {advanceDayReports:_days,collectionInsights:_insights,advanceReport,...summary}=movie;
    if(!advanceReport)return {...summary,records:movie.records.filter(row=>row.scope==='cumulative' || row.metric==='advance_booking_gross')};
    const {sourceUrl,importedAt,updatedAt,dataAsOf,period,periodLabel,showDate,summary:totals,formats,languageTotals}=advanceReport;
    return {...summary,records:movie.records.filter(row=>row.scope==='cumulative' || row.metric==='advance_booking_gross'),
        advanceReport:{sourceUrl,importedAt,updatedAt,dataAsOf,period,periodLabel,showDate,summary:totals,...(advanceReport.blockedSeatAdjustments===false?{blockedSeatAdjustments:false}:{}),formats,languageTotals,dateCount:advanceReport.dates?.length || advanceReport.dateCount || 0}};
}

/** Public API figures only. Browser receipt time never replaces source timestamps. */
export function cacheBoxOffice(movies: BoxOfficeMovie[], language: string, movie?: string) {
    if (!validMovies(movies) || !BOX_OFFICE_FILTERS.includes(language as typeof BOX_OFFICE_FILTERS[number])) return;
    const key = keyFor(language, movie);
    if (!movies.length) {
        // An authoritative empty result invalidates old figures; a failed read does not.
        memory.delete(key);
        if (!movie) removeLocalStorage(PREFIX + language);
        else {missingDetails.add(key);while(missingDetails.size>12)missingDetails.delete(missingDetails.values().next().value!);removeSavedDetail(movie);}
        notify(key);
        return;
    }
    missingDetails.delete(key);
    let verified=keepNewerBoxOfficeFigures(getCachedBoxOffice(language,movie),movies);
    for(const other of BOX_OFFICE_FILTERS)if(other!==language)
        verified=keepNewerBoxOfficeFigures(getCachedBoxOffice(other),verified);
    const entry = { savedAt: Date.now(), movies:verified };
    remember(key, entry);
    if (!movie) {
        const serialized = JSON.stringify(entry);
        if (serialized.length <= MAX_SIZE) writeLocalStorage(PREFIX + language, serialized);
    }
    else if(entry.movies[0]?.advanceReport?.dates)saveDetail(language,movie,entry);
    // Membership/filter choices stay separate. Observations for the same source
    // identity are shared, including its all-language advance report figures.
    const updates=new Map(entry.movies.map(item=>[item.source.id,summaryOf(item)]));
    for(const target of BOX_OFFICE_FILTERS) {
        const catalogKey=keyFor(target);
        if(!movie && target===language)continue;
        const catalog=getCachedBoxOffice(target);
        if(!catalog?.some(item=>updates.has(item.source.id)))continue;
        const merged=catalog.map(item=>{
            const update=updates.get(item.source.id);
            return update && update.source.canonicalUrl===item.source.canonicalUrl && update.source.releaseDate===item.source.releaseDate
                ? keepNewerBoxOfficeFigures([item],[update])[0] : item;
        });
        const updated={savedAt:Date.now(),movies:merged};remember(catalogKey,updated);
        const serialized=JSON.stringify(updated);
        if(serialized.length<=MAX_SIZE)writeLocalStorage(PREFIX+target,serialized);
        notify(catalogKey);
        for(const id of updates.keys())notify(keyFor(target,id));
    }
    notify(key);
    return entry.movies;
}

export function getCachedBoxOffice(language: string, movie?: string): BoxOfficeMovie[] | null {
    const key = keyFor(language, movie);
    if(movie && missingDetails.has(key))return null;
    let entry = memory.get(key);
    if(!entry && movie)entry=readSavedDetails().find(item=>item.movie===movie && item.language===language)?.entry;
    if (!entry && !movie) {
        try {
            const raw = readLocalStorage(PREFIX + language);
            if (raw && raw.length <= MAX_SIZE) {
                const parsed = JSON.parse(raw);
                if (Number.isFinite(parsed?.savedAt) && validMovies(parsed.movies)) entry = parsed;
            }
        } catch { /* Corrupt or unavailable storage must never block the route. */ }
    }
    if (!entry && movie) {
        const summary=getCachedBoxOffice(language)?.find(item=>item.source.id===movie || item.source.aliasIds?.includes(movie));
        return summary ? [summary] : null;
    }
    if (!entry) return null;
    const age = Date.now() - entry.savedAt;
    if (age < 0 || age > MAX_AGE_MS) { memory.delete(key); return null; }
    remember(key, entry);
    const movies=sortBoxOfficeMovies(entry.movies).map(item => ({ ...item, stale: item.stale || age > FRESH_MS }));
    if(movie) {
        const summary=getCachedBoxOffice(language)?.find(item=>item.source.id===movie || item.source.aliasIds?.includes(movie));
        if(summary?.source.aliasIds?.includes(movie) && movies[0]?.source.id!==summary.source.id)return [summary];
        if(summary && movies[0] && summary.source.canonicalUrl===movies[0].source.canonicalUrl && summary.source.releaseDate===movies[0].source.releaseDate && summary.source.advanceBookingUrl===movies[0].source.advanceBookingUrl){
            const ids=new Set(summary.records.map(row=>row.id));
            return keepNewerBoxOfficeFigures(movies,[{...summary,advanceDayReports:movies[0].advanceDayReports,
                records:[...movies[0].records.filter(row=>!ids.has(row.id)),...summary.records]}]);
        }
        if(summary && movies[0] && summary.source.advanceBookingUrl!==movies[0].source.advanceBookingUrl)return [summary];
    }
    return movies;
}

interface SavedDetail {language:string;movie:string;entry:Entry}
function readSavedDetails():SavedDetail[] {
 try {
  const raw=readLocalStorage(DETAILS_KEY);if(!raw || raw.length>MAX_SIZE)return [];
  const items=JSON.parse(raw);if(!Array.isArray(items) || items.length>2)return [];
  return items.filter(item=>typeof item.movie==='string' && BOX_OFFICE_FILTERS.includes(item.language) && Number.isFinite(item.entry?.savedAt)
   && Date.now()>=item.entry.savedAt && Date.now()-item.entry.savedAt<=MAX_AGE_MS && validMovies(item.entry.movies) && item.entry.movies.length===1);
 }catch{return [];}
}
function saveDetail(language:string,movie:string,entry:Entry) {
 const entries=[{language,movie,entry},...readSavedDetails().filter(item=>item.movie!==movie || item.language!==language)].slice(0,2);
 while(entries.length && JSON.stringify(entries).length>MAX_SIZE)entries.pop();
 if(entries.length)writeLocalStorage(DETAILS_KEY,JSON.stringify(entries));
}
function removeSavedDetail(movie:string) {
 const entries=readSavedDetails().filter(item=>item.movie!==movie);
 if(entries.length)writeLocalStorage(DETAILS_KEY,JSON.stringify(entries));else removeLocalStorage(DETAILS_KEY);
}
