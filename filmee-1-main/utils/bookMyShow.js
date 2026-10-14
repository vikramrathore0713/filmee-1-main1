// BookMyShow lists Indian theatrical releases. Use the same calendar on the
// server and client, including around midnight and month-end boundaries.
export const INTEREST_REFRESH_MS = 12 * 3_600_000;
export const INTEREST_MAX_AGE_MS = 2 * 86_400_000;

// 10 AM / 10 PM fixed EST (UTC-5), year-round. Same cutoff as the tracker.
export function interestRefreshBoundary(now = new Date()) {
    const boundary = new Date(now);boundary.setUTCMinutes(0,0,0);
    if(boundary.getUTCHours()>=15)boundary.setUTCHours(15);
    else if(boundary.getUTCHours()>=3)boundary.setUTCHours(3);
    else {boundary.setUTCDate(boundary.getUTCDate()-1);boundary.setUTCHours(15);}
    return boundary;
}

export const nextInterestRefresh = (now = new Date()) => new Date(+interestRefreshBoundary(now) + INTEREST_REFRESH_MS);

export function interestWindowDates(now = new Date()) {
    const today = indiaCalendarDate(now);
    const [year, month, day] = today.split('-').map(Number);
    const end = new Date(Date.UTC(year, month - 1 + 6, 1));
    const lastDay = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() + 1, 0)).getUTCDate();
    end.setUTCDate(Math.min(day, lastDay));
    const start = new Date(`${today}T00:00:00Z`);start.setUTCDate(start.getUTCDate() + 1);
    return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

export function indiaCalendarDate(now = new Date()) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export function upcomingInterestWindow(releaseDate, now = new Date()) {
    if (typeof releaseDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(releaseDate)) return false;
    const date = new Date(`${releaseDate}T00:00:00Z`);
    if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== releaseDate) return false;
    const { start, end } = interestWindowDates(now);
    return releaseDate >= start && releaseDate <= end;
}

export function bookMyShowMovieUrl(value) {
    try {
        const url = new URL(value);
        return url.protocol === 'https:' && url.hostname === 'in.bookmyshow.com'
            && !url.username && !url.password && !url.port && !url.search && !url.hash
            && /^\/movies\/[a-z0-9-]+\/[a-z0-9-]+\/ET\d+$/.test(url.pathname) ? url.href : null;
    } catch { return null; }
}

export function interestCountLabel(value) {
    return typeof value === 'string' && value.length <= 20 && /^(?:\d{1,9}|\d{1,3}(?:,\d{2,3})+)(?:\.\d{1,2})?[KM]?\+?$/.test(value) ? value : null;
}
// Preserve BMS's published precision: 163K+ means the displayed 163,000 floor.
export function publishedInterestCount(label) {
    if(!interestCountLabel(label))return null;
    const value=Number(label.replace(/[KM+]/g,'').replaceAll(',',''))*(label.includes('M')?1000000:label.includes('K')?1000:1);
    return Number.isSafeInteger(value)&&value>=0&&value<=2e9?value:null;
}
