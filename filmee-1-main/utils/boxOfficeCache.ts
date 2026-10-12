import { BOX_OFFICE_LANGUAGES, sortBoxOfficeMovies, type BoxOfficeMovie } from '../services/boxOfficeService';
import { readLocalStorage, removeLocalStorage, writeLocalStorage } from './browserStorage';

const PREFIX = 'filmee_box_office_v1:';
const FRESH_MS = 15 * 60 * 1000;
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_SIZE = 1_000_000;
interface Entry { savedAt: number; movies: BoxOfficeMovie[] }
const memory = new Map<string, Entry>();
const keyFor = (language: string, movie?: string) => `${language}:${movie || 'catalog'}`;
function validReport(value: any): boolean {
 const number=(n:unknown)=>n===null || typeof n==='number' && Number.isFinite(n) && n>=0;
 const observation=(v:any)=>v && number(v.value) && number(v.withoutBlocked);
 const row=(v:any)=>v && typeof v.label==='string' && observation(v.gross) && observation(v.tickets) && observation(v.occupancy) && number(v.shows) && number(v.soldOut);
 return value && typeof value.sourceUrl==='string' && typeof value.importedAt==='string' && ['all','day'].includes(value.period) && typeof value.periodLabel==='string' && row(value.summary)
  && ['states','cities','formats','languageTotals','showTimes','fillBands','dates'].every(key=>value[key]===undefined || Array.isArray(value[key]) && value[key].length<=5000 && value[key].every(row));
}

function validMovies(value: unknown): value is BoxOfficeMovie[] {
    return Array.isArray(value) && value.length <= 1000 && value.every(movie =>
        movie && typeof movie.source?.id === 'string' && typeof movie.source.verifiedTitle === 'string'
        && (movie.source.filmeeTitle == null || typeof movie.source.filmeeTitle === 'string')
        && (movie.source.releaseDate == null || typeof movie.source.releaseDate === 'string')
        && (movie.advanceReport===undefined || validReport(movie.advanceReport))
        && (movie.advanceHeadline===undefined || Number.isFinite(Date.parse(movie.advanceHeadline.dataAsOf)) && Number.isFinite(Date.parse(movie.advanceHeadline.importedAt)) && Number.isInteger(movie.advanceHeadline.dateCount) && movie.advanceHeadline.dateCount>=0 && validReport({...movie.advanceHeadline,period:'all',periodLabel:'All dates'}))
        && (movie.advanceDayReports===undefined || Array.isArray(movie.advanceDayReports) && movie.advanceDayReports.length<=20 && movie.advanceDayReports.every(validReport))
        && Array.isArray(movie.records) && movie.records.length <= 1000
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

/** Public API figures only. Browser receipt time never replaces source timestamps. */
export function cacheBoxOffice(movies: BoxOfficeMovie[], language: string, movie?: string) {
    if (!validMovies(movies) || !BOX_OFFICE_LANGUAGES.includes(language as typeof BOX_OFFICE_LANGUAGES[number])) return;
    const key = keyFor(language, movie);
    if (!movies.length) {
        // An authoritative empty result invalidates old figures; a failed read does not.
        memory.delete(key);
        if (!movie) removeLocalStorage(PREFIX + language);
        return;
    }
    const entry = { savedAt: Date.now(), movies };
    remember(key, entry);
    if (!movie) {
        const serialized = JSON.stringify(entry);
        if (serialized.length <= MAX_SIZE) writeLocalStorage(PREFIX + language, serialized);
    }
}

export function getCachedBoxOffice(language: string, movie?: string): BoxOfficeMovie[] | null {
    const key = keyFor(language, movie);
    let entry = memory.get(key);
    if (!entry && !movie) {
        try {
            const raw = readLocalStorage(PREFIX + language);
            if (raw && raw.length <= MAX_SIZE) {
                const parsed = JSON.parse(raw);
                if (Number.isFinite(parsed?.savedAt) && validMovies(parsed.movies)) entry = parsed;
            }
        } catch { /* Corrupt or unavailable storage must never block the route. */ }
    }
    if (!entry) return null;
    const age = Date.now() - entry.savedAt;
    if (age < 0 || age > MAX_AGE_MS) { memory.delete(key); return null; }
    remember(key, entry);
    return sortBoxOfficeMovies(entry.movies).map(item => ({ ...item, stale: item.stale || age > FRESH_MS }));
}
