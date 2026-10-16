import React, { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useRouteVisible } from '../RouteVisibility';
import { getBookMyShowInterests, validateInterests, BMS_MANUAL_REFRESH_KEY, type BookMyShowInterests as InterestData } from '../../services/bookMyShowService';
import { upcomingInterestWindow, nextInterestRefresh, indiaCalendarDate } from '../../utils/bookMyShow.js';

export function BookMyShowInterests({ movieId, releaseDate }: { movieId: string; releaseDate?: string }) {
    const visible = useRouteVisible();
    const eligible = upcomingInterestWindow(releaseDate);
    const [result, setResult] = useState<{ movieId: string; data: InterestData } | null>(null);
    const [revision, setRevision] = useState(0);
    useEffect(() => {
        if (!eligible || !visible) return;
        const controller = new AbortController();
        const now = new Date();
        const midnight = new Date(`${indiaCalendarDate(now)}T00:00:00+05:30`);
        midnight.setUTCDate(midnight.getUTCDate() + 1);
        const reload = () => { if (document.visibilityState !== 'hidden') setRevision(value => value + 1); };
        // Visible pages follow the shared twice-daily refresh and remove released films
        // at India midnight. Periodic reads pick up a delayed background job.
        const timer = setTimeout(reload, Math.max(1, Math.min(300_000, +nextInterestRefresh(now) - +now + 1, +midnight - +now + 1)));
        const storageReload = (event: StorageEvent) => { if (event.key === BMS_MANUAL_REFRESH_KEY && event.newValue !== event.oldValue) reload(); };
        document.addEventListener('visibilitychange', reload);
        window.addEventListener('online', reload);
        window.addEventListener('filmee:bms-counts-refreshed',reload);
        window.addEventListener('storage',storageReload);
        void getBookMyShowInterests(movieId, controller.signal).then(data => {
            if (!controller.signal.aborted) setResult({ movieId, data });
        }).catch(() => {
            if (!controller.signal.aborted) setResult({ movieId, data: { status: 'unavailable', listings: [] } });
        });
        return () => {
            controller.abort(); clearTimeout(timer);
            document.removeEventListener('visibilitychange', reload);
            window.removeEventListener('online', reload);
            window.removeEventListener('filmee:bms-counts-refreshed',reload);
            window.removeEventListener('storage',storageReload);
        };
    }, [movieId, releaseDate, eligible, visible, revision]);
    if (!eligible) return null;
    const data = result?.movieId === movieId ? validateInterests(result.data) : null;
    if (!data?.listings.length || data.status === 'ineligible') return null;
    return (
        <section aria-label="BookMyShow interest" className="min-w-0 space-y-2">
            {data.listings.map(listing => {
                const checked = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(listing.checkedAt));
                const languages = listing.languages.length ? listing.languages.join(' · ') : listing.title;
                return (
                    <a key={listing.eventId} href={listing.sourceUrl} target="_blank" rel="noopener noreferrer"
                        aria-label={`${listing.publishedCount} interested on BookMyShow. View ${listing.title} on BookMyShow (${languages})`}
                        title={`${languages} · ${data.status === 'stale' ? 'Last checked' : 'Checked'} ${checked} IST`}
                        className="movie-bms-interest pressable">
                        <span className="min-w-0">
                            <span className="movie-bms-interest-copy"><strong>{listing.publishedCount}</strong> <span>interested on BookMyShow</span></span>
                            {data.listings.length > 1 ? <span className="movie-bms-interest-note">{languages}</span> : null}
                            {data.status === 'stale' ? <span className="movie-bms-interest-note">Last checked {checked} IST</span> : null}
                        </span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                    </a>
                );
            })}
        </section>
    );
}
