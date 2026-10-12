import React, { useEffect, useState } from 'react';
import { ArrowUpRight, UsersRound } from 'lucide-react';
import { useRouteVisible } from '../RouteVisibility';
import { getBookMyShowInterests, validateInterests, type BookMyShowInterests as InterestData } from '../../services/bookMyShowService';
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
        // Visible pages follow the daily refresh and stop showing released films
        // at India midnight. Periodic reads pick up a delayed background job.
        const timer = setTimeout(reload, Math.max(1, Math.min(300_000, +nextInterestRefresh(now) - +now + 1, +midnight - +now + 1)));
        document.addEventListener('visibilitychange', reload);
        window.addEventListener('online', reload);
        void getBookMyShowInterests(movieId, controller.signal).then(data => {
            if (!controller.signal.aborted) setResult({ movieId, data });
        }).catch(() => {
            if (!controller.signal.aborted) setResult({ movieId, data: { status: 'unavailable', listings: [] } });
        });
        return () => {
            controller.abort(); clearTimeout(timer);
            document.removeEventListener('visibilitychange', reload);
            window.removeEventListener('online', reload);
        };
    }, [movieId, releaseDate, eligible, visible, revision]);
    if (!eligible) return null;
    const data = result?.movieId === movieId ? validateInterests(result.data) : null;
    if (!data?.listings.length || data.status === 'ineligible') return null;
    return (
        <section aria-label="BookMyShow interest" className="min-w-0 rounded-2xl border border-border bg-card px-4 py-4 sm:px-5">
            <div className="flex items-center gap-2">
                <UsersRound className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <h2 className="text-base font-extrabold tracking-[-0.02em] sm:text-lg">BookMyShow interest</h2>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Audience interest on BookMyShow · Daily refresh at 7:00 am IST</p>
            {data.listings.length ? (
                <div className="mt-4 divide-y divide-border">
                    {data.listings.map(listing => (
                        <div key={listing.eventId} className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 first:pt-0 last:pb-0">
                            <div className="min-w-0">
                                <p className="text-xl font-extrabold tabular-nums text-foreground sm:text-2xl">{listing.publishedCount} <span className="text-sm font-medium text-muted-foreground">interested</span></p>
                                <p className="mt-1 break-words text-xs text-muted-foreground">{listing.languages.length ? listing.languages.join(' · ') : listing.title}</p>
                                <p className="mt-1 text-[11px] text-muted-foreground">{data.status === 'stale' ? 'Last checked' : 'Checked'} {new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(listing.checkedAt))}</p>
                            </div>
                            <a href={listing.sourceUrl} target="_blank" rel="noopener noreferrer" aria-label={`View ${listing.title} on BookMyShow`} className="inline-flex min-h-11 shrink-0 items-center gap-1 text-xs font-bold text-primary underline underline-offset-4 focus-visible:rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
                                View on BookMyShow <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                            </a>
                        </div>
                    ))}
                    {data.listings.length > 1 ? <p className="pt-3 text-xs leading-relaxed text-muted-foreground">Counts are shown per BookMyShow listing.</p> : null}
                </div>
            ) : <p className="mt-4 text-sm leading-relaxed text-muted-foreground">Interest counts are not available for this film yet.</p>}
        </section>
    );
}
